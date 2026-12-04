import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Icon } from '@iconify/react';
import { toast } from 'sonner';
import CardBox from 'src/components/shared/CardBox';
import ConfirmDialog from 'src/components/shared/ConfirmDialog';
import BotonDescargarReporte from 'src/components/shared/BotonDescargarReporte';
import { useCurrentUser } from 'src/lib/useCurrentUser';
import { puedeAccion } from 'src/lib/permisos';
import { Badge } from 'src/components/ui/badge';
import { Button } from 'src/components/ui/button';
import { Input } from 'src/components/ui/input';
import { Textarea } from 'src/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from 'src/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from 'src/components/ui/table';
import {
  FieldIcon,
  FormActions,
  FormCallout,
  FormDialog,
  FormField,
} from 'src/components/shared/form';
import ClienteSearchInput from 'src/components/apps/pagos/ClienteSearchInput';
import CarritoMeses from 'src/components/apps/pagos/CarritoMeses';
import ReciboDialog from 'src/components/apps/pagos/ReciboDialog';
import {
  listPagos,
  createPago,
  instalacionSugerida,
  deletePago,
  subirComprobantePago,
  getComprobanteBlobUrl,
  getRecaudadoHoy,
  getClientesSinPago,
  type ClienteMoroso,
  getClientesCortados,
  getPausasPorVencer,
  getCompromisosVigentes,
  type ClienteConCompromiso,
  descargarReportePagos,
  type Pago,
  type EstadoPago,
  type ClienteCortado,
} from 'src/lib/pagos';
import { enviarAvisoCobro, enviarMensajeCliente } from 'src/lib/whatsapp';
import {
  reactivarCliente,
  darCompromisoPago,
  quitarCompromisoPago,
  type ClienteListItem,
} from 'src/lib/clientes';

const MESES = [
  { value: '01', label: 'Enero' },
  { value: '02', label: 'Febrero' },
  { value: '03', label: 'Marzo' },
  { value: '04', label: 'Abril' },
  { value: '05', label: 'Mayo' },
  { value: '06', label: 'Junio' },
  { value: '07', label: 'Julio' },
  { value: '08', label: 'Agosto' },
  { value: '09', label: 'Septiembre' },
  { value: '10', label: 'Octubre' },
  { value: '11', label: 'Noviembre' },
  { value: '12', label: 'Diciembre' },
];

function tiempoDesde(iso: string | null): string {
  if (!iso) return '';
  const dias = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (dias <= 0) return 'hoy';
  if (dias === 1) return 'hace 1 día';
  if (dias < 30) return `hace ${dias} días`;
  const meses = Math.floor(dias / 30);
  if (meses < 12) return meses === 1 ? 'hace 1 mes' : `hace ${meses} meses`;
  const anios = Math.floor(meses / 12);
  return anios === 1 ? 'hace 1 año' : `hace ${anios} años`;
}

/** Días hasta el vencimiento (negativo = ya venció). Anclado a mediodía para
 *  que la zona horaria no corra el día. */
function diasHastaVenc(iso: string | null): number | null {
  if (!iso) return null;
  const venc = new Date(`${iso.slice(0, 10)}T12:00:00`).getTime();
  return Math.round((venc - Date.now()) / 86400000);
}

function etiquetaVenc(dias: number | null): string {
  if (dias == null) return 'Sin vencimiento';
  if (dias < -1) return `Venció hace ${Math.abs(dias)} días`;
  if (dias === -1) return 'Venció ayer';
  if (dias === 0) return 'Vence hoy';
  if (dias === 1) return 'Vence en 1 día';
  return `Vence en ${dias} días`;
}

function tonoVenc(dias: number | null): string {
  if (dias == null) return 'bg-muted text-muted-foreground';
  if (dias < 0) return 'bg-lighterror text-error-text';
  if (dias <= 2) return 'bg-lightwarning text-warning-text';
  return 'bg-lightsuccess text-success-text';
}

