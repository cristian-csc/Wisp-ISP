/**
 * Servicio de WhatsApp de WISP.
 *
 * Habla el protocolo de WhatsApp directamente por WebSocket (Baileys), sin
 * navegador. Antes usaba whatsapp-web.js, que automatiza un Chromium completo:
 * en el servidor de la oficina eso eran 1,17 GB de memoria y 176 procesos con
 * 8 minutos encendido, suficiente para poner lento el equipo entero y tumbar
 * el túnel de Cloudflare.
 *
 * La interfaz HTTP es EXACTAMENTE la misma que antes (/salud, /status, /qr,
 * /send, /send-file, cabecera X-API-Token): el backend y el panel no se
 * enteran del cambio.
 *
 * Aviso que conviene no olvidar: Baileys, igual que whatsapp-web.js, es una
 * librería no oficial. El riesgo de que WhatsApp bloquee el número no baja por
 * cambiar de una a otra; lo que baja es el consumo del servidor.
 */
const express = require('express')
const qrcode = require('qrcode')
const pino = require('pino')
const fs = require('fs')
const path = require('path')

const { exigirToken, middlewareToken } = require('./auth')

const {
  default: makeWASocket,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  DisconnectReason,
} = require('@whiskeysockets/baileys')

const app = express()
app.use(express.json({ limit: '25mb' }))

const PORT = process.env.PORT || 3001
// Por defecto escucha SOLO en la propia máquina. Quien alcance este puerto
// puede pedir el QR de vinculación y escribir como la empresa.
const BIND_HOST = process.env.BIND_HOST || '127.0.0.1'
// Carpeta de la sesión, en un volumen de Docker para que sobreviva a los
// reinicios y no haya que escanear el QR cada vez.
const SESSION_PATH = process.env.SESSION_PATH || '/app/sesion'

// Clave compartida con el backend. Toda petición debe traerla en la cabecera
// X-API-Token. Si no está configurada el servicio NO arranca, en vez de
// quedarse abierto hasta que alguien se acuerde: ver auth.js.
let API_TOKEN
try {
  API_TOKEN = exigirToken(process.env)
} catch (err) {
  console.error('No se puede arrancar el servicio de WhatsApp:')
  console.error('  ' + err.message)
  process.exit(1)
}

app.use(middlewareToken(API_TOKEN))

// Sonda para saber si el servicio está vivo sin revelar nada.
app.get('/salud', (req, res) => res.json({ ok: true }))

/* ── Estado de la conexión ──────────────────────────────────────────── */

let qrDataUrl = null
let isConnected = false
let connectedPhone = null
let sock = null
// Evita que dos reconexiones a la vez levanten dos sockets contra WhatsApp.
let arrancando = false

// Cuántas veces seguidas se cerró la conexión SIN llegar a conectar. Se pone a
// cero cada vez que se logra 'open'. Sirve para detectar la sesión corrupta:
// cuando una sesión que YA estaba vinculada deja de valer, WhatsApp no siempre
// manda un 'loggedOut' limpio — a veces solo se cae con timedOut (408) una y
// otra vez, y el bot reintentaría eternamente con credenciales muertas sin
// mostrar nunca un QR. Pasado este tope, se da la sesión por perdida. (Un
// servidor recién arrancado sin sesión también cuenta cierres, pero ahí no hay
// nada que borrar: la escalada solo actúa si la sesión estaba vinculada.)
let cierresSeguidos = 0
const MAX_CIERRES_SIN_CONECTAR = 5

// Red de seguridad contra caídas del proceso.
//
// Baileys lanza errores desde sus tareas internas asíncronas que NO pasan por
// connection.update. El más común: "Connection Closed" (código 428) cuando pide
// un reintento de descifrado (los "Bad MAC") justo mientras el socket se está
// cerrando. Sin esto, ese error sube como excepción/rechazo sin capturar y MATA
// el proceso entero: Docker reinicia el contenedor, se pierde la sesión y toca
// re-escanear el QR —exactamente el bucle que se vio en producción—. Con esto se
// registra y el bot sigue vivo; la reconexión normal (connection.update 'close')
// se encarga de volver a levantar el socket cuando haga falta.
process.on('unhandledRejection', (err) => {
  console.warn('Promesa sin capturar (ignorada, el bot sigue):', err?.message || err)
})
process.on('uncaughtException', (err) => {
  console.warn('Excepción no capturada (ignorada, el bot sigue):', err?.message || err)
})

