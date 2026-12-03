import { useEffect, useState, type FormEvent } from 'react';
import { Icon } from '@iconify/react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Label } from 'src/components/ui/label';
import { Input } from 'src/components/ui/input';
import { Button } from 'src/components/ui/button';
import { Textarea } from 'src/components/ui/textarea';
import {
  FieldIcon,
  FormActions,
  FormCallout,
  FormDialog,
  FormField,
  FormGrid,
  FormSection,
  SegmentedChoice,
} from 'src/components/shared/form';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from 'src/components/ui/select';
import { Switch } from 'src/components/ui/switch';
import {
  consultarDocumento,
  type ConsultaDocumento,
  type ConsultaLineas,
  createCliente,
  activarMigrado,
  ipsDisponibles,
  listZonas,
  listPlanes,
  verificarDni,
  type Zona,
  type Plan,
  type ClienteOut,
} from 'src/lib/clientes';
import CompletarDatosDialog from 'src/components/apps/clientes/CompletarDatosDialog';
import { etiquetaLinea, usuarioDeLinea } from 'src/lib/lineas';
import StatusBadge from 'src/components/shared/StatusBadge';
import { listCajasNap, type CajaNap } from 'src/lib/cajasnap';
import CampoCoordenadas from 'src/components/shared/mapa/CampoCoordenadas';
import SelectorUbicacion from 'src/components/shared/mapa/SelectorUbicacion';
import { masCercano, metrosEnTexto, type Coordenadas } from 'src/lib/coordenadas';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: () => void;
  /** Preselecciona el tipo de conexión según la sección desde la que se abre */
  tipoInicial?: 'fibra_optica' | 'inalambrico';
}

