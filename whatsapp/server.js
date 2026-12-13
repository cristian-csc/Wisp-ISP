/**
 * Servicio de WhatsApp de WISP.
 *
 * Automatiza un Chromium real con whatsapp-web.js. Se volvió a este motor
 * porque, en el servidor nuevo de la oficina (HP EliteDesk, 4 núcleos y 16 GB),
 * aguanta conectado días sin caerse —al contrario que Baileys, que en este
 * despliegue se quedaba en bucles de reconexión (timedOut 408) y había que
 * re-escanear el QR cada pocas horas—. Chromium consume más (del orden de
 * ~1 GB), pero en esta máquina sobra memoria; el precio se paga en RAM a cambio
 * de estabilidad, que es justo lo que hacía falta.
 *
 * La interfaz HTTP es EXACTAMENTE la misma de siempre (/salud, /status, /qr,
 * /send, /send-file, cabecera X-API-Token): el backend y el panel no se enteran
 * del cambio de motor.
 *
 * Aviso que conviene no olvidar: whatsapp-web.js, igual que Baileys, es una
 * librería no oficial. El riesgo de que WhatsApp bloquee el número no desaparece
 * por el motor; lo que cambia es la estabilidad de la sesión en este servidor.
 */
const express = require('express')
const { Client, LocalAuth, MessageMedia } = require('whatsapp-web.js')
const qrcode = require('qrcode')
const fs = require('fs')
const path = require('path')

const { exigirToken, middlewareToken } = require('./auth')

const app = express()
// El recibo en PDF viaja en base64 dentro del JSON; con el límite por defecto
// de Express (100 kb) un adjunto lo rebotaría. 25 mb cubre cualquier recibo.
app.use(express.json({ limit: '25mb' }))

const PORT = process.env.PORT || 3001
// Por defecto escucha SOLO en la propia máquina. Quien alcance este puerto
// puede pedir el QR de vinculación y escribir como la empresa.
const BIND_HOST = process.env.BIND_HOST || '127.0.0.1'
// El Chromium del sistema que instala el Dockerfile (no el que trae Puppeteer).
const CHROMIUM = process.env.PUPPETEER_EXECUTABLE_PATH || '/usr/bin/chromium'
// La sesión vinculada, en un volumen de Docker para no re-escanear el QR en
// cada reinicio. Misma variable (SESSION_PATH) y mismo punto de montaje que
// usaba Baileys, para no tener que tocar el docker-compose.
const AUTH_PATH = process.env.SESSION_PATH || '/app/sesion'

// La credencial compartida con el backend. Si falta, el servicio NO arranca
// (falla cerrado): sin ella cualquiera que alcance el puerto podría pedir el QR
// y escribir como la empresa. Ver auth.js.
let API_TOKEN
try {
  API_TOKEN = exigirToken(process.env)
} catch (err) {
  console.error('No se puede arrancar el servicio de WhatsApp:')
  console.error('  ' + err.message)
  process.exit(1)
}

app.use(middlewareToken(API_TOKEN))

// Sonda de vida, sin token y sin revelar nada de la sesión (auth.js la exime).
app.get('/salud', (req, res) => res.json({ ok: true }))

/* ── Red de seguridad contra caídas del proceso ─────────────────────────────
 * Puppeteer y whatsapp-web.js lanzan errores desde tareas internas asíncronas
 * que no siempre pasan por un manejador. Sin esto, uno de esos errores sube sin
 * capturar y MATA el proceso: Docker reinicia el contenedor y, si la sesión
 * estaba escribiéndose, puede quedar a medias. Con esto se registra y el bot
 * sigue vivo; la reconexión normal se encarga de volver a levantar el cliente. */
process.on('unhandledRejection', (err) => {
  console.warn('Promesa sin capturar (ignorada, el bot sigue):', err?.message || err)
})
process.on('uncaughtException', (err) => {
  console.warn('Excepción no capturada (ignorada, el bot sigue):', err?.message || err)
})

/* ── Estado de la conexión ──────────────────────────────────────────────── */