/** Borra la sesión guardada. Se usa solo cuando WhatsApp dice que la sesión
 *  ya no vale (cerraron sesión desde el celular, o caducó): conservarla
 *  dejaría al bot reintentando para siempre con credenciales muertas, sin
 *  llegar a mostrar un QR nuevo.
 *
 *  Se borra el CONTENIDO de la carpeta, nunca la carpeta.
 *
 *  SESSION_PATH es el punto de montaje de un volumen de Docker: un sistema de
 *  archivos distinto, montado ahí dentro. Un punto de montaje no se puede
 *  borrar desde dentro del contenedor — el sistema responde EBUSY, haga lo
 *  que haga el código. Antes esta función intentaba borrar la carpeta entera
 *  y por eso fallaba SIEMPRE, no en algún caso raro.
 *
 *  Y el fallo no era inofensivo: las credenciales muertas se quedaban en su
 *  sitio, al reintentar WhatsApp volvía a rechazarlas, se intentaba borrar
 *  otra vez, y el servicio giraba en ese bucle sin llegar nunca a mostrar un
 *  QR. Así se quedó sin WhatsApp el servidor de producción. */
function borrarSesion() {
  try {
    const dentro = fs.readdirSync(SESSION_PATH)
    for (const nombre of dentro) {
      fs.rmSync(path.join(SESSION_PATH, nombre), { recursive: true, force: true })
    }
    const quedan = fs.readdirSync(SESSION_PATH).length
    if (quedan) {
      // Si algo sobrevive, decirlo: callarlo es lo que escondió el problema
      // la vez anterior.
      console.error(`Sesión borrada a medias: quedan ${quedan} archivo(s) en ${SESSION_PATH}`)
    } else {
      console.log(`Sesión borrada (${dentro.length} archivo(s)): hay que volver a escanear el QR`)
    }
  } catch (e) {
    console.error('No se pudo borrar la sesión:', e.message)
  }
}

async function iniciar() {
  if (arrancando) return
  arrancando = true

  try {
    fs.mkdirSync(SESSION_PATH, { recursive: true })
    const { state, saveCreds } = await useMultiFileAuthState(SESSION_PATH)

    // La versión del protocolo que usa WhatsApp Web cambia cada tanto. Se
    // consulta al arrancar; si no hay internet en ese momento, Baileys usa la
    // que trae de fábrica en vez de quedarse sin arrancar.
    let version
    try {
      ({ version } = await fetchLatestBaileysVersion())
    } catch {
      console.warn('No se pudo consultar la versión de WhatsApp — se usa la incluida')
    }

    sock = makeWASocket({
      version,
      auth: state,
      // Sin esto Baileys escribe cientos de líneas por minuto y llena el log.
      logger: pino({ level: 'silent' }),
      // No marcar el teléfono como "en línea": así las notificaciones siguen
      // llegando al celular de la empresa como siempre.
      markOnlineOnConnect: false,
      // Lo que se ve en "Dispositivos vinculados" del celular.
      browser: ['WISP Control', 'Chrome', '1.0.0'],
    })

    sock.ev.on('creds.update', saveCreds)

    sock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update

      if (qr) {
        try {
          qrDataUrl = await qrcode.toDataURL(qr)
          console.log('QR generado — escanear desde el panel, en Configuración → WhatsApp')
        } catch (e) {
          console.error('Error generando el QR:', e.message)
        }
        isConnected = false
      }

      if (connection === 'open') {
        isConnected = true
        qrDataUrl = null
        cierresSeguidos = 0
        connectedPhone = (sock.user?.id || '').split(':')[0] || 'activo'
        console.log(`WhatsApp conectado ✓ (${connectedPhone})`)
      }

      if (connection === 'close') {
        isConnected = false
        connectedPhone = null
        arrancando = false

        const codigo = lastDisconnect?.error?.output?.statusCode
        // El motivo legible de la caída. Antes solo se decía "la sesión ya no
        // es válida" sin el código, y por eso no se podía saber por qué se caía
        // cada tantas horas: si WhatsApp expulsaba el dispositivo (loggedOut),
        // si las credenciales se corrompían (badSession) o si otra sesión tomó
        // el número (connectionReplaced). Docker ya pone la hora en el log.
        const NOMBRES = {
          [DisconnectReason.loggedOut]: 'loggedOut (401) — WhatsApp cerró la sesión (desde el celular o por su control de dispositivos)',
          [DisconnectReason.badSession]: 'badSession (500) — credenciales corruptas',
          [DisconnectReason.connectionReplaced]: 'connectionReplaced (440) — otra sesión tomó el número',
          [DisconnectReason.connectionClosed]: 'connectionClosed (428) — corte de conexión',
          [DisconnectReason.connectionLost]: 'connectionLost (408) — se perdió la red',
          [DisconnectReason.restartRequired]: 'restartRequired (515) — reinicio normal tras vincular',
          [DisconnectReason.timedOut]: 'timedOut (408) — sin respuesta (QR sin escanear o red lenta)',
          [DisconnectReason.multideviceMismatch]: 'multideviceMismatch (411)',
        }
        const motivo = NOMBRES[codigo] || `código ${codigo ?? 'desconocido'}`

        // Si la sesión murió de verdad hay que re-escanear; si fue la red, se
        // reconecta con la misma sesión guardada.
        const sesionMuerta =
          codigo === DisconnectReason.loggedOut ||
          codigo === DisconnectReason.badSession

        // Sesión que estaba vinculada y se cae una y otra vez sin conectar: la
        // damos por corrupta aunque WhatsApp no mande un 'loggedOut' limpio.
        // Solo si HABÍA sesión (registered): si no, los cierres son el QR sin
        // escanear y hay que seguir mostrándolo, no borrar nada.
        cierresSeguidos += 1
        const estabaVinculada = state.creds?.registered === true
        const sesionAgotada =
          estabaVinculada && cierresSeguidos >= MAX_CIERRES_SIN_CONECTAR

        if (sesionMuerta || sesionAgotada) {
          const porque = sesionMuerta
            ? motivo
            : `${motivo} — ${cierresSeguidos} intentos seguidos sin conectar`
          console.log(`SESIÓN PERDIDA — ${porque}. Se borra; hay que volver a escanear el QR.`)
          qrDataUrl = null
          cierresSeguidos = 0
          borrarSesion()
          setTimeout(iniciar, 2000)
        } else {
          console.log(`Conexión cerrada — ${motivo}. Reconectando con la sesión guardada…`)
          setTimeout(iniciar, 5000)
        }
      }
    })
  } catch (e) {
    arrancando = false
    console.error('Error al iniciar:', e.message)
    setTimeout(iniciar, 15000)
  }
}