const ClienteCreateDialog = ({ open, onOpenChange, onCreated, tipoInicial }: Props) => {
  const navigate = useNavigate();
  const [zonas, setZonas] = useState<Zona[]>([]);
  const [planes, setPlanes] = useState<Plan[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [tipoDocumento, setTipoDocumento] = useState<'dni' | 'ruc'>('dni');
  const [nombre, setNombre] = useState('');
  const [dni, setDni] = useState('');
  const [ruc, setRuc] = useState('');
  const [responsableNombre, setResponsableNombre] = useState('');
  // Resultado de la consulta automática de nombre: nunca bloquea el alta
  const [consultaDni, setConsultaDni] = useState<ConsultaDocumento | null>(null);
  // Qué líneas tiene ya ese DNI, y si quien registra decidió que esta es
  // otra línea de la misma persona en vez de un documento mal tecleado.
  const [lineasDni, setLineasDni] = useState<ConsultaLineas | null>(null);
  const [esLineaAdicional, setEsLineaAdicional] = useState(false);
  const [consultaRuc, setConsultaRuc] = useState<ConsultaDocumento | null>(null);
  const [buscando, setBuscando] = useState<'dni' | 'ruc' | null>(null);
  // Si el nombre lo trajo la consulta, al cambiar el documento se reemplaza.
  // Si lo escribió el operador, se respeta y no se pisa.
  const [nombreAuto, setNombreAuto] = useState(false);
  const [responsableAuto, setResponsableAuto] = useState(false);
  const [telefono, setTelefono] = useState('');
  const [direccion, setDireccion] = useState('');
  /** Dónde está la casa. El backend ya guardaba lat/lng y el móvil de las
   *  vendedoras de campo ya las mandaba; faltaba poder ponerlas desde la web. */
  const [coords, setCoords] = useState<Coordenadas | null>(null);
  const [mapaAbierto, setMapaAbierto] = useState(false);
  /** Las cajas NAP de la zona elegida, para decir cuál queda más cerca. */
  const [cajasZona, setCajasZona] = useState<CajaNap[]>([]);
  const [zonaId, setZonaId] = useState<string>('');
  const [planId, setPlanId] = useState<string>('');
  const [cantidadTv, setCantidadTv] = useState('0');
  const [notas, setNotas] = useState('');
  // Lo marca quien registra, nunca el tecnico desde la app: si el tecnico
  // pudiera, en un mes todas las instalaciones serian migradas y el
  // sistema se quedaria sin fotos ni datos de planta. La excepcion tiene
  // que tener dueno.
  const [migrado, setMigrado] = useState(false);
  // Día del mes en que paga el migrado, heredado del sistema viejo (1-31).
  const [diaPago, setDiaPago] = useState('');
  // Cuando se da de alta un migrado, se abre enseguida el diálogo de planta
  // (el mismo de la ficha) sobre el cliente recién activado.
  const [migradoListo, setMigradoListo] = useState<ClienteOut | null>(null);
  const [tipoConexion, setTipoConexion] = useState<'fibra_optica' | 'inalambrico'>(
    tipoInicial ?? 'fibra_optica',
  );

  useEffect(() => {
    if (open) {
      listZonas().then(setZonas);
      listPlanes().then((all) => setPlanes(all.filter((p) => p.tipo_conexion !== 'satelital')));
    }
  }, [open]);

  function resetForm() {
    setTipoDocumento('dni');
    setNombre('');
    setDni('');
    setRuc('');
    setResponsableNombre('');
    setConsultaDni(null);
    setConsultaRuc(null);
    setLineasDni(null);
    setEsLineaAdicional(false);
    setBuscando(null);
    setNombreAuto(false);
    setResponsableAuto(false);
    setTelefono('');
    setDireccion('');
    setZonaId('');
    setPlanId('');
    setCantidadTv('0');
    setNotas('');
    setMigrado(false);
    setDiaPago('');
    setTipoConexion(tipoInicial ?? 'fibra_optica');
    setError(null);
  }

  const esEmpresa = tipoDocumento === 'ruc';

  /** El inalámbrico es servicio doméstico: no se venden empresas por esa vía,
   *  así que si se cambia a inalámbrico el alta vuelve a ser de persona. */
  useEffect(() => {
    if (tipoConexion === 'inalambrico' && tipoDocumento !== 'dni') {
      setTipoDocumento('dni');
      setRuc('');
      setResponsableNombre('');
      setConsultaRuc(null);
      setResponsableAuto(false);
    }
  }, [tipoConexion, tipoDocumento]);

  /** Escribir el DNI dispara dos preguntas distintas, y conviene no
   *  confundirlas: a RENIEC, cómo se llama esta persona; a nuestro propio
   *  sistema, si ya le vendimos internet alguna vez.
   *
   *  La segunda es la que importa aquí. Un DNI repetido casi siempre es un
   *  error de tecleo —y verlo ahora, con el nombre del titular delante, es
   *  como se descubre—, pero a veces es el mismo cliente pidiendo otra
   *  línea. Preguntarlo mientras escribe, y no al guardar, es lo que
   *  convierte un rechazo seco en una decisión. */
  function cambiarDni(valor: string) {
    const v = valor.replace(/\D/g, '');
    setDni(v);
    setConsultaDni(null);
    setLineasDni(null);
    setEsLineaAdicional(false);
    if (v.length !== 8) return;
    void buscarNombre('dni', v);
    // Si esta consulta falla, el alta sigue su curso: el servidor rechaza
    // igual el DNI repetido. Esto adelanta el aviso, no lo sustituye.
    void verificarDni(v)
      .then(setLineasDni)
      .catch(() => setLineasDni(null));
  }

  /** Al completar el documento se busca el nombre. Si no se puede, se deja
   *  escrito el motivo y el campo sigue editable: el alta nunca se bloquea. */
  async function buscarNombre(tipo: 'dni' | 'ruc', numero: string) {
    setBuscando(tipo);
    try {
      const r = await consultarDocumento(tipo, numero);
      if (tipo === 'dni') setConsultaDni(r);
      else setConsultaRuc(r);

      // El DNI llena el nombre del titular, o el del responsable si es empresa.
      // Se sobrescribe solo lo que puso una consulta anterior: si el operador
      // escribió el nombre a mano, se queda como lo dejó.
      const aplicar = (
        valorActual: string,
        eraAuto: boolean,
        poner: (v: string) => void,
        marcar: (v: boolean) => void,
      ) => {
        if (r.encontrado && r.nombre) {
          if (eraAuto || !valorActual.trim()) {
            poner(r.nombre);
            marcar(true);
          }
        } else if (eraAuto) {
          // El documento cambió y el nuevo no se encontró: el nombre anterior
          // ya no corresponde, así que se limpia en vez de dejarlo desfasado.
          poner('');
          marcar(false);
        }
      };

      if (tipo === 'dni' && esEmpresa) {
        aplicar(responsableNombre, responsableAuto, setResponsableNombre, setResponsableAuto);
      } else {
        aplicar(nombre, nombreAuto, setNombre, setNombreAuto);
      }
    } catch {
      const fallo = {
        encontrado: false,
        nombre: null,
        origen: 'sin_respuesta',
        motivo: 'No se pudo consultar. Escribe el nombre a mano.',
      } as ConsultaDocumento;
      if (tipo === 'dni') setConsultaDni(fallo);
      else setConsultaRuc(fallo);
    } finally {
      setBuscando(null);
    }
  }

  /** Lo que se muestra cuando el DNI escrito ya tiene servicio.
   *
   *  No es un error: es una pregunta. Se enseña con qué nombre está
   *  anotada esa persona y qué líneas tiene, porque eso es lo que deja
   *  distinguir «me equivoqué de documento» de «es el mismo cliente». */
  const avisoLineas = !lineasDni?.existe ? null : (
    <div className="mt-2 rounded-lg border border-ld bg-surface-2 p-3">
      <div className="flex items-start gap-2">
        <Icon
          icon="tabler:info-circle"
          width={18}
          className="mt-0.5 shrink-0 text-warning-text"
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-foreground">
            Este DNI ya tiene servicio
          </p>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {lineasDni.titular}
          </p>

          <ul className="mt-2 space-y-1.5">
            {lineasDni.lineas.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                <span className="font-mono font-semibold text-foreground">
                  {l.usuario_pppoe}
                </span>
                <span className="text-muted-foreground">
                  {l.zona ?? 'sin zona'}
                </span>
                <StatusBadge estado={l.estado ?? ''} punto className="py-0.5" />
              </li>
            ))}
          </ul>

          {lineasDni.puede_agregar && lineasDni.proxima_linea ? (
            <label className="mt-3 flex cursor-pointer items-start gap-2.5">
              <Switch
                checked={esLineaAdicional}
                onCheckedChange={setEsLineaAdicional}
                className="mt-0.5"
              />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-foreground">
                  Es otra línea para la misma persona
                </span>
                <span className="block text-xs text-muted-foreground">
                  Se registrará como{' '}
                  <b className="font-mono text-foreground">
                    {usuarioDeLinea(dni, lineasDni.proxima_linea)}
                  </b>
                  , su {etiquetaLinea(lineasDni.proxima_linea)}.
                </span>
              </span>
            </label>
          ) : (
            <p className="mt-3 text-xs text-warning-text">
              Ya tiene las tres líneas que permite el sistema. Para una más
              hay que dar de baja alguna.
            </p>
          )}
        </div>
      </div>
    </div>
  );

  /** Aviso bajo el campo, con el tono según lo que pasó. */
  function AvisoConsulta({ r, tipo }: { r: ConsultaDocumento | null; tipo: 'dni' | 'ruc' }) {
    if (buscando === tipo) {
      return <p className="mt-1.5 text-xs text-muted-foreground">Buscando el nombre…</p>;
    }
    if (!r) return null;
    if (r.origen === 'sistema') {
      return <p className="mt-1.5 text-xs text-warning-text">{r.motivo}</p>;
    }
    if (r.encontrado) {
      return (
        <p className="mt-1.5 text-xs text-success-text">
          Nombre traído automáticamente
          {r.estado ? ` · ${r.estado}` : ''}
          {r.uso && r.uso.aviso ? ` · quedan ${r.uso.restantes} consultas este mes` : ''}
        </p>
      );
    }
    return <p className="mt-1.5 text-xs text-muted-foreground">{r.motivo}</p>;
  }

  // Las cajas de la zona elegida. Si la zona cambia, las de antes ya no
  // sirven para medir nada.
  useEffect(() => {
    if (!zonaId) {
      setCajasZona([]);
      return;
    }
    let vigente = true;
    listCajasNap(Number(zonaId))
      .then((c) => {
        if (vigente) setCajasZona(c);
      })
      .catch(() => {
        if (vigente) setCajasZona([]);
      });
    return () => {
      vigente = false;
    };
  }, [zonaId]);

  /** La caja NAP más cercana a la casa, con sus bornes libres.
   *
   *  Es la respuesta a "¿acá hay cobertura?" en el momento de registrar, en
   *  vez de mandar al técnico a mirarlo. La distancia es en línea recta: el
   *  drop da vueltas por los postes, así que dice qué caja es la candidata,
   *  no cuánto cable hace falta. */
  const zonaSeleccionada = zonas.find((z) => String(z.id) === zonaId) ?? null;
  const cercana = coords ? masCercano(coords, cajasZona) : null;
  const libresCercana = cercana
    ? cercana.punto.bornes.filter((b) => b.estado === 'libre').length
    : 0;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!zonaId || !planId) {
      setError('Selecciona zona y plan.');
      return;
    }
    // El servidor rechaza igual el DNI repetido; esto evita que se entere
    // después de haber llenado la ficha entera.
    if (lineasDni?.existe && !esLineaAdicional) {
      setError(
        lineasDni.puede_agregar
          ? 'Ese DNI ya tiene servicio. Si es otra línea para la misma persona, marca la opción; si no, revisa el documento.'
          : 'Ese DNI ya tiene las tres líneas que permite el sistema.',
      );
      return;
    }
    if (esEmpresa) {
      if (!/^(10|15|17|20)\d{9}$/.test(ruc)) {
        setError('El RUC debe tener 11 dígitos y empezar en 10, 15, 17 o 20.');
        return;
      }
      if (!responsableNombre.trim()) {
        setError('Indica el nombre del responsable de la empresa.');
        return;
      }
    }
    if (migrado) {
      const d = Number(diaPago);
      if (!Number.isInteger(d) || d < 1 || d > 31) {
        setError('Indica el día de pago del cliente migrado (un número del 1 al 31).');
        return;
      }
    }
    setLoading(true);
    try {
      const cliente = await createCliente({
        nombre,
        tipo_documento: tipoDocumento,
        dni,
        ruc: esEmpresa ? ruc : undefined,
        responsable_nombre: esEmpresa ? responsableNombre.trim() : undefined,
        telefono: telefono || undefined,
        direccion: direccion || undefined,
        lat: coords?.lat,
        lng: coords?.lng,
        zona_id: Number(zonaId),
        plan_id: Number(planId),
        cantidad_tv: Number(cantidadTv) || 0,
        tipo_conexion: tipoConexion,
        linea_adicional: esLineaAdicional,
        migrado,
        notas: notas || undefined,
      });
      if (migrado) {
        // Un migrado no espera al técnico ni recibe mensajes: queda activo de
        // una vez. La IP es la que ya tiene en el router — se intenta tomar
        // sola; si el router no contesta, se completa luego desde la ficha.
        let ip: string | null = null;
        try {
          ip = (await ipsDisponibles(cliente.id)).sugerida;
        } catch {
          ip = null;
        }
        const activo = await activarMigrado(cliente.id, {
          dia_de_pago: Number(diaPago),
          ip_estatica: ip,
        });
        resetForm();
        onOpenChange(false);
        onCreated?.();
        // El diálogo de planta (caja/borne/ONU) es solo para fibra. Un
        // inalámbrico no tiene nada de eso: va directo a su ficha.
        if (tipoConexion === 'fibra_optica') {
          toast.success('Cliente migrado activado', {
            description: 'Ahora registra su caja, borne y equipo — lo que sepas.',
          });
          setMigradoListo(activo);
        } else {
          toast.success('Cliente migrado activado');
          navigate(`/clientes/${activo.id}`);
        }
        return;
      }
      resetForm();
      onOpenChange(false);
      onCreated?.();
      toast.success('Cliente registrado');
      navigate(`/clientes/${cliente.id}`);
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : 'No se pudo registrar el cliente');
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
    <FormDialog
      open={open}
      onOpenChange={(o) => {
        if (!o) resetForm();
        onOpenChange(o);
      }}
      title="Registrar cliente"
      subtitle="Crea un nuevo cliente en el sistema"
      icon="tabler:user-plus"
      tone="brand"
      size="lg"
      footer={
        <FormActions
          onCancel={() => onOpenChange(false)}
          submitLabel={migrado ? 'Registrar y activar' : 'Registrar'}
          submitForm="cliente-create-form"
          submitting={loading}
        />
      }
    >
      <form id="cliente-create-form" onSubmit={handleSubmit} className="flex flex-col gap-5">
        <FormCallout>
          {migrado ? (
            <>
              <strong className="font-semibold">Queda activo de inmediato</strong> — es un cliente
              del sistema anterior: no pasa por el técnico ni recibe mensajes. El usuario y clave
              PPPoE se generan a partir del DNI{esEmpresa ? ' del responsable' : ''}.
            </>
          ) : (
            <>
              <strong className="font-semibold">Queda pendiente de aprobación</strong> — el usuario y
              clave PPPoE se generan automáticamente a partir del DNI
              {esEmpresa ? ' del responsable' : ''}.
            </>
          )}
        </FormCallout>

        {/* Tipo de cliente: cambia qué campos se piden debajo.
            Solo en fibra — el inalámbrico es doméstico, nunca empresa. */}
        {tipoConexion === 'fibra_optica' && (
          <div>
            <Label className="mb-2 gap-1.5 text-[13px] font-semibold">
              <Icon icon="tabler:users" width={16} className="text-primary-text" />
              Tipo de cliente
            </Label>
            <SegmentedChoice
              label="Tipo de cliente"
              valor={tipoDocumento}
              onChange={setTipoDocumento}
              opciones={[
                { valor: 'dni', etiqueta: 'Persona', icono: 'tabler:user' },
                { valor: 'ruc', etiqueta: 'Empresa', icono: 'tabler:building' },
              ]}
            />
          </div>
        )}

        <FormGrid>
          {esEmpresa ? (
            <>
              <FormSection title="Datos de la empresa" icon="tabler:building">
                <FormField label="Razón social" htmlFor="nombre" required>
                  <FieldIcon icon="tabler:building">
                    <Input
                      id="nombre"
                      value={nombre}
                      onChange={(e) => {
                        setNombre(e.target.value);
                        setNombreAuto(false);
                      }}
                      required
                    />
                  </FieldIcon>
                </FormField>

                <FormField label="RUC" htmlFor="ruc" required>
                  <FieldIcon icon="tabler:id">
                    <Input
                      id="ruc"
                      value={ruc}
                      onChange={(e) => {
                        const v = e.target.value.replace(/\D/g, '');
                        setRuc(v);
                        setConsultaRuc(null);
                        if (v.length === 11) void buscarNombre('ruc', v);
                      }}
                      maxLength={11}
                      inputMode="numeric"
                      placeholder="11 números"
                      required
                    />
                  </FieldIcon>
                  <AvisoConsulta r={consultaRuc} tipo="ruc" />
                </FormField>
              </FormSection>

              <FormSection title="Responsable del servicio" icon="tabler:user-shield">
                <FormField label="Responsable del servicio" htmlFor="responsable" required>
                  <FieldIcon icon="tabler:user">
                    <Input
                      id="responsable"
                      value={responsableNombre}
                      onChange={(e) => {
                        setResponsableNombre(e.target.value);
                        setResponsableAuto(false);
                      }}
                      required
                    />
                  </FieldIcon>
                </FormField>

                <FormField
                  label="DNI del responsable"
                  htmlFor="dni"
                  required
                  hint="De este DNI salen el usuario y la clave PPPoE. El RUC no se usa como credencial porque es información pública."
                >
                  <FieldIcon icon="tabler:id">
                    <Input
                      id="dni"
                      value={dni}
                      onChange={(e) => cambiarDni(e.target.value)}
                      maxLength={8}
                      placeholder="8 números"
                      inputMode="numeric"
                      pattern="\d{8}"
                      required
                    />
                  </FieldIcon>
                  <AvisoConsulta r={consultaDni} tipo="dni" />
                  {avisoLineas}
                </FormField>
              </FormSection>
            </>
          ) : (
            <FormSection title="Datos del titular" icon="tabler:user">
              <FormField label="Nombre completo" htmlFor="nombre" required>
                <FieldIcon icon="tabler:user">
                  <Input
                    id="nombre"
                    value={nombre}
                    onChange={(e) => {
                      setNombre(e.target.value);
                      setNombreAuto(false);
                    }}
                    required
                  />
                </FieldIcon>
              </FormField>

              <FormField label="DNI" htmlFor="dni" required>
                <FieldIcon icon="tabler:id">
                  <Input
                    id="dni"
                    value={dni}
                    onChange={(e) => cambiarDni(e.target.value)}
                    maxLength={8}
                    placeholder="8 números"
                    inputMode="numeric"
                    pattern="\d{8}"
                    required
                  />
                </FieldIcon>
                <AvisoConsulta r={consultaDni} tipo="dni" />
                {avisoLineas}
              </FormField>
            </FormSection>
          )}

          <FormSection title="Información de contacto" icon="tabler:address-book">
            <FormField label="Teléfono / WhatsApp" icon="tabler:brand-whatsapp" htmlFor="telefono">
              <FieldIcon icon="tabler:brand-whatsapp">
                <Input id="telefono" value={telefono} onChange={(e) => setTelefono(e.target.value)} />
              </FieldIcon>
            </FormField>

            <FormField label="Dirección" icon="tabler:map-2" htmlFor="direccion">
              <FieldIcon icon="tabler:map-2">
                <Input
                  id="direccion"
                  value={direccion}
                  onChange={(e) => setDireccion(e.target.value)}
                />
              </FieldIcon>
            </FormField>

            {/* La ubicación de la casa. Dos formas de poner lo mismo: pegar lo
                copiado de Google Maps, o marcarlo en el mapa. La primera es
                más exacta cuando ya se midió en otra parte; la segunda, para
                cuando no. Es opcional: el técnico puede corregirla al
                instalar. */}
            <div className="md:col-span-2 rounded-xl border border-ld bg-surface-2 p-3.5">
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-[230px] flex-1">
                  <CampoCoordenadas
                    label="Ubicación de la casa (opcional)"
                    valor={coords}
                    onChange={setCoords}
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setMapaAbierto(true)}
                  className="gap-1.5"
                >
                  <Icon icon="tabler:map-pin" height={17} />
                  {coords ? 'Ajustar en el mapa' : 'Marcar en el mapa'}
                </Button>
              </div>

              {/* La caja más cercana, en cuanto hay ubicación y zona. */}
              {coords && cercana && (
                <div
                  className={`mt-3 flex items-start gap-2 rounded-lg px-3 py-2 text-xs ${
                    cercana.metros <= 150 && libresCercana > 0
                      ? 'bg-lightsuccess text-success-text'
                      : 'bg-lightwarning text-warning-text'
                  }`}
                >
                  <Icon
                    icon={
                      cercana.metros <= 150 && libresCercana > 0
                        ? 'tabler:circle-check'
                        : 'tabler:alert-triangle'
                    }
                    height={15}
                    className="mt-px shrink-0"
                  />
                  <span>
                    Caja más cercana: <b>{cercana.punto.codigo}</b>, a{' '}
                    <b>{metrosEnTexto(cercana.metros)}</b> en línea recta ·{' '}
                    {libresCercana === 0
                      ? 'sin bornes libres'
                      : `${libresCercana} borne${libresCercana === 1 ? '' : 's'} libre${libresCercana === 1 ? '' : 's'}`}
                    {cercana.metros > 150 && ' — queda lejos, habrá que tender más cable'}
                  </span>
                </div>
              )}

              {coords && zonaId && cajasZona.length > 0 && !cercana && (
                <p className="mt-3 text-xs text-muted-foreground">
                  Ninguna caja NAP de esta zona tiene ubicación en el mapa
                  todavía, así que no se puede decir cuál queda más cerca.
                </p>
              )}
            </div>
          </FormSection>

          <FormSection title="Datos del servicio" icon="tabler:router">
            {/* La sección desde la que se registra ya decide el tipo */}
            {!tipoInicial && (
              <FormField label="Tipo de conexión" icon="tabler:router">
                <Select
                  value={tipoConexion}
                  onValueChange={(v) => setTipoConexion(v as 'fibra_optica' | 'inalambrico')}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="fibra_optica">Fibra óptica</SelectItem>
                    <SelectItem value="inalambrico">Inalámbrico</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>
            )}

            <FormField label="Zona" icon="tabler:map-pin" required>
              <FieldIcon icon="tabler:map-pin">
                <Select value={zonaId} onValueChange={setZonaId}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Selecciona una zona" />
                  </SelectTrigger>
                  <SelectContent>
                    {zonas.map((z) => (
                      <SelectItem key={z.id} value={String(z.id)}>
                        {z.nombre}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FieldIcon>
            </FormField>

            <FormField label="Plan" icon="tabler:stack-2" required>
              <FieldIcon icon="tabler:stack-2">
                <Select value={planId} onValueChange={setPlanId}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Selecciona un plan" />
                  </SelectTrigger>
                  <SelectContent>
                    {planes.map((p) => (
                      <SelectItem key={p.id} value={String(p.id)}>
                        {p.nombre} — S/ {p.precio}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FieldIcon>
            </FormField>

            <FormField label="Cantidad de TV" icon="tabler:device-tv" htmlFor="cantidadTv">
              <Input
                id="cantidadTv"
                type="number"
                min={0}
                value={cantidadTv}
                onChange={(e) => setCantidadTv(e.target.value)}
              />
            </FormField>

            <FormField
              label="¿Viene del sistema anterior?"
              icon="tabler:history"
              htmlFor="migrado"
              wide
            >
              <div className="flex items-start gap-3 rounded-lg border border-border bg-muted/40 p-3">
                <Switch id="migrado" checked={migrado} onCheckedChange={setMigrado} />
                <div className="min-w-0 text-sm">
                  <p className="font-medium text-foreground">
                    {migrado ? 'Cliente migrado' : 'Cliente nuevo'}
                  </p>
                  <p className="mt-0.5 text-muted-foreground">
                    {migrado
                      ? 'Queda ACTIVO de inmediato, sin pasar por el técnico y sin enviarle ningún mensaje de WhatsApp — ya estaba conectado en el sistema anterior. Indica su día de pago; la caja, borne y equipo se registran enseguida (lo que sepas).'
                      : 'La instalación exigirá caja NAP, borne, equipo y fotos, como debe ser para todo cliente nuevo.'}
                  </p>
                </div>
              </div>
            </FormField>

            {migrado && (
              <FormField
                label="Día de pago"
                icon="tabler:calendar-dollar"
                htmlFor="diaPago"
                required
                hint="El día del mes en que paga (1 a 31), como venía del sistema anterior. Si es 26 o más, el sistema lo cobra el 1."
              >
                <Input
                  id="diaPago"
                  type="number"
                  min={1}
                  max={31}
                  value={diaPago}
                  onChange={(e) => setDiaPago(e.target.value)}
                  placeholder="Ej: 10"
                />
              </FormField>
            )}

            <FormField label="Notas" icon="tabler:notes" htmlFor="notas" wide>
              <Textarea
                id="notas"
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Observaciones adicionales…"
              />
            </FormField>
          </FormSection>
        </FormGrid>

        {error && (
          <FormCallout tone="error">
            <span className="font-medium">{error}</span>
          </FormCallout>
        )}
      </form>
    </FormDialog>

      {/* El mapa, en su propia ventana: dentro del formulario robaría la mitad
          del alto y dejaría el resto de los campos sin sitio. */}
      <FormDialog
        open={mapaAbierto}
        onOpenChange={setMapaAbierto}
        title="¿Dónde está la casa?"
        subtitle={
          zonaSeleccionada
            ? `Zona ${zonaSeleccionada.nombre} — las cajas NAP y su alcance salen en el mapa`
            : 'Elige la zona antes, y el mapa te mostrará sus cajas NAP'
        }
        icon="tabler:map-pin"
        size="xl"
        footer={
          <FormActions
            onCancel={() => setMapaAbierto(false)}
            cancelLabel="Cerrar"
            submitLabel="Usar esta ubicación"
            submitIcon="tabler:check"
            onSubmit={() => setMapaAbierto(false)}
            disabled={!coords}
          />
        }
      >
        <SelectorUbicacion
          valor={coords}
          onChange={setCoords}
          cajas={cajasZona.map((c) => ({
            id: c.id,
            codigo: c.codigo,
            lat: c.lat,
            lng: c.lng,
            libres: c.bornes.filter((b) => b.estado === 'libre').length,
          }))}
          alto={440}
        />
      </FormDialog>

      {/* Planta del migrado recién activado: el mismo diálogo de la ficha. Al
          cerrarlo (guarde o no), lo llevamos a su ficha. */}
      {migradoListo && (
        <CompletarDatosDialog
          cliente={migradoListo}
          open={!!migradoListo}
          onOpenChange={(o) => {
            if (o) return;
            const dest = `/clientes/${migradoListo.id}`;
            setMigradoListo(null);
            navigate(dest);
          }}
          onListo={() => { /* onOpenChange(false) ya navega a la ficha */ }}
        />
      )}
    </>
  );
};

export default ClienteCreateDialog;