let qrDataUrl = null
let isConnected = false
let connectedPhone = null
let client = null

/* Chromium deja candados (SingletonLock…) dentro del perfil cuando no se cierra
 * limpio —un corte de luz, un kill—. Si quedan, el siguiente arranque cree que
 * ya hay un navegador abierto y no levanta. Se borran antes de iniciar: son
 * archivos de bloqueo, no datos de la sesión, así que borrarlos no desvincula. */
function cleanChromiumLocks() {
  const candados = ['SingletonLock', 'SingletonSocket', 'SingletonCookie']
  try {
    const entradas = fs.readdirSync(AUTH_PATH)
    for (const entrada of entradas) {
      const dir = path.join(AUTH_PATH, entrada)
      for (const candado of candados) {
        try {
          fs.unlinkSync(path.join(dir, candado))
          console.log(`Candado de Chromium eliminado: ${path.join(dir, candado)}`)
        } catch {}
      }
    }
  } catch {}
}

/* Un solo camino para reiniciar el cliente, con candado para que dos sucesos a
 * la vez (un disconnected + un error de Puppeteer, o la sonda de abajo) no
 * lancen dos arranques pisándose. Se re-arma al empezar initClient. */
let reiniciando = false
function programarReinicio(ms, motivo) {
  if (reiniciando) return
  reiniciando = true
  console.log(`Reiniciando el cliente de WhatsApp en ${Math.round(ms / 1000)}s${motivo ? ` (${motivo})` : ''}…`)
  isConnected = false
  connectedPhone = null
  qrDataUrl = null
  // destroy() cierra el Chromium viejo; si no, se acumulan navegadores zombis
  // en cada reconexión hasta agotar la memoria.
  try { if (client) client.destroy().catch(() => {}) } catch {}
  setTimeout(initClient, ms)
}

function initClient() {
  reiniciando = false
  fs.mkdirSync(AUTH_PATH, { recursive: true })
  cleanChromiumLocks()

  client = new Client({
    authStrategy: new LocalAuth({ dataPath: AUTH_PATH }),
    puppeteer: {
      executablePath: CHROMIUM,
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--no-first-run',
        '--no-zygote',
        '--single-process',
        '--disable-extensions',
        '--disable-background-networking',
        '--disable-default-apps',
        '--disable-sync',
        '--disable-translate',
        '--disable-background-timer-throttling',
        '--disable-backgrounding-occluded-windows',
        '--disable-renderer-backgrounding',
        '--disable-breakpad',
        '--disable-client-side-phishing-detection',
        '--disable-component-update',
        '--disable-domain-reliability',
        '--disable-hang-monitor',
        '--disable-ipc-flooding-protection',
        '--disable-popup-blocking',
        '--metrics-recording-only',
        '--mute-audio',
        '--no-default-browser-check',
        '--safebrowsing-disable-auto-update',
        '--password-store=basic',
        '--use-mock-keychain',
      ],
    },
  })

  client.on('qr', async (qr) => {
    console.log('QR generado — escanear desde el panel, en Configuración → WhatsApp')
    try {
      qrDataUrl = await qrcode.toDataURL(qr)
    } catch (e) {
      console.error('Error generando el QR:', e.message)
    }
    isConnected = false
  })

  client.on('ready', () => {
    isConnected = true
    qrDataUrl = null
    connectedPhone = client.info?.wid?.user || 'activo'
    console.log(`WhatsApp conectado ✓ (${connectedPhone})`)
  })

  client.on('auth_failure', (msg) => {
    console.error('Fallo de autenticación:', msg)
    isConnected = false
  })

  client.on('disconnected', (motivo) => {
    programarReinicio(8000, `desconectado: ${motivo}`)
  })

  client.initialize().catch((err) => {
    console.error('Error al inicializar:', err.message)
    programarReinicio(15000, 'fallo al inicializar')
  })
}

/* Si un error de Puppeteer deja el cliente inservible (el navegador se cerró,
 * el frame se soltó), no sirve de nada reintentar sobre el mismo: hay que
 * rehacerlo. Se detecta por el mensaje y se reinicia. */