/* ── Utilidades de envío ────────────────────────────────────────────── */

/** El número tal como lo espera WhatsApp, y la comprobación de que existe.
 *  Devuelve el jid, o null si ese número no tiene WhatsApp. Es el equivalente
 *  al getNumberId() de antes. */
async function jidDe(phone) {
  const numero = String(phone).replace(/[^0-9]/g, '')
  const completo = numero.startsWith('51') ? numero : `51${numero}`
  const [resultado] = await sock.onWhatsApp(completo)
  if (!resultado?.exists) return { jid: null, completo }
  return { jid: resultado.jid, completo }
}

/* ── Endpoints ──────────────────────────────────────────────────────── */

app.get('/status', (req, res) => {
  res.json({
    connected: isConnected,
    status: isConnected ? 'conectado' : 'desconectado',
    phone: connectedPhone,
    has_qr: !!qrDataUrl,
  })
})

app.get('/qr', (req, res) => {
  res.json({ qr: qrDataUrl })
})

app.post('/send', async (req, res) => {
  const { phone, message } = req.body
  if (!isConnected) return res.status(503).json({ error: 'WhatsApp no conectado' })
  if (!phone || !message) return res.status(400).json({ error: 'Faltan: phone y message' })

  try {
    const { jid, completo } = await jidDe(phone)
    if (!jid) return res.status(404).json({ error: `El número ${completo} no tiene WhatsApp` })

    await sock.sendMessage(jid, { text: message })
    res.json({ ok: true, to: jid })
  } catch (err) {
    console.error('Error enviando texto:', err.message)
    res.status(500).json({ error: err.message })
  }
})

/* Envía un archivo (el recibo en PDF) con un texto de descripción. El archivo
   llega en base64 para no depender de rutas compartidas entre contenedores. */
app.post('/send-file', async (req, res) => {
  const { phone, base64, filename, mimetype, caption } = req.body
  if (!isConnected) return res.status(503).json({ error: 'WhatsApp no conectado' })
  if (!phone || !base64 || !filename) {
    return res.status(400).json({ error: 'Faltan: phone, base64 y filename' })
  }

  try {
    const { jid, completo } = await jidDe(phone)
    if (!jid) return res.status(404).json({ error: `El numero ${completo} no tiene WhatsApp` })

    await sock.sendMessage(jid, {
      document: Buffer.from(base64, 'base64'),
      mimetype: mimetype || 'application/pdf',
      fileName: filename,
      caption: caption || '',
    })
    res.json({ ok: true, to: jid, filename })
  } catch (err) {
    console.error('Error enviando archivo:', err.message)
    res.status(500).json({ error: err.message })
  }
})

app.listen(PORT, BIND_HOST, () => {
  console.log(`WhatsApp API escuchando en ${BIND_HOST}:${PORT}`)
  iniciar()
})