/** Fecha "2026-12-05" → "05/12/2026" (para la ficha y el recordatorio). */
function fechaCorta(iso: string | null): string {
  if (!iso) return '—';
  const [a, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
}

const ESTADO_LABEL: Record<EstadoPago, string> = {
  pagado: 'Al día',
  pendiente: 'Pendiente',
  vencido: 'Atrasado',
  corte_temporal: 'Corte temporal',
};

const ESTADO_BADGE: Record<EstadoPago, string> = {
  pagado: 'bg-lightsuccess text-success-text',
  pendiente: 'bg-lightwarning text-warning-text',
  vencido: 'bg-lighterror text-error-text',
  corte_temporal: 'bg-muted text-muted-foreground',
};

const ESTADO_CLIENTE_LABEL: Record<string, string> = {
  activo: 'Activo',
  suspendido: 'Suspendido',
  pausado: 'Pausado',
  aprobado: 'Aprobado',
  no_instalado: 'No instalado',
  pendiente_aprobacion: 'Pendiente',
  anulado: 'Anulado',
  rechazado: 'Rechazado',
};

const ESTADO_CLIENTE_BADGE: Record<string, string> = {
  activo: 'bg-lightsuccess text-success-text',
  suspendido: 'bg-lighterror text-error-text',
  pausado: 'bg-lightinfo text-info-text',
};

const METODOS_PAGO = [
  { value: 'efectivo', label: 'Efectivo' },
  { value: 'yape', label: 'Yape' },
  { value: 'plin', label: 'Plin' },
  { value: 'transferencia', label: 'Transferencia' },
  { value: 'deposito', label: 'Depósito' },
  { value: 'otro', label: 'Otro' },
];

const hoy = new Date().toISOString().split('T')[0];
const mesActual = hoy.slice(0, 7);

/** El mes que el cliente realmente debe según su propio ciclo (fecha de
 * vencimiento), no el mes calendario. */
function mesQueDebe(c: ClienteListItem | null): string {
  return c?.fecha_vencimiento ? c.fecha_vencimiento.slice(0, 7) : mesActual;
}

function labelAtraso(dias: number): string {
  if (dias <= 0) return 'Vence hoy';
  if (dias === 1) return '1 día de atraso';
  return `${dias} días de atraso`;
}

/** El recordatorio de pago, armado con los datos REALES del cliente. Es una
 *  vista previa: al enviar, el servidor arma y manda el texto definitivo. */
function textoRecordatorio(c: ClienteListItem | null): string {
  if (!c) return '';
  const nombre = c.nombre.split(' ')[0];
  const plan = c.plan?.nombre ?? 'Internet';
  const venc = fechaCorta(c.fecha_vencimiento);
  const monto = c.monto_mensual != null ? c.monto_mensual.toFixed(2) : '—';
  return (
    `Hola ${nombre}, te recordamos que tu servicio de internet (${plan}) vence el ${venc}.\n\n` +
    `Puedes realizar tu pago de S/ ${monto} para evitar la suspensión del servicio.\n\n` +
    `¡Gracias por tu preferencia!`
  );
}

type CategoriaControl = 'atrasado' | 'cortado' | 'pausado' | 'con_compromiso';

type ClienteControl = ClienteListItem & {
  categoria: CategoriaControl;
  dias_atraso?: number;
  cortado_en?: string | null;
  dias_restantes?: number;
};

const CATEGORIA_FILTRO_LABEL: Record<'todos' | CategoriaControl, string> = {
  todos: 'Todos los que requieren atención',
  atrasado: 'Atrasados',
  cortado: 'Cortados',
  pausado: 'Pausados',
  con_compromiso: 'Con compromiso de pago',
};

const SITUACION_LABEL: Record<CategoriaControl, { texto: string; clase: string }> = {
  atrasado: { texto: 'Atrasado', clase: 'bg-lighterror text-error-text' },
  cortado: { texto: 'Cortado', clase: 'bg-lighterror text-error-text' },
  pausado: { texto: 'Pausado', clase: 'bg-lightinfo text-info-text' },
  con_compromiso: { texto: 'Con compromiso', clase: 'bg-lightprimary text-primary-text' },
};

const Pagos = () => {
  const { user } = useCurrentUser();
  /** Atención al cliente cobra, pero no corrige el histórico. */
  const puedeBorrarPago = puedeAccion('pagos.borrar', user?.rol);
  const navigate = useNavigate();

  const cobroRef = useRef<HTMLDivElement | null>(null);

  // Ventanas flotantes: clientes por cobrar e historial completo.
  const [cobrarModalOpen, setCobrarModalOpen] = useState(false);
  const [historialModalOpen, setHistorialModalOpen] = useState(false);
  const [modalSearch, setModalSearch] = useState('');

  const [pagos, setPagos] = useState<Pago[]>([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const anioActual = new Date().getFullYear();
  const [mesSel, setMesSel] = useState('todos');
  const [anioSel, setAnioSel] = useState(String(anioActual));
  const mesFiltro = mesSel === 'todos' ? '' : `${anioSel}-${mesSel}`;
  const [estadoFiltro, setEstadoFiltro] = useState('todos');
  const [search, setSearch] = useState('');

  const [sinPago, setSinPago] = useState<ClienteMoroso[]>([]);
  const [cortados, setCortados] = useState<ClienteCortado[]>([]);
  const [pausas, setPausas] = useState<ClienteListItem[]>([]);
  const [compromisos, setCompromisos] = useState<ClienteConCompromiso[]>([]);
  const [quitandoCompromiso, setQuitandoCompromiso] = useState<ClienteListItem | null>(null);
  const [controlFiltro, setControlFiltro] = useState<'todos' | CategoriaControl>('todos');
  const [compromisoCliente, setCompromisoCliente] = useState<ClienteListItem | null>(null);
  const [compromisoFecha, setCompromisoFecha] = useState('');
  const [compromisoError, setCompromisoError] = useState<string | null>(null);
  const [guardandoCompromiso, setGuardandoCompromiso] = useState(false);
  const [recaudadoHoy, setRecaudadoHoy] = useState(0);

  // ── Cliente seleccionado + formulario de cobro (inline "Cobro rápido") ──
  const [clienteSel, setClienteSel] = useState<ClienteListItem | null>(null);
  const [subtotal, setSubtotal] = useState('');
  const [descuento, setDescuento] = useState('0');
  const [cargoInstalacion, setCargoInstalacion] = useState('');
  const [aplicaInstalacion, setAplicaInstalacion] = useState(false);
  const [mesPagado, setMesPagado] = useState(mesActual);
  const [fechaPago, setFechaPago] = useState(hoy);
  const [metodoPago, setMetodoPago] = useState('efectivo');
  const [numeroOperacion, setNumeroOperacion] = useState('');
  const [comprobanteFile, setComprobanteFile] = useState<File | null>(null);
  const [mesesPago, setMesesPago] = useState('1');
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  // ── WhatsApp (recordatorio y mensaje personalizado) ──
  const [enviandoAviso, setEnviandoAviso] = useState(false);
  const [mensajeCliente, setMensajeCliente] = useState<ClienteListItem | null>(null);
  const [mensajeTexto, setMensajeTexto] = useState('');
  const [enviandoMensaje, setEnviandoMensaje] = useState(false);

  const [borrando, setBorrando] = useState<Pago | null>(null);
  const [comprobanteAbierto, setComprobanteAbierto] = useState<{ pago: Pago; url: string } | null>(null);
  const [reciboAbierto, setReciboAbierto] = useState<number | null>(null);
  const [cargandoComprobanteId, setCargandoComprobanteId] = useState<number | null>(null);

  async function reload() {
    setLoading(true);
    try {
      const data = await listPagos({
        page,
        mes: mesFiltro || undefined,
        estado: estadoFiltro === 'todos' ? undefined : (estadoFiltro as EstadoPago),
        search: search || undefined,
      });
      setPagos(data.items);
      setPages(data.pages);
      setTotal(data.total);
    } finally {
      setLoading(false);
    }
  }

  async function reloadResumen() {
    const [recaudado, morosos, cortadosData, pausasData, compromisosData] = await Promise.all([
      getRecaudadoHoy().catch(() => ({ total: 0, fecha: '', cantidad: 0 })),
      getClientesSinPago(),
      getClientesCortados(),
      getPausasPorVencer(),
      getCompromisosVigentes(),
    ]);
    setRecaudadoHoy(recaudado.total ?? 0);
    setSinPago(morosos);
    setCortados(cortadosData);
    setPausas(pausasData);
    setCompromisos(compromisosData);
  }

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, mesSel, anioSel, estadoFiltro]);

  useEffect(() => {
    reloadResumen();
  }, []);

  useEffect(() => {
    setPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mesSel, anioSel, estadoFiltro]);

  /** Pregunta al servidor si a este cliente le toca cobro de instalación. */
  async function cargarInstalacion(c: ClienteListItem | null) {
    if (!c) {
      setAplicaInstalacion(false);
      setCargoInstalacion('');
      return;
    }
    try {
      const s = await instalacionSugerida(c.id);
      setAplicaInstalacion(s.aplica);
      setCargoInstalacion(s.aplica ? String(s.costo) : '');
    } catch {
      setAplicaInstalacion(false);
      setCargoInstalacion('');
    }
  }

  /** Deja listo el formulario de cobro para este cliente (sin diálogo: el
   *  "Cobro rápido" vive inline a la derecha). */
  function seleccionarCliente(c: ClienteListItem | null, irACobro = false) {
    setClienteSel(c);
    cargarInstalacion(c);
    setSubtotal(c?.monto_mensual != null ? c.monto_mensual.toFixed(2) : '');
    setDescuento('0');
    setMesPagado(mesQueDebe(c));
    setFechaPago(hoy);
    setMetodoPago('efectivo');
    setNumeroOperacion('');
    setComprobanteFile(null);
    setMesesPago('1');
    setError(null);
    if (irACobro && c) {
      requestAnimationFrame(() => cobroRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    }
  }

  function limpiarCobro() {
    seleccionarCliente(clienteSel);
  }

  const cuotaCliente = clienteSel?.monto_mensual ?? 0;
  const mesesNum = Number(mesesPago) || 1;
  const subtotalNum = Number(subtotal) || 0;
  const descuentoNum = Number(descuento) || 0;
  const totalAPagar = subtotalNum - descuentoNum;
  const cargoInstalacionNum = aplicaInstalacion ? Number(cargoInstalacion) || 0 : 0;
  const totalACobrar = totalAPagar + cargoInstalacionNum;

  function cambiarMeses(cantidad: number) {
    setMesesPago(String(cantidad));
    if (cuotaCliente) setSubtotal((cuotaCliente * cantidad).toFixed(2));
  }

  async function handleSubmit() {
    setError(null);
    if (!clienteSel) {
      setError('Selecciona un cliente.');
      return;
    }
    if (totalAPagar <= 0) {
      setError('El descuento no puede ser igual ni mayor que el subtotal.');
      return;
    }
    setGuardando(true);
    try {
      const pago = await createPago({
        cliente_id: clienteSel.id,
        monto: Number(totalAPagar.toFixed(2)),
        mes_pagado: mesPagado,
        fecha_pago: fechaPago,
        metodo_pago: metodoPago,
        numero_operacion: numeroOperacion || undefined,
        meses: mesesNum,
        descuento: descuentoNum,
        cargo_instalacion: aplicaInstalacion ? cargoInstalacionNum : undefined,
      });
      if (comprobanteFile) {
        try {
          await subirComprobantePago(pago.id, comprobanteFile);
        } catch {
          // El pago ya se registró — el comprobante se puede adjuntar después.
        }
      }
      reload();
      reloadResumen();
      toast.success('Pago registrado', {
        description: 'Imprime el recibo si lo necesitas.',
        action: { label: 'Ver recibo', onClick: () => setReciboAbierto(pago.id) },
      });
      limpiarCobro();
    } catch (err: any) {
      setError(err?.response?.data?.detail ?? 'No se pudo registrar el pago');
    } finally {
      setGuardando(false);
    }
  }

  async function handleReactivar(c: ClienteListItem) {
    try {
      await reactivarCliente(c.id);
      reloadResumen();
      toast.success(`${c.nombre} reactivado`);
    } catch (err: any) {
      toast.error(err?.response?.data?.detail ?? 'No se pudo reactivar al cliente');
    }
  }

  async function handleQuitarCompromiso() {
    if (!quitandoCompromiso) return;
    const quien = quitandoCompromiso;
    setQuitandoCompromiso(null);
    try {
      await quitarCompromisoPago(quien.id);
      reloadResumen();
      toast.success(`Se quitó el compromiso de ${quien.nombre}`);
    } catch (err: any) {
      toast.error(err?.response?.data?.detail ?? 'No se pudo quitar el compromiso');
    }
  }

  function abrirCompromiso(c: ClienteListItem) {
    setCompromisoCliente(c);
    const sugerida = new Date();
    sugerida.setDate(sugerida.getDate() + 7);
    setCompromisoFecha(sugerida.toISOString().split('T')[0]);
    setCompromisoError(null);
  }

  async function handleDarCompromiso() {
    if (!compromisoCliente) return;
    setGuardandoCompromiso(true);
    setCompromisoError(null);
    try {
      await darCompromisoPago(compromisoCliente.id, compromisoFecha);
      setCompromisoCliente(null);
      reloadResumen();
      toast.success('Compromiso de pago registrado');
    } catch (err: any) {
      setCompromisoError(err?.response?.data?.detail ?? 'No se pudo registrar el compromiso de pago');
    } finally {
      setGuardandoCompromiso(false);
    }
  }

  async function handleEnviarAviso(c: ClienteListItem) {
    if (enviandoAviso) return;
    setEnviandoAviso(true);
    try {
      await enviarAvisoCobro(c.id);
      toast.success(`Recordatorio enviado a ${c.nombre.split(' ')[0]}`);
    } catch (err: any) {
      toast.error(err?.response?.data?.detail ?? 'No se pudo enviar el recordatorio por WhatsApp');
    } finally {
      setEnviandoAviso(false);
    }
  }

  function abrirMensaje(c: ClienteListItem) {
    setMensajeCliente(c);
    setMensajeTexto('');
  }

  async function handleEnviarMensaje() {
    if (!mensajeCliente || !mensajeTexto.trim()) return;
    setEnviandoMensaje(true);
    try {
      await enviarMensajeCliente(mensajeCliente.id, mensajeTexto.trim());
      toast.success('Mensaje enviado por WhatsApp');
      setMensajeCliente(null);
      setMensajeTexto('');
    } catch (err: any) {
      toast.error(err?.response?.data?.detail ?? 'No se pudo enviar el mensaje');
    } finally {
      setEnviandoMensaje(false);
    }
  }

  async function handleEliminar() {
    if (!borrando) return;
    try {
      await deletePago(borrando.id);
      reload();
      reloadResumen();
      toast.success('Pago eliminado');
    } catch (err: any) {
      toast.error(err?.response?.data?.detail ?? 'No se pudo eliminar el pago');
    }
  }

  async function handleVerComprobante(p: Pago) {
    setCargandoComprobanteId(p.id);
    try {
      const url = await getComprobanteBlobUrl(p.id);
      setComprobanteAbierto({ pago: p, url });
    } catch {
      toast.error('No se pudo cargar el comprobante.');
    } finally {
      setCargandoComprobanteId(null);
    }
  }

  // Lista de clientes que requieren atención (orden alfabético estable).
  const conPlazo = new Set(compromisos.map((c) => c.id));
  const controlClientes: ClienteControl[] = [
    ...compromisos.map((c) => ({ ...c, categoria: 'con_compromiso' as const })),
    ...sinPago.filter((c) => !conPlazo.has(c.id)).map((c) => ({ ...c, categoria: 'atrasado' as const })),
    ...cortados.filter((c) => !conPlazo.has(c.id)).map((c) => ({ ...c, categoria: 'cortado' as const })),
    ...pausas.filter((c) => !conPlazo.has(c.id)).map((c) => ({ ...c, categoria: 'pausado' as const })),
  ].sort((a, b) => a.nombre.localeCompare(b.nombre));
  const controlFiltrados = controlFiltro === 'todos'
    ? controlClientes
    : controlClientes.filter((c) => c.categoria === controlFiltro);
  // Para la ventana "Clientes por cobrar": lo anterior + el buscador por
  // nombre/DNI del propio modal.
  const clientesPorCobrar = controlFiltrados.filter((c) => {
    const q = modalSearch.trim().toLowerCase();
    if (!q) return true;
    return c.nombre.toLowerCase().includes(q) || (c.dni ?? '').toLowerCase().includes(q);
  });

  const diasVenc = diasHastaVenc(clienteSel?.fecha_vencimiento ?? null);

  return (
    <div className="flex flex-col gap-6">
      {/* ── Encabezado ── */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Pagos</h1>
          <p className="text-sm text-muted-foreground">Cobros, recordatorios y compromisos</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <BotonDescargarReporte
            etiqueta="Descargar reporte"
            titulo="Historial de pagos, con los filtros puestos"
            onDescargar={(formato) =>
              descargarReportePagos(formato, {
                mes: mesFiltro || undefined,
                estado: estadoFiltro === 'todos' ? undefined : (estadoFiltro as EstadoPago),
                search: search || undefined,
              })
            }
          />
          <Button onClick={() => { setModalSearch(''); setCobrarModalOpen(true); }}>
            <Icon icon="tabler:users" height={16} className="mr-1.5" />
            Clientes por cobrar
            {controlClientes.length > 0 && (
              <Badge className="ml-2 rounded-full bg-white/20 text-white">{controlClientes.length}</Badge>
            )}
          </Button>
        </div>
      </div>

      {/* ── Tres tarjetas ── */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatPago
          icono="tabler:cash"
          etiqueta="Recaudado hoy"
          valor={`S/ ${recaudadoHoy.toFixed(2)}`}
          tono="success"
        />
        <StatPago
          icono="tabler:calendar-check"
          etiqueta="Con compromiso de pago"
          valor={compromisos.length}
          tono="primary"
          chip={compromisos.length > 0 ? 'Prometieron pagar' : undefined}
        />
        <StatPago
          icono="tabler:alert-triangle"
          etiqueta="Clientes con retraso"
          valor={sinPago.length}
          tono="error"
          chip={sinPago.length > 0 ? 'Requieren atención' : undefined}
        />
      </div>

      {/* ── Buscador principal ── */}
      <div>
        {/* value=null: el buscador queda siempre listo para buscar y no
            duplica una "franja" del cliente ya elegido (ese vive en la ficha).
            key resetea el texto al elegir uno. Seleccionar/cambiar/limpiar se
            hace desde aquí y desde la X de la ficha. */}
        <ClienteSearchInput
          key={clienteSel?.id ?? 'vacio'}
          value={null}
          onChange={(c) => seleccionarCliente(c, true)}
          placeholder="Buscar cliente por nombre, DNI o usuario PPPoE"
        />
      </div>

      {/* ── Ficha rápida + Cobro rápido ── */}
      {clienteSel ? (
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
          {/* Ficha rápida del cliente */}
          <CardBox className="!p-0 overflow-hidden">
            <div
              className="flex items-center justify-between gap-3 px-5 py-4 text-white"
              style={{ background: 'linear-gradient(145deg, #1f1f1f, #000000)' }}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-white/10">
                  <Icon icon="tabler:user" height={22} />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-lg font-semibold">{clienteSel.nombre}</p>
                  <p className="truncate text-sm text-white/70">
                    {clienteSel.tipo_documento === 'ruc' ? 'RUC' : 'DNI'}{' '}
                    {clienteSel.tipo_documento === 'ruc' ? clienteSel.ruc : clienteSel.dni} · {clienteSel.zona?.nombre ?? '—'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setClienteSel(null)}
                className="grid size-8 shrink-0 place-items-center rounded-full bg-white/10 text-white/80 transition-ui hover:bg-white/20"
                aria-label="Cerrar ficha"
              >
                <Icon icon="tabler:x" height={18} />
              </button>
            </div>

            <div className="flex flex-col gap-4 p-5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge className={`${ESTADO_CLIENTE_BADGE[clienteSel.estado] ?? 'bg-muted text-muted-foreground'} rounded-md`}>
                  {ESTADO_CLIENTE_LABEL[clienteSel.estado] ?? clienteSel.estado}
                </Badge>
                <Badge className="bg-muted text-foreground rounded-md">{clienteSel.plan?.nombre ?? 'Sin plan'}</Badge>
                {clienteSel.monto_mensual != null && (
                  <Badge className="bg-muted text-foreground rounded-md">S/ {clienteSel.monto_mensual.toFixed(2)} al mes</Badge>
                )}
                <Badge className={`${tonoVenc(diasVenc)} rounded-md`}>
                  <Icon icon="tabler:calendar" height={12} className="mr-1" />
                  {etiquetaVenc(diasVenc)}
                </Badge>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <DatoFicha icono="tabler:phone" etiqueta="Teléfono" valor={clienteSel.telefono ?? '—'} />
                <DatoFicha icono="tabler:stack-2" etiqueta="Plan" valor={clienteSel.plan?.nombre ?? '—'} />
                <DatoFicha icono="tabler:map-pin" etiqueta="Zona" valor={clienteSel.zona?.nombre ?? '—'} />
                <DatoFicha icono="tabler:calendar-event" etiqueta="Fecha de vencimiento" valor={fechaCorta(clienteSel.fecha_vencimiento)} />
                <DatoFicha icono="tabler:router" etiqueta="Usuario PPPoE" valor={clienteSel.usuario_pppoe} mono />
                <DatoFicha icono="tabler:clock" etiqueta="Tiempo" valor={etiquetaVenc(diasVenc)} />
              </div>

              {diasVenc != null && diasVenc <= 2 && (
                <FormCallout tone={diasVenc < 0 ? 'error' : 'warning'}>
                  <span className="font-semibold">Próximo vencimiento. </span>
                  {diasVenc < 0
                    ? `El servicio venció el ${fechaCorta(clienteSel.fecha_vencimiento)}.`
                    : `El servicio vence ${diasVenc === 0 ? 'hoy' : diasVenc === 1 ? 'mañana' : `en ${diasVenc} días`} (${fechaCorta(clienteSel.fecha_vencimiento)}).`}
                </FormCallout>
              )}

              <div className="flex flex-wrap gap-2 border-t border-ld pt-4">
                <Button size="sm" onClick={() => seleccionarCliente(clienteSel, true)}>
                  <Icon icon="tabler:receipt-2" height={15} className="mr-1.5" />
                  Registrar pago
                </Button>
                <Button size="sm" variant="outlinesuccess" disabled={enviandoAviso} onClick={() => handleEnviarAviso(clienteSel)}>
                  <Icon icon="tabler:brand-whatsapp" height={15} className="mr-1.5" />
                  Enviar recordatorio
                </Button>
                <Button size="sm" variant="outline" onClick={() => abrirMensaje(clienteSel)}>
                  <Icon icon="tabler:message-2" height={15} className="mr-1.5" />
                  Mensaje personalizado
                </Button>
                <Button size="sm" variant="outline" onClick={() => abrirCompromiso(clienteSel)}>
                  <Icon icon="tabler:calendar-check" height={15} className="mr-1.5" />
                  Generar compromiso
                </Button>
                {(clienteSel.estado === 'suspendido' || clienteSel.estado === 'pausado') && (
                  <Button size="sm" variant="outlinesuccess" onClick={() => handleReactivar(clienteSel)}>
                    <Icon icon="tabler:player-play" height={15} className="mr-1.5" />
                    Reactivar
                  </Button>
                )}
                {clienteSel.compromiso_pago_hasta && (
                  <Button size="sm" variant="lighterror" onClick={() => setQuitandoCompromiso(clienteSel)}>
                    <Icon icon="tabler:eraser" height={15} className="mr-1.5" />
                    Quitar compromiso
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => navigate(`/clientes/${clienteSel.id}`)}>
                  <Icon icon="tabler:external-link" height={15} className="mr-1.5" />
                  Ver ficha completa
                </Button>
              </div>
            </div>
          </CardBox>

          {/* Cobro rápido */}
          <div ref={cobroRef} className="min-w-0">
          <CardBox>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-base font-semibold">
                <Icon icon="tabler:credit-card" height={18} className="text-primary" />
                Cobro rápido
              </h3>
              <Badge className="bg-muted text-foreground rounded-full">
                <Icon icon="tabler:user" height={12} className="mr-1" />
                {clienteSel.nombre}
              </Badge>
            </div>

            <div className="flex flex-col gap-4">
              <FormField label="Meses a pagar" htmlFor="mesPago" required wide hint="Desde este mes se arma el cobro.">
                <Input
                  id="mesPago"
                  type="month"
                  value={mesPagado}
                  onChange={(e) => setMesPagado(e.target.value)}
                  required
                />
              </FormField>

              <CarritoMeses
                mesInicio={mesPagado}
                meses={mesesNum}
                onChange={cambiarMeses}
                cuota={cuotaCliente}
              />

              <div className="grid gap-4 sm:grid-cols-3">
                <FormField label="Subtotal (S/)" htmlFor="montoPago" required>
                  <Input
                    id="montoPago"
                    type="number"
                    step="0.01"
                    min={0}
                    value={subtotal}
                    onChange={(e) => setSubtotal(e.target.value)}
                    required
                  />
                </FormField>
                <FormField label="Descuento (S/)" htmlFor="descuentoPago" hint="0 si no hay rebaja.">
                  <Input
                    id="descuentoPago"
                    type="number"
                    step="0.01"
                    min={0}
                    value={descuento}
                    onChange={(e) => setDescuento(e.target.value)}
                  />
                </FormField>
                <div className="flex flex-col justify-end">
                  <span className="mb-1 text-[13px] font-medium text-muted-foreground">Total a cobrar</span>
                  <div className="flex h-10 items-center justify-end rounded-xl border border-ld bg-lightwarning px-3">
                    <span className={`text-lg font-bold tabular-nums ${totalACobrar > 0 ? 'text-warning-text' : 'text-error-text'}`}>
                      S/ {totalACobrar.toFixed(2)}
                    </span>
                  </div>
                </div>
              </div>

              {aplicaInstalacion && (
                <FormField
                  label="Costo de instalación (S/)"
                  htmlFor="cargoInstalacion"
                  wide
                  hint="Primera instalación en esta zona. Se cobra una sola vez. 0 lo quita."
                >
                  <FieldIcon icon="tabler:tool">
                    <Input
                      id="cargoInstalacion"
                      type="number"
                      step="0.01"
                      min={0}
                      value={cargoInstalacion}
                      onChange={(e) => setCargoInstalacion(e.target.value)}
                    />
                  </FieldIcon>
                </FormField>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Método de pago">
                  <FieldIcon icon="tabler:credit-card">
                    <Select value={metodoPago} onValueChange={setMetodoPago}>
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {METODOS_PAGO.map((m) => (
                          <SelectItem key={m.value} value={m.value}>
                            {m.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FieldIcon>
                </FormField>
                <FormField
                  label="N° de operación"
                  htmlFor="numeroOperacionPago"
                  hint={
                    metodoPago !== 'efectivo' && !numeroOperacion
                      ? 'Recomendado para Yape/Plin/transferencia/depósito.'
                      : undefined
                  }
                >
                  <FieldIcon icon="tabler:hash">
                    <Input
                      id="numeroOperacionPago"
                      value={numeroOperacion}
                      onChange={(e) => setNumeroOperacion(e.target.value.toUpperCase())}
                      placeholder="Ej: 12345"
                    />
                  </FieldIcon>
                </FormField>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Fecha de pago" htmlFor="fechaPago" required>
                  <Input
                    id="fechaPago"
                    type="date"
                    value={fechaPago}
                    onChange={(e) => setFechaPago(e.target.value)}
                    required
                  />
                </FormField>
                <FormField label="Voucher del cliente" htmlFor="comprobantePago" hint="Foto de Yape/Plin/depósito.">
                  <Input
                    id="comprobantePago"
                    type="file"
                    accept="image/*,.pdf"
                    onChange={(e) => setComprobanteFile(e.target.files?.[0] ?? null)}
                  />
                </FormField>
              </div>

              {error && <FormCallout tone="error">{error}</FormCallout>}

              <div className="flex items-center justify-end gap-2 border-t border-ld pt-4">
                <Button variant="ghost" onClick={limpiarCobro} disabled={guardando}>
                  <Icon icon="tabler:x" height={16} className="mr-1.5" />
                  Limpiar
                </Button>
                <Button onClick={handleSubmit} disabled={guardando}>
                  <Icon icon="tabler:receipt-2" height={16} className="mr-1.5" />
                  {guardando ? 'Guardando…' : 'Guardar pago'}
                </Button>
              </div>
            </div>
          </CardBox>
          </div>
        </div>
      ) : (
        <CardBox className="flex flex-col items-center justify-center gap-2 py-10 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-lightprimary text-primary-text">
            <Icon icon="tabler:search" height={24} />
          </span>
          <p className="text-sm font-medium">Busca y selecciona un cliente para cobrar</p>
          <p className="text-xs text-muted-foreground">
            Por nombre, DNI o usuario PPPoE. Verás su ficha y el panel de cobro rápido aquí.
          </p>
        </CardBox>
      )}

      {/* ── Últimos cobros + recordatorio WhatsApp ──
          La lista de "requieren atención" vive en la ventana "Clientes por
          cobrar"; el historial completo, en "Ver todos". */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <CardBox>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-base font-semibold">
                <Icon icon="tabler:receipt" height={18} className="text-primary" />
                Últimos cobros
              </h3>
              <button
                type="button"
                className="text-xs font-medium text-primary hover:underline"
                onClick={() => setHistorialModalOpen(true)}
              >
                Ver todos →
              </button>
            </div>
            {pagos.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">Aún no hay cobros.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-border">
                {pagos.slice(0, 5).map((p) => (
                  <li key={p.id} className="flex items-center gap-3 py-2.5">
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                      <Icon icon="tabler:file-invoice" height={18} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{p.cliente?.nombre ?? `#${p.cliente_id}`}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {p.fecha_pago} · <span className="capitalize">{p.metodo_pago}</span>
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-semibold text-success-text">S/ {p.monto.toFixed(2)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardBox>

          <CardBox>
            <h3 className="mb-3 flex items-center gap-2 text-base font-semibold">
              <Icon icon="tabler:brand-whatsapp" height={18} className="text-success-text" />
              Mensaje de recordatorio (WhatsApp)
            </h3>
            {clienteSel ? (
              <>
                <div className="rounded-xl rounded-tl-sm bg-lightsuccess p-3.5 text-sm text-success-text">
                  <p className="whitespace-pre-wrap">{textoRecordatorio(clienteSel)}</p>
                  <p className="mt-2 text-right text-[11px] text-success-text/70">Vista previa · datos reales</p>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                  <Button size="sm" variant="outline" onClick={() => abrirMensaje(clienteSel)}>
                    <Icon icon="tabler:pencil" height={14} className="mr-1.5" />
                    Personalizar mensaje
                  </Button>
                  <Button size="sm" variant="success" disabled={enviandoAviso} onClick={() => handleEnviarAviso(clienteSel)}>
                    <Icon icon="tabler:brand-whatsapp" height={14} className="mr-1.5" />
                    Enviar por WhatsApp
                  </Button>
                </div>
              </>
            ) : (
              <p className="py-4 text-center text-sm text-muted-foreground">
                Selecciona un cliente para ver y enviar su recordatorio.
              </p>
            )}
          </CardBox>
      </div>

      {/* ── Historial completo: ventana flotante "Ver todos" ── */}
      <FormDialog
        open={historialModalOpen}
        onOpenChange={setHistorialModalOpen}
        title="Historial de pagos"
        subtitle="Todos los cobros, con filtros, comprobantes y recibos"
        icon="tabler:receipt-2"
        tone="brand"
        size="xl"
      >
        <div className="mb-4 flex flex-wrap items-center justify-end gap-3">
          <div className="flex flex-wrap gap-3">
            <Select value={mesSel} onValueChange={setMesSel}>
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos los meses</SelectItem>
                {MESES.map((m) => (
                  <SelectItem key={m.value} value={m.value}>
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {mesSel !== 'todos' && (
              <Select value={anioSel} onValueChange={setAnioSel}>
                <SelectTrigger className="w-28">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[anioActual - 2, anioActual - 1, anioActual, anioActual + 1].map((a) => (
                    <SelectItem key={a} value={String(a)}>
                      {a}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Select value={estadoFiltro} onValueChange={setEstadoFiltro}>
              <SelectTrigger className="w-44">
                <SelectValue placeholder="Todos los estados" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos los estados</SelectItem>
                {Object.entries(ESTADO_LABEL).map(([v, label]) => (
                  <SelectItem key={v} value={v}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="relative">
              <Icon
                icon="tabler:search"
                height={16}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                className="w-56 pl-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') { setPage(1); reload(); }
                }}
                placeholder="Buscar cliente o DNI y pulsa Enter"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Cliente</TableHead>
                <TableHead>Mes</TableHead>
                <TableHead>Monto</TableHead>
                <TableHead>Método</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead>Fecha</TableHead>
                <TableHead>Voucher del cliente</TableHead>
                <TableHead className="text-end">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {!loading && pagos.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">
                    No hay pagos registrados.
                  </TableCell>
                </TableRow>
              )}
              {pagos.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>
                    <button
                      type="button"
                      className="text-sm text-primary hover:underline"
                      onClick={() => navigate(`/clientes/${p.cliente_id}`)}
                    >
                      {p.cliente?.nombre ?? `#${p.cliente_id}`}
                    </button>
                  </TableCell>
                  <TableCell className="text-sm">{p.mes_pagado}</TableCell>
                  <TableCell className="text-sm">S/ {p.monto.toFixed(2)}</TableCell>
                  <TableCell className="text-sm capitalize">{p.metodo_pago}</TableCell>
                  <TableCell>
                    <Badge className={`${ESTADO_BADGE[p.estado]} rounded-md`}>{ESTADO_LABEL[p.estado]}</Badge>
                  </TableCell>
                  <TableCell className="text-sm">{p.fecha_pago}</TableCell>
                  <TableCell>
                    {p.ruta_comprobante ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={cargandoComprobanteId === p.id}
                        onClick={() => handleVerComprobante(p)}
                      >
                        <Icon icon="tabler:receipt" height={16} className="mr-1" />
                        Ver
                      </Button>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="text-end">
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Imprimir recibo"
                        onClick={() => setReciboAbierto(p.id)}
                      >
                        <Icon icon="tabler:printer" height={18} />
                      </Button>
                      {puedeBorrarPago && (
                        <Button variant="ghost" size="icon" title="Eliminar pago" onClick={() => setBorrando(p)}>
                          <Icon icon="tabler:trash" height={18} className="text-error" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        {pages > 1 && (
          <div className="mt-4 flex items-center justify-between">
            <p className="text-xs text-muted-foreground">
              {total} pagos — página {page} de {pages}
            </p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Anterior
              </Button>
              <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
                Siguiente
              </Button>
            </div>
          </div>
        )}
      </FormDialog>

      {/* ── Ventana "Clientes por cobrar" ── */}
      <FormDialog
        open={cobrarModalOpen}
        onOpenChange={setCobrarModalOpen}
        title="Clientes que requieren atención"
        subtitle="Elige a quién cobrar — toca un cliente para cargarlo"
        icon="tabler:users"
        tone="warning"
        size="lg"
      >
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Icon
                icon="tabler:search"
                height={16}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                className="pl-9"
                value={modalSearch}
                onChange={(e) => setModalSearch(e.target.value)}
                placeholder="Buscar por nombre o DNI…"
                autoFocus
              />
            </div>
            <Select value={controlFiltro} onValueChange={(v) => setControlFiltro(v as typeof controlFiltro)}>
              <SelectTrigger className="w-56 shrink-0">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(CATEGORIA_FILTRO_LABEL) as Array<'todos' | CategoriaControl>).map((k) => (
                  <SelectItem key={k} value={k}>
                    {CATEGORIA_FILTRO_LABEL[k]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="max-h-[55vh] overflow-y-auto rounded-xl border border-ld">
            {clientesPorCobrar.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                {controlClientes.length === 0
                  ? 'Nadie requiere atención hoy. 🎉'
                  : 'Ningún cliente coincide con la búsqueda.'}
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {clientesPorCobrar.map((c) => (
                  <li key={`${c.categoria}-${c.id}`}>
                    <button
                      type="button"
                      onClick={() => {
                        seleccionarCliente(c, true);
                        setCobrarModalOpen(false);
                      }}
                      className="transition-ui flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-lightprimary"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{c.nombre}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          DNI {c.dni ?? '—'} · {c.zona?.nombre ?? '—'} · {c.plan?.nombre ?? '—'}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <Badge className={`${SITUACION_LABEL[c.categoria].clase} rounded-md`}>
                          {c.categoria === 'atrasado'
                            ? labelAtraso(c.dias_atraso ?? 0)
                            : c.categoria === 'cortado'
                              ? `Cortado ${tiempoDesde(c.cortado_en ?? null)}`
                              : c.categoria === 'pausado'
                                ? `Pausado hasta ${c.pausa_hasta ?? '—'}`
                                : SITUACION_LABEL[c.categoria].texto}
                        </Badge>
                        {c.fecha_vencimiento && (
                          <span className="text-[11px] text-muted-foreground">
                            Vence {fechaCorta(c.fecha_vencimiento)}
                          </span>
                        )}
                      </div>
                      <Icon icon="tabler:chevron-right" height={18} className="shrink-0 text-muted-foreground" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {clientesPorCobrar.length} de {controlClientes.length} cliente(s). Toca uno para cargarlo
            en la ficha y el cobro rápido.
          </p>
        </div>
      </FormDialog>

      {/* ── Diálogos ── */}
      <FormDialog
        open={!!comprobanteAbierto}
        onOpenChange={(o) => {
          if (!o) {
            if (comprobanteAbierto) URL.revokeObjectURL(comprobanteAbierto.url);
            setComprobanteAbierto(null);
          }
        }}
        title={`Voucher — ${comprobanteAbierto?.pago.cliente?.nombre ?? ''}`}
        subtitle="Comprobante cargado por el cliente"
        icon="tabler:receipt"
        tone="success"
        size="sm"
      >
        {comprobanteAbierto && (
          <img
            src={comprobanteAbierto.url}
            alt="Comprobante de pago"
            className="mx-auto max-h-[60vh] w-auto rounded-xl object-contain"
          />
        )}
      </FormDialog>

      <ReciboDialog pagoId={reciboAbierto} onOpenChange={(o) => !o && setReciboAbierto(null)} />

      <FormDialog
        open={!!compromisoCliente}
        onOpenChange={(o) => !o && setCompromisoCliente(null)}
        title={`Compromiso de pago — ${compromisoCliente?.nombre ?? ''}`}
        subtitle="Plazo acordado con el cliente"
        icon="tabler:calendar-check"
        tone="warning"
        size="md"
        footer={
          <FormActions
            onCancel={() => setCompromisoCliente(null)}
            submitLabel="Registrar compromiso"
            submitIcon="tabler:calendar-check"
            onSubmit={handleDarCompromiso}
            submitting={guardandoCompromiso}
            disabled={!compromisoFecha}
          />
        }
      >
        <div className="flex flex-col gap-4">
          <FormCallout>
            El cliente pidió plazo. Hasta la fecha que elijas no se cortará automáticamente
            {compromisoCliente?.estado === 'suspendido'
              ? ' y su servicio se reactivará de una vez.'
              : '.'}
          </FormCallout>

          <FormField label="Fecha límite" icon="tabler:calendar" htmlFor="fechaCompromiso" required>
            <Input
              id="fechaCompromiso"
              type="date"
              value={compromisoFecha}
              min={new Date(Date.now() + 86400000).toISOString().split('T')[0]}
              onChange={(e) => setCompromisoFecha(e.target.value)}
            />
          </FormField>

          {compromisoError && <FormCallout tone="error">{compromisoError}</FormCallout>}
        </div>
      </FormDialog>

      <FormDialog
        open={!!mensajeCliente}
        onOpenChange={(o) => !o && setMensajeCliente(null)}
        title={`Mensaje a ${mensajeCliente?.nombre ?? ''}`}
        subtitle="Texto libre por WhatsApp, a este cliente"
        icon="tabler:message-2"
        tone="success"
        size="md"
        footer={
          <FormActions
            onCancel={() => setMensajeCliente(null)}
            submitLabel="Enviar por WhatsApp"
            submitIcon="tabler:brand-whatsapp"
            onSubmit={handleEnviarMensaje}
            submitting={enviandoMensaje}
            disabled={!mensajeTexto.trim()}
          />
        }
      >
        <div className="flex flex-col gap-3">
          <FormCallout>
            Se enviará al número de este cliente
            {mensajeCliente?.telefono ? ` (${mensajeCliente.telefono})` : ''}. Escribe el mensaje tal cual
            quieres que lo reciba.
          </FormCallout>
          <FormField label="Mensaje" htmlFor="mensajeTexto" required wide>
            <Textarea
              id="mensajeTexto"
              value={mensajeTexto}
              onChange={(e) => setMensajeTexto(e.target.value.slice(0, 1000))}
              rows={5}
              placeholder="Hola, le escribimos de WISP para…"
            />
          </FormField>
          <p className="text-right text-xs text-muted-foreground">{mensajeTexto.length}/1000</p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => mensajeCliente && setMensajeTexto(textoRecordatorio(mensajeCliente))}
            >
              <Icon icon="tabler:template" height={14} className="mr-1.5" />
              Usar recordatorio de pago
            </Button>
          </div>
        </div>
      </FormDialog>

      <ConfirmDialog
        open={!!quitandoCompromiso}
        onOpenChange={(v) => !v && setQuitandoCompromiso(null)}
        title="Quitar el compromiso de pago"
        description={
          quitandoCompromiso
            ? `Se le quita el plazo a ${quitandoCompromiso.nombre} y vuelve al control normal de morosos. `
              + 'El servicio NO se corta ahora: eso lo decide el corte automático cuando le toque, con la deuda real a la vista.'
            : undefined
        }
        onConfirm={handleQuitarCompromiso}
      />

      <ConfirmDialog
        open={!!borrando}
        onOpenChange={(v) => !v && setBorrando(null)}
        title="Eliminar pago"
        description={borrando ? `¿Eliminar el pago de ${borrando.cliente?.nombre ?? 'este cliente'} por S/ ${borrando.monto.toFixed(2)}?` : undefined}
        onConfirm={handleEliminar}
      />
    </div>
  );
};

/** Tarjeta de estadística del encabezado de Pagos. */
function StatPago({
  icono,
  etiqueta,
  valor,
  tono,
  chip,
}: {
  icono: string;
  etiqueta: string;
  valor: string | number;
  tono: 'success' | 'primary' | 'error';
  chip?: string;
}) {
  const colores: Record<string, string> = {
    success: 'bg-lightsuccess text-success-text',
    primary: 'bg-lightprimary text-primary-text',
    error: 'bg-lighterror text-error-text',
  };
  const chipColor: Record<string, string> = {
    success: 'bg-lightsuccess text-success-text',
    primary: 'bg-lightwarning text-warning-text',
    error: 'bg-lighterror text-error-text',
  };
  return (
    <CardBox className="!p-4">
      <div className="flex items-center gap-3">
        <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${colores[tono]}`}>
          <Icon icon={icono} height={20} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-xs text-muted-foreground">{etiqueta}</p>
            {chip && <Badge className={`${chipColor[tono]} shrink-0 rounded-full text-[10px]`}>{chip}</Badge>}
          </div>
          <p className="text-xl font-bold leading-tight tabular-nums">{valor}</p>
        </div>
      </div>
    </CardBox>
  );
}

/** Dato de la ficha rápida: icono + etiqueta + valor. */
function DatoFicha({ icono, etiqueta, valor, mono }: { icono: string; etiqueta: string; valor: string; mono?: boolean }) {
  return (
    <div className="flex items-start gap-2.5">
      <Icon icon={icono} height={18} className="mt-0.5 shrink-0 text-muted-foreground" />
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{etiqueta}</p>
        <p className={`truncate text-sm font-medium ${mono ? 'font-mono' : ''}`}>{valor}</p>
      </div>
    </div>
  );
}

export default Pagos;