function esErrorDePuppeteer(err) {
  const m = err?.message || ''
  return (
    m.includes('detached Frame') ||
    m.includes('Target closed') ||
    m.includes('Session closed') ||
    m.includes('Protocol error') ||
    m.includes('Execution context was destroyed')
  )
}

function reiniciarPorPuppeteer(err) {
  programarReinicio(5000, `error de Puppeteer: ${err.message}`)
}

/* ── Sonda de conexión en vivo ──────────────────────────────────────────────
 * El indicador isConnected sólo cambiaba con los eventos (ready/qr/disconnected).
 * Pero al DESVINCULAR el dispositivo desde el teléfono, whatsapp-web.js a veces
 * NO dispara ningún evento: el Chromium headless conserva su último estado y el
 * panel sigue marcando "conectado" con la sesión ya muerta (observado: 5 h así).
 * Esta sonda pregunta el estado REAL dentro de WhatsApp Web con getState(); si
 * ya no está conectado, corrige el indicador y reinicia para que vuelva el QR. */
const INTERVALO_SONDA_MS = Number(process.env.WA_HEALTHCHECK_MS) || 30000
let sondaFallos = 0

async function verificarConexion() {
  if (!client || reiniciando) return
  let estado = null
  try {
    estado = await client.getState() // 'CONNECTED' mientras la sesión viva
  } catch (err) {
    // El navegador/el contexto murió: eso es más que una desvinculación.
    if (isConnected && esErrorDePuppeteer(err)) {
      reiniciarPorPuppeteer(err)
      return
    }
  }

  if (estado === 'CONNECTED') {
    sondaFallos = 0
    return
  }

  // No está conectado. Si NO creíamos estarlo (p. ej. esperando el QR), no hay
  // nada que corregir. Si creíamos que sí, se exige una segunda lectura mala
  // seguida antes de actuar, para no reaccionar a un parpadeo normal.
  if (!isConnected) return
  sondaFallos++
  if (sondaFallos >= 2) {
    sondaFallos = 0
    programarReinicio(3000, `sonda: la sesión ya no responde (estado=${estado})`)
  }
}

/** El número tal como lo espera WhatsApp, y la comprobación de que existe.
 *  getNumberId() además devuelve el chatId real, que maneja bien los LID. */
async function chatIdDe(phone) {
  const numero = String(phone).replace(/[^0-9]/g, '')
  const completo = numero.startsWith('51') ? numero : `51${numero}`
  const id = await client.getNumberId(completo)
  return { id, completo }
}

/* ── Endpoints ──────────────────────────────────────────────────────────── */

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
    const { id, completo } = await chatIdDe(phone)
    if (!id) return res.status(404).json({ error: `El número ${completo} no tiene WhatsApp` })

    await client.sendMessage(id._serialized, message)
    res.json({ ok: true, to: id._serialized })
  } catch (err) {
    if (esErrorDePuppeteer(err)) reiniciarPorPuppeteer(err)
    else console.error('Error enviando texto:', err.message)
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
    const { id, completo } = await chatIdDe(phone)
    if (!id) return res.status(404).json({ error: `El número ${completo} no tiene WhatsApp` })

    const media = new MessageMedia(mimetype || 'application/pdf', base64, filename)
    await client.sendMessage(id._serialized, media, { caption: caption || '' })
    res.json({ ok: true, to: id._serialized, filename })
  } catch (err) {
    if (esErrorDePuppeteer(err)) reiniciarPorPuppeteer(err)
    else console.error('Error enviando archivo:', err.message)
    res.status(500).json({ error: err.message })
  }
})

app.listen(PORT, BIND_HOST, () => {
  console.log(`WhatsApp API escuchando en ${BIND_HOST}:${PORT}`)
  initClient()
  // Sonda periódica: corrige el "falso conectado" cuando la desvinculación no
  // dispara ningún evento. Intervalo ajustable con WA_HEALTHCHECK_MS.
  setInterval(() => { verificarConexion().catch(() => {}) }, INTERVALO_SONDA_MS)
})
