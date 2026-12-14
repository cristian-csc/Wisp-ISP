import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Icon } from '@iconify/react';
import { toast } from 'sonner';
import CardBox from 'src/components/shared/CardBox';
import SectionCard from 'src/components/shared/SectionCard';
import StatCard from 'src/components/shared/StatCard';
import EmptyState from 'src/components/shared/EmptyState';
import ConfirmDialog from 'src/components/shared/ConfirmDialog';
import { Badge } from 'src/components/ui/badge';
import { Button } from 'src/components/ui/button';
import { Input } from 'src/components/ui/input';
import { Switch } from 'src/components/ui/switch';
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
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from 'src/components/ui/dropdown-menu';
import {
  FieldIcon,
  FormActions,
  FormCallout,
  FormDialog,
  FormField,
  FormGrid,
  FormSection,
} from 'src/components/shared/form';
import AprobarClienteDialog from 'src/components/apps/clientes/AprobarClienteDialog';
import CompletarDatosDialog from 'src/components/apps/clientes/CompletarDatosDialog';
import { Textarea } from 'src/components/ui/textarea';
import { api, getMe, type Usuario } from 'src/lib/api';
import {
  getCliente,
  rechazarCliente,
  cortarCliente,
  reactivarCliente,
  pausarCliente,
  updateCliente,
  deleteCliente,
  getCalendarioPagos,
  lineasDelTitular,
  type ClienteOut,
  type LineaDelTitular,
  type MesPago,
} from 'src/lib/clientes';
import { etiquetaLinea } from 'src/lib/lineas';
import StatusBadge from 'src/components/shared/StatusBadge';
import {
  listPagos,
  createPago,
  deletePago,
  getComprobanteBlobUrl,
  descargarReportePagos,
  type Pago,
} from 'src/lib/pagos';
import BotonDescargarReporte from 'src/components/shared/BotonDescargarReporte';
import { listOnus, type Onu } from 'src/lib/onus';
import { listEvidenciasCliente, getEvidenciaBlobUrl, eliminarEvidencia, type Evidencia } from 'src/lib/evidencias';
import { listZonas, type Zona } from 'src/lib/zonas';
import { listPlanes, type Plan as PlanOpcion } from 'src/lib/planes';
import ReciboDialog from 'src/components/apps/pagos/ReciboDialog';
import CarritoMeses from 'src/components/apps/pagos/CarritoMeses';
import { puedeVerUrl, puedeAccion, ROL_LABEL } from 'src/lib/permisos';
import { useRefrescoAlVolver } from 'src/lib/useRefrescoAlVolver';

const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

const MES_ESTADO_LABEL: Record<string, string> = {
  pagado: 'Pagado',
  vencido: 'Vencido',
  pendiente: 'Pendiente',
  no_aplica: 'No aplica',
  futuro: 'Próximo',
  corte_temporal: 'Corte temporal',
};

const MES_ESTADO_CLASS: Record<string, string> = {
  pagado: 'bg-lightsuccess text-success-text border-success/20',
  vencido: 'bg-lighterror text-error-text border-error/20',
  pendiente: 'bg-lightwarning text-warning-text border-warning/20',
  no_aplica: 'bg-muted text-muted-foreground border-transparent opacity-50',
  futuro: 'bg-muted text-muted-foreground border-transparent',
  corte_temporal: 'bg-lighterror text-error-text border-error/20',
};

const PAGO_ESTADO_LABEL: Record<string, string> = {
  pagado: 'Pagado',
  pendiente: 'Pendiente',
  vencido: 'Vencido',
  corte_temporal: 'Corte temporal',
};

const PAGO_ESTADO_BADGE: Record<string, string> = {
  pagado: 'bg-lightsuccess text-success-text',
  pendiente: 'bg-lightwarning text-warning-text',
  vencido: 'bg-lighterror text-error-text',
  corte_temporal: 'bg-lighterror text-error-text',
};

const METODOS_PAGO = [
  { value: 'efectivo', label: 'Efectivo' },
  { value: 'yape', label: 'Yape' },
  { value: 'plin', label: 'Plin' },
  { value: 'transferencia', label: 'Transferencia' },
  { value: 'deposito', label: 'Depósito' },
  { value: 'otro', label: 'Otro' },
];

const ESTADO_LABEL: Record<string, string> = {
  pendiente_aprobacion: 'Pendiente de aprobación',
  rechazado: 'Rechazado',
  aprobado: 'Aprobado — pendiente de instalación',
  no_instalado: 'No instalado',
  activo: 'Activo',
  anulado: 'Anulado',
  suspendido: 'Suspendido',
  pausado: 'En pausa',
};

const ESTADO_BADGE: Record<string, string> = {
  pendiente_aprobacion: 'bg-lightwarning text-warning-text',
  rechazado: 'bg-muted text-muted-foreground',
  aprobado: 'bg-lightinfo text-info-text',
  no_instalado: 'bg-muted text-muted-foreground',
  activo: 'bg-lightsuccess text-success-text',
  anulado: 'bg-muted text-muted-foreground',
  suspendido: 'bg-lighterror text-error-text',
  pausado: 'bg-lightinfo text-info-text',
};

type HistorialItem = { id: number; tipo: string; descripcion: string; creado_en: string };
type FotoConUrl = Evidencia & { blobUrl: string };

function soles(n: number): string {
  return `S/ ${n.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Fecha "2027-01-02" (solo día, sin hora) → "02 de enero de 2027". Se ancla a
 *  mediodía local para que la zona horaria no la corra un día hacia atrás. */
function fechaLarga(iso: string | null): string {
  if (!iso) return 'No disponible';
  return new Date(`${iso}T12:00:00`).toLocaleDateString('es-PE', {
    day: '2-digit', month: 'long', year: 'numeric',
  });
}

/** Color del punto en la línea de tiempo, segun el tipo de evento real. */
function colorEvento(tipo: string): string {
  if (tipo === 'activacion' || tipo === 'reactivacion') return 'var(--success)';
  if (tipo === 'corte' || tipo === 'suspension') return 'var(--error)';
  if (tipo === 'pago') return 'var(--primary)';
  return 'var(--muted-foreground)';
}

const Field = ({ label, value }: { label: string; value: React.ReactNode }) => (
  <div>
    <p className="text-xs text-muted-foreground uppercase">{label}</p>
    <p className="text-sm">{value ?? '—'}</p>
  </div>
);

/** Fila compacta «etiqueta …… valor» para la tarjeta de Información del
 *  cliente del Resumen: etiqueta a la izquierda, valor alineado a la derecha,
 *  con un separador tenue. Es la distribución del prototipo. */
const DatoFila = ({ label, value }: { label: string; value: React.ReactNode }) => (
  <div className="flex items-start justify-between gap-4 border-b border-ld/60 py-2 last:border-0">
    <span className="shrink-0 text-xs font-medium uppercase tracking-wide text-muted-foreground">
      {label}
    </span>
    <span className="min-w-0 break-words text-right text-sm font-medium">{value ?? '—'}</span>
  </div>
);

const ClienteDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [cliente, setCliente] = useState<ClienteOut | null>(null);
  const [pestana, setPestana] = useState<'resumen' | 'pagos' | 'equipos' | 'evidencias' | 'historial'>('resumen');
  const [historial, setHistorial] = useState<HistorialItem[]>([]);
  const [currentUser, setCurrentUser] = useState<Usuario | null>(null);
  const [aprobarOpen, setAprobarOpen] = useState(false);
  const [completarOpen, setCompletarOpen] = useState(false);
  const [rechazarOpen, setRechazarOpen] = useState(false);
  const [pausarOpen, setPausarOpen] = useState(false);
  const [cortarOpen, setCortarOpen] = useState(false);
  const [mesesPausa, setMesesPausa] = useState('1');
  const [motivo, setMotivo] = useState('');
  const [fotos, setFotos] = useState<FotoConUrl[]>([]);
  const [fotoAbierta, setFotoAbierta] = useState<FotoConUrl | null>(null);
  const [calendario, setCalendario] = useState<MesPago[]>([]);
  const [anioCalendario, setAnioCalendario] = useState(new Date().getFullYear());
  const [pagos, setPagos] = useState<Pago[]>([]);
  const [pagoDialogOpen, setPagoDialogOpen] = useState(false);
  const [pagoSubtotal, setPagoSubtotal] = useState('');
  // Rebaja que decide quien cobra; el total sale de restarla al subtotal
  const [pagoDescuento, setPagoDescuento] = useState('0');
  const [pagoMes, setPagoMes] = useState('');
  const [pagoFecha, setPagoFecha] = useState('');
  const [pagoMetodo, setPagoMetodo] = useState('efectivo');
  const [pagoNumeroOperacion, setPagoNumeroOperacion] = useState('');
  // Meses que cubre el cobro: con más de uno, el monto es el total cobrado
  const [pagoMeses, setPagoMeses] = useState('1');
  // Corte temporal: el mes se registra con S/ 0 para dejar constancia de que
  // el servicio estuvo cortado. No es un cobro, así que no reactiva al
  // cliente ni mueve su fecha de vencimiento.
  const [pagoCorteTemporal, setPagoCorteTemporal] = useState(false);
  const [pagoError, setPagoError] = useState<string | null>(null);
  const [guardandoPago, setGuardandoPago] = useState(false);
  const [onuAsignada, setOnuAsignada] = useState<Onu | null>(null);
  const [comprobanteAbierto, setComprobanteAbierto] = useState<{ pago: Pago; url: string } | null>(null);
  const [cargandoComprobanteId, setCargandoComprobanteId] = useState<number | null>(null);
  const [reciboAbierto, setReciboAbierto] = useState<number | null>(null);
  // Borrar un pago mal registrado desde la ficha. Solo administración (el
  // backend se lo niega a los demás); corrige un recibo equivocado.
  const [borrandoPago, setBorrandoPago] = useState<Pago | null>(null);
  const [editarOpen, setEditarOpen] = useState(false);
  const [zonas, setZonas] = useState<Zona[]>([]);
  const [planes, setPlanes] = useState<PlanOpcion[]>([]);
  const [editNombre, setEditNombre] = useState('');
  const [editTelefono, setEditTelefono] = useState('');
  const [editWhatsapp, setEditWhatsapp] = useState('');
  const [editDireccion, setEditDireccion] = useState('');
  const [editZonaId, setEditZonaId] = useState('');
  const [editPlanId, setEditPlanId] = useState('');
  const [editCantidadTv, setEditCantidadTv] = useState('0');
  // Cuota negociada: vacío = usa el precio del plan. Solo admin la toca.
  const [editPrecioPersonalizado, setEditPrecioPersonalizado] = useState('');
  const [editTipoConexion, setEditTipoConexion] = useState<'fibra_optica' | 'inalambrico'>('fibra_optica');
  const [editNotas, setEditNotas] = useState('');
  // Coordenadas de la casa. Se pegan de Google Maps ("-15.5000, -70.1330");
  // vacío = no se tocan.
  const [editCoords, setEditCoords] = useState('');
  const [editMigrado, setEditMigrado] = useState(false);
  const [borrarOpen, setBorrarOpen] = useState(false);
  const [borrando, setBorrando] = useState(false);
  const [borrandoFoto, setBorrandoFoto] = useState(false);
  /** Las fechas mueven el dinero: cuando se cobra y cuando se corta. Solo un
   *  administrador las ve y las toca, y el servidor lo vuelve a comprobar. */
  const [editFechaInstalacion, setEditFechaInstalacion] = useState('');
  const [editFechaActivacion, setEditFechaActivacion] = useState('');
  const [editFechaVencimiento, setEditFechaVencimiento] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [guardandoEdicion, setGuardandoEdicion] = useState(false);
  // Las otras líneas del mismo DNI. Vacío en casi todos los clientes.
  const [otrasLineas, setOtrasLineas] = useState<LineaDelTitular[]>([]);

  // Lo que el tecnico haga con este cliente desde el movil -instalar,
  // completar datos, subir evidencias- aparece al volver a esta ficha.
  useRefrescoAlVolver(reload);

  async function reload() {
    if (!id) return;
    const c = await getCliente(Number(id));
    setCliente(c);

    // Quien atiende en caja cobra la línea que tiene delante. Si el titular
    // tiene otra y venció anteayer, nadie se entera — salvo que la ficha lo
    // diga. Si esta consulta falla no se rompe nada: no se muestran.
    lineasDelTitular(Number(id))
      .then(setOtrasLineas)
      .catch(() => setOtrasLineas([]));
    const { data } = await api.get(`/clientes/${id}/historial`);
    setHistorial(data);

    const evidencias = await listEvidenciasCliente(Number(id));
    const conUrl = await Promise.all(
      evidencias.map(async (ev) => ({ ...ev, blobUrl: await getEvidenciaBlobUrl(ev.id) })),
    );
    setFotos((prev) => {
      prev.forEach((f) => URL.revokeObjectURL(f.blobUrl));
      return conUrl;
    });

    if (c.fecha_instalacion) {
      const pagosPage = await listPagos({ cliente_id: Number(id) });
      setPagos(pagosPage.items);

      const onus = await listOnus({ cliente_id: Number(id) });
      setOnuAsignada(onus[0] ?? null);
    }
  }

  async function handleVerComprobante(p: Pago) {
    setCargandoComprobanteId(p.id);
    try {
      const url = await getComprobanteBlobUrl(p.id);
      setComprobanteAbierto({ pago: p, url });
    } finally {
      setCargandoComprobanteId(null);
    }
  }

  async function reloadCalendario(anio: number) {
    if (!id) return;
    const data = await getCalendarioPagos(Number(id), anio);
    setCalendario(data);
  }

  useEffect(() => {
    reload();
    getMe().then(setCurrentUser).catch(() => {});
    listZonas().then(setZonas).catch(() => {});
    listPlanes().then((all) => setPlanes(all.filter((p) => p.tipo_conexion !== 'satelital'))).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (cliente?.fecha_instalacion) {
      reloadCalendario(anioCalendario);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, cliente?.fecha_instalacion, anioCalendario]);

  useEffect(() => {
    // Liberar los blob URLs cuando se sale de la pantalla, para no filtrar memoria.
    return () => {
      fotos.forEach((f) => URL.revokeObjectURL(f.blobUrl));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!cliente) return <CardBox>Cargando…</CardBox>;

  const puedeAprobar = puedeVerUrl('/clientes/pendientes', currentUser?.rol);
  /** Borrar un pago es solo de administración (igual que en el módulo Pagos):
   *  atención al cliente cobra, pero no corrige el histórico. */
  const puedeBorrarPago = puedeAccion('pagos.borrar', currentUser?.rol);

  async function handleBorrarPago() {
    if (!borrandoPago) return;
    const p = borrandoPago;
    setBorrandoPago(null);
    try {
      await deletePago(p.id);
      await reload();
      await reloadCalendario(anioCalendario);
      toast.success('Pago eliminado', {
        description: 'El vencimiento se recalculó automáticamente según los pagos que quedan.',
      });
    } catch (err: any) {
      toast.error(err?.response?.data?.detail ?? 'No se pudo eliminar el pago');
    }
  }

  // La IP fija se elige al aprobar, en su propia ventana: es lo que hace
  // que el corte por morosidad acierte.
  function handleAprobar() {
    setAprobarOpen(true);
  }

  async function handleRechazar() {
    await rechazarCliente(cliente!.id, motivo);
    setRechazarOpen(false);
    setMotivo('');
    reload();
  }

  async function handleReactivar() {
    try {
      await reactivarCliente(cliente!.id);
      reload();
      toast.success(`${cliente!.nombre} reactivado`);
    } catch (err: any) {
      toast.error(err?.response?.data?.detail ?? 'No se pudo reactivar el servicio. Inténtalo otra vez.');
    }
  }

  async function handleCortar() {
    try {
      await cortarCliente(cliente!.id);
      reload();
      toast.success(`Servicio de ${cliente!.nombre} cortado`, {
        action: { label: 'Reactivar', onClick: handleReactivar },
      });
    } catch (err: any) {
      toast.error(err?.response?.data?.detail ?? 'No se pudo cortar el servicio. Inténtalo otra vez.');
    }
  }

  async function handlePausar() {
    await pausarCliente(cliente!.id, Number(mesesPausa) || 1);
    setPausarOpen(false);
    reload();
  }

  /** Solo para quien nunca llego a tener servicio. El servidor lo vuelve a
   *  comprobar: una condicion que solo vive en la pantalla no es una
   *  condicion. */
  const sePuedeBorrar = puedeAprobar && !cliente?.fecha_instalacion;

  async function handleBorrar() {
    if (!cliente) return;
    setBorrando(true);
    try {
      // Un migrado ya existía en el router antes que en el panel: su secreto es
      // el real que le da internet. Al quitarlo del panel NO se toca el router,
      // para no cortarle el servicio. A un cliente nuevo mal cargado sí se le
      // limpia el secreto (si llegó a crearse al aprobarlo).
      const esMigrado = cliente.migrado === true;
      const res = await deleteCliente(cliente.id, esMigrado);
      toast.success(esMigrado ? 'Cliente quitado del panel' : 'Cliente eliminado', {
        description: res.mikrotik_conservado
          ? 'Su conexión en el router quedó intacta — no se le cortó el servicio.'
          : res.mikrotik_ok
            ? 'También se quitó su usuario PPPoE del MikroTik.'
            : 'No se pudo quitar su usuario del MikroTik — revísalo a mano.',
      });
      navigate('/clientes');
    } catch (err: any) {
      toast.error('No se pudo eliminar', {
        description: err?.response?.data?.detail ?? 'Inténtalo de nuevo.',
      });
      setBorrarOpen(false);
    } finally {
      setBorrando(false);
    }
  }

  /** Quitar una foto de la ficha.
   *
   *  Hace falta por lo de siempre: el tecnico saca una de relleno para poder
   *  cerrar la instalacion, o se le cuela una movida. Sin esto, esa foto se
   *  quedaba ahi para siempre y la ficha mentia sobre lo que hay documentado.
   *
   *  Borra tambien el archivo del disco, asi que no hay papelera. */
  async function handleBorrarFoto() {
    if (!fotoAbierta) return;
    setBorrandoFoto(true);
    try {
      await eliminarEvidencia(fotoAbierta.id);
      URL.revokeObjectURL(fotoAbierta.blobUrl);
      setFotos((prev) => prev.filter((f) => f.id !== fotoAbierta.id));
      setFotoAbierta(null);
      toast.success('Foto eliminada');
      reload();
    } catch (err: any) {
      toast.error('No se pudo eliminar la foto', {
        description: err?.response?.data?.detail ?? 'Inténtalo de nuevo.',
      });
    } finally {
      setBorrandoFoto(false);
    }
  }

  function abrirEditar() {
    if (!cliente) return;
    setEditNombre(cliente.nombre);
    setEditTelefono(cliente.telefono ?? '');
    setEditWhatsapp(cliente.telefono_whatsapp ?? '');
    setEditDireccion(cliente.direccion ?? '');
    setEditZonaId(String(cliente.zona_id));
    setEditPlanId(String(cliente.plan_id));
    setEditCantidadTv(String(cliente.cantidad_tv ?? 0));
    setEditPrecioPersonalizado(
      cliente.precio_personalizado != null ? String(cliente.precio_personalizado) : '',
    );
    setEditTipoConexion((cliente.tipo_conexion as 'fibra_optica' | 'inalambrico' | null) ?? 'fibra_optica');
    setEditNotas(cliente.notas ?? '');
    setEditCoords(
      cliente.lat != null && cliente.lng != null ? `${cliente.lat}, ${cliente.lng}` : '',
    );
    setEditMigrado(cliente.migrado === true);
    setEditFechaInstalacion(cliente.fecha_instalacion ?? '');
    setEditFechaActivacion(cliente.fecha_ultima_activacion ?? '');
    setEditFechaVencimiento(cliente.fecha_vencimiento ?? '');
    setEditError(null);
    setEditarOpen(true);
  }

  async function handleGuardarEdicion() {
    if (!cliente) return;
    if (!editNombre.trim()) {
      setEditError('El nombre es obligatorio.');
      return;
    }
    // Cuota negociada (solo admin): vacío = usar el precio del plan.
    let precioNuevo: number | null = null;
    if (puedeAprobar && editPrecioPersonalizado.trim() !== '') {
      precioNuevo = Number(editPrecioPersonalizado.replace(',', '.'));
      if (!isFinite(precioNuevo) || precioNuevo <= 0) {
        setEditError('El precio personalizado debe ser un número mayor que 0, o déjalo vacío para usar el precio del plan.');
        return;
      }
    }

    // Coordenadas: se pegan como "-15.5000, -70.1330" (copiadas de Google Maps).
    // Vacío = no se tocan. Mismo saneo que el picker del móvil: coma o espacio
    // entre los dos números y el signo menos "largo" que a veces copia Maps.
    let coordsNuevas: { lat: number; lng: number } | null = null;
    const coordTxt = editCoords.trim();
    if (coordTxt !== '') {
      const limpio = coordTxt.replace(/[()]/g, '').replace(/[−–—]/g, '-');
      const partes = limpio.split(/[,\s]+/).filter(Boolean);
      const lat = Number(partes[0]);
      const lng = Number(partes[1]);
      if (
        partes.length < 2 ||
        !isFinite(lat) || !isFinite(lng) ||
        lat < -90 || lat > 90 || lng < -180 || lng > 180
      ) {
        setEditError('Coordenadas no válidas. Pega de Google Maps, ejemplo: -15.5000, -70.1330');
        return;
      }
      coordsNuevas = { lat, lng };
    }

    setGuardandoEdicion(true);
    setEditError(null);
    try {
      // Las fechas solo viajan si de verdad cambiaron: mandarlas siempre
      // dejaria una nota en el historial del cliente cada vez que alguien
      // abre el editor y guarda sin tocarlas.
      const fechas: Record<string, string> = {};
      if (puedeAprobar) {
        if (editFechaInstalacion !== (cliente.fecha_instalacion ?? ''))
          fechas.fecha_instalacion = editFechaInstalacion;
        if (editFechaActivacion !== (cliente.fecha_ultima_activacion ?? ''))
          fechas.fecha_ultima_activacion = editFechaActivacion;
        if (editFechaVencimiento !== (cliente.fecha_vencimiento ?? ''))
          fechas.fecha_vencimiento = editFechaVencimiento;
      }

      // Igual que las fechas: solo viaja si cambió, para no dejar una nota en
      // el historial cada vez que se guarda sin tocarla.
      const extra: { precio_personalizado?: number | null; lat?: number; lng?: number } = {};
      if (puedeAprobar && precioNuevo !== (cliente.precio_personalizado ?? null)) {
        extra.precio_personalizado = precioNuevo;
      }
      // Las coordenadas solo viajan si cambiaron. Van las dos juntas.
      if (
        coordsNuevas &&
        (coordsNuevas.lat !== (cliente.lat ?? null) || coordsNuevas.lng !== (cliente.lng ?? null))
      ) {
        extra.lat = coordsNuevas.lat;
        extra.lng = coordsNuevas.lng;
      }

      await updateCliente(cliente.id, {
        nombre: editNombre.trim(),
        telefono: editTelefono.trim() || null,
        telefono_whatsapp: editWhatsapp.trim() || null,
        direccion: editDireccion.trim() || null,
        zona_id: Number(editZonaId),
        plan_id: Number(editPlanId),
        cantidad_tv: Number(editCantidadTv) || 0,
        tipo_conexion: editTipoConexion,
        migrado: editMigrado,
        notas: editNotas.trim() || null,
        ...fechas,
        ...extra,
      });
      setEditarOpen(false);
      reload();
    } catch (err: any) {
      setEditError(err?.response?.data?.detail ?? 'No se pudo guardar los cambios');
    } finally {
      setGuardandoEdicion(false);
    }
  }

  function abrirRegistrarPago() {
    const hoy = new Date();
    setPagoSubtotal(cliente?.monto_mensual != null ? cliente.monto_mensual.toFixed(2) : '');
    setPagoDescuento('0');
    // El mes que realmente debe según su propio ciclo (vencimiento), no el
    // mes calendario — así un pago de gracia queda etiquetado al mes correcto.
    setPagoMes(cliente?.fecha_vencimiento ? cliente.fecha_vencimiento.slice(0, 7) : hoy.toISOString().slice(0, 7));
    setPagoFecha(hoy.toISOString().slice(0, 10));
    setPagoMetodo('efectivo');
    setPagoNumeroOperacion('');
    setPagoMeses('1');
    setPagoCorteTemporal(false);
    setPagoError(null);
    setPagoDialogOpen(true);
  }

  /** Subtotal de los meses del carrito, rebaja y total a pagar — los tres
   *  números quedan a la vista, como en una boleta. */
  const pagoMesesNum = Number(pagoMeses) || 1;
  const pagoCuota = cliente?.monto_mensual ?? 0;
  const pagoSubtotalNum = Number(pagoSubtotal) || 0;
  const pagoDescuentoNum = Number(pagoDescuento) || 0;
  const pagoTotal = pagoSubtotalNum - pagoDescuentoNum;

  function cambiarPagoMeses(cantidad: number) {
    setPagoMeses(String(cantidad));
    if (pagoCuota) setPagoSubtotal((pagoCuota * cantidad).toFixed(2));
  }

  async function handleRegistrarPago() {
    if (!cliente) return;

    // Un corte temporal no es un cobro: no pide importe y va siempre con S/ 0
    // y un solo mes. Por eso se valida aparte y se salta el control del
    // descuento, que ahí no significa nada.
    if (pagoCorteTemporal) {
      if (!pagoMes || !pagoFecha) {
        setPagoError('Completa el mes y la fecha.');
        return;
      }
      setGuardandoPago(true);
      setPagoError(null);
      try {
        await createPago({
          cliente_id: cliente.id,
          monto: 0,
          mes_pagado: pagoMes,
          fecha_pago: pagoFecha,
          estado: 'corte_temporal',
          meses: 1,
        });
        setPagoDialogOpen(false);
        await reload();
        await reloadCalendario(anioCalendario);
      } catch (err: any) {
        const detail = err?.response?.data?.detail;
        setPagoError(typeof detail === 'string' ? detail : 'No se pudo marcar el corte temporal');
      } finally {
        setGuardandoPago(false);
      }
      return;
    }

    if (!pagoSubtotal || !pagoMes || !pagoFecha) {
      setPagoError('Completa subtotal, mes y fecha de pago.');
      return;
    }
    if (pagoTotal <= 0) {
      setPagoError('El descuento no puede ser igual ni mayor que el subtotal.');
      return;
    }
    setGuardandoPago(true);
    setPagoError(null);
    try {
      await createPago({
        cliente_id: cliente.id,
        monto: Number(pagoTotal.toFixed(2)),
        mes_pagado: pagoMes,
        fecha_pago: pagoFecha,
        metodo_pago: pagoMetodo,
        numero_operacion: pagoNumeroOperacion || undefined,
        meses: pagoMesesNum,
        descuento: pagoDescuentoNum,
      });
      setPagoDialogOpen(false);
      await reload();
      await reloadCalendario(anioCalendario);
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      setPagoError(typeof detail === 'string' ? detail : 'No se pudo registrar el pago');
    } finally {
      setGuardandoPago(false);
    }
  }

  const iniciales = cliente.nombre
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  // Accesos rápidos: abrir WhatsApp y la ubicación en el mapa. Mismos patrones
  // que ya usa la vista rápida del cliente — no tocan el backend.
  const waNumero = (cliente.telefono_whatsapp || cliente.telefono || '').replace(/\D/g, '');
  const tieneUbicacion = cliente.lat != null && cliente.lng != null;
  const abrirWhatsApp = () =>
    window.open(`https://wa.me/51${waNumero}`, '_blank', 'noopener');
  const abrirUbicacion = () =>
    window.open(`https://www.google.com/maps?q=${cliente.lat},${cliente.lng}`, '_blank', 'noopener');

  const estadoDot =
    cliente.estado === 'activo' ? 'bg-success'
    : cliente.estado === 'suspendido' ? 'bg-error'
    : cliente.estado === 'pausado' ? 'bg-info'
    : 'bg-muted-foreground';
  const tieneDetalleCuota = (cliente.monto_mensual_detalle?.length ?? 0) > 0;
  const tieneInfraestructura = !!cliente.borne || !!onuAsignada;

  /** Cuánto falta para el vencimiento, calculado desde la fecha real. */
  const diasParaVencer = (() => {
    if (!cliente.fecha_vencimiento) return undefined;
    const dias = Math.round(
      (new Date(cliente.fecha_vencimiento).getTime() - Date.now()) / 86400000,
    );
    if (dias > 1) return `En ${dias} días`;
    if (dias === 1) return 'Mañana';
    if (dias === 0) return 'Vence hoy';
    return `Vencido hace ${Math.abs(dias)} días`;
  })();

  /** Las pestañas solo se muestran cuando hay información real detrás. */
  const PESTANAS = [
    { id: 'resumen' as const, etiqueta: 'Resumen', icono: 'tabler:layout-dashboard', disponible: true },
    { id: 'pagos' as const, etiqueta: 'Pagos', icono: 'tabler:receipt-2', disponible: !!cliente.fecha_instalacion },
    // Se muestra si ya tiene planta, o si es un cliente de fibra ya instalado
    // aunque entró sin ella (migrado sin datos): es justo donde se completa o
    // se corrige la caja, el borne, el equipo y su MAC.
    {
      id: 'equipos' as const,
      etiqueta: 'Equipos',
      icono: 'tabler:router',
      disponible:
        tieneInfraestructura ||
        (cliente.tipo_conexion === 'fibra_optica' && !!cliente.fecha_instalacion),
    },
    { id: 'evidencias' as const, etiqueta: 'Evidencias', icono: 'tabler:camera', disponible: fotos.length > 0 },
    { id: 'historial' as const, etiqueta: 'Historial', icono: 'tabler:history', disponible: historial.length > 0 },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* ── Migas ── */}
      <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <button
          type="button"
          onClick={() => navigate('/clientes')}
          className="transition-ui inline-flex items-center gap-1 hover:text-primary"
        >
          <Icon icon="tabler:arrow-left" height={16} />
          Clientes
        </button>
        <Icon icon="tabler:chevron-right" height={14} />
        <span className="text-foreground">Detalle del cliente</span>
      </div>

      {/* ── Encabezado: identidad, estado y acciones ── */}
      <CardBox className="p-5 md:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <div className="relative shrink-0">
              <div
                className="grid size-[72px] place-items-center rounded-full text-2xl font-bold text-white"
                style={{ background: 'linear-gradient(135deg, var(--brand), #e0491a)' }}
              >
                {iniciales || '—'}
              </div>
              <span
                className={`absolute bottom-1 right-1 size-4 rounded-full border-2 border-card ${estadoDot}`}
              />
            </div>

            <div className="min-w-0">
              <div className="mb-1.5 flex flex-wrap items-center gap-2">
                <h1 className="truncate text-xl font-bold">{cliente.nombre}</h1>
                <span className="rounded bg-muted px-2 py-0.5 font-mono text-xs text-muted-foreground">
                  #{cliente.id}
                </span>
                {cliente.linea > 1 && (
                  <span className="rounded-full bg-lightbrand px-2.5 py-0.5 text-xs font-semibold capitalize text-brand-strong dark:text-brand">
                    {etiquetaLinea(cliente.linea)}
                  </span>
                )}
                {cliente.tipo_documento === 'ruc' && cliente.ruc ? (
                  <span className="rounded-full bg-lightinfo px-2.5 py-0.5 text-xs font-semibold text-info-text">
                    RUC {cliente.ruc}
                  </span>
                ) : (
                  <span className="rounded-full bg-lightinfo px-2.5 py-0.5 text-xs font-semibold text-info-text">
                    DNI {cliente.dni ?? '—'}
                  </span>
                )}
              </div>

              <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <Icon icon="tabler:map-pin" height={15} className="shrink-0 text-primary" />
                  {cliente.direccion ?? 'Sin dirección'}
                </span>
                <span className="flex items-center gap-1.5">
                  <Icon icon="tabler:phone" height={15} className="shrink-0 text-primary" />
                  {cliente.telefono ?? 'Sin teléfono'}
                </span>
              </p>

              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                {cliente.tipo_conexion && (
                  <span className="flex items-center gap-1.5 rounded-full border border-secondary/25 bg-secondary/10 px-2.5 py-1 text-xs font-medium text-secondary">
                    <Icon icon="tabler:plug-connected" height={13} />
                    {cliente.tipo_conexion === 'fibra_optica' ? 'Fibra óptica' : 'Inalámbrico'}
                  </span>
                )}
                {cliente.plan && (
                  <span className="flex items-center gap-1.5 rounded-full border border-primary/25 bg-lightprimary px-2.5 py-1 text-xs font-medium text-primary-text">
                    <Icon icon="tabler:gauge" height={13} />
                    {cliente.plan.nombre}
                  </span>
                )}
                {cliente.zona && (
                  <span className="flex items-center gap-1.5 rounded-full border border-ld bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
                    <Icon icon="tabler:map-pin" height={13} />
                    {cliente.zona.nombre}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Estado, antigüedad y acciones */}
          <div className="flex shrink-0 flex-col gap-3 lg:items-end">
            <div className="flex flex-wrap items-center gap-3 lg:justify-end">
              <Badge className={`${ESTADO_BADGE[cliente.estado]} rounded-full px-3 py-1`}>
                {ESTADO_LABEL[cliente.estado]}
              </Badge>
              {cliente.creado_en && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Icon icon="tabler:calendar" height={15} />
                  <span>
                    Cliente desde{' '}
                    <span className="font-semibold text-foreground">
                      {new Date(cliente.creado_en).toLocaleDateString('es-PE')}
                    </span>
                  </span>
                </div>
              )}
            </div>

            {/* Mismas acciones y reglas de antes: sólo cambia la presentación.
                La acción fuerte (cortar / corte temporal) resalta; lo
                secundario (WhatsApp, ubicación, eliminar) va a «Más acciones».
                No se añadió ninguna acción nueva ni se cambió ninguna lógica. */}
            <div className="flex flex-wrap items-center gap-2 lg:justify-end">
              <Button variant="outline" className="rounded-md" onClick={abrirEditar}>
                <Icon icon="tabler:pencil" height={16} className="mr-1" />
                Editar
              </Button>

              {cliente.estado === 'pendiente_aprobacion' && puedeAprobar && (
                <>
                  <Button variant="success" onClick={handleAprobar} className="rounded-md !text-white">
                    <Icon icon="tabler:check" height={16} className="mr-1" />
                    Aprobar instalación
                  </Button>
                  <Button variant="destructive" className="rounded-md" onClick={() => setRechazarOpen(true)}>
                    Rechazar
                  </Button>
                </>
              )}

              {cliente.estado === 'activo' && (
                <>
                  <Button variant="destructive" className="rounded-md" onClick={() => setCortarOpen(true)}>
                    <Icon icon="tabler:plug-off" height={16} className="mr-1" />
                    Cortar servicio
                  </Button>
                  {/* Naranja sólido como el prototipo. La acción y el nombre
                      real se conservan: sigue siendo «Pausar temporalmente»,
                      con su misma lógica (pausarCliente). */}
                  <Button
                    variant="default"
                    className="rounded-md !text-white hover:!text-white"
                    onClick={() => {
                      setMesesPausa('1');
                      setPausarOpen(true);
                    }}
                  >
                    <Icon icon="tabler:player-pause" height={16} className="mr-1" />
                    Pausar temporalmente
                  </Button>
                </>
              )}

              {(cliente.estado === 'suspendido' || cliente.estado === 'pausado') && (
                <Button variant="success" className="rounded-md !text-white" onClick={handleReactivar}>
                  <Icon icon="tabler:player-play" height={16} className="mr-1" />
                  Reactivar
                </Button>
              )}

              {(!!waNumero || tieneUbicacion || sePuedeBorrar) && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" className="rounded-md">
                      <Icon icon="tabler:dots" height={16} className="mr-1" />
                      Más acciones
                      <Icon icon="tabler:chevron-down" height={15} className="ml-1" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="min-w-[13rem]">
                    {!!waNumero && (
                      <DropdownMenuItem onClick={abrirWhatsApp} className="cursor-pointer gap-2">
                        <Icon icon="tabler:brand-whatsapp" height={17} className="text-success" />
                        Enviar WhatsApp
                      </DropdownMenuItem>
                    )}
                    {tieneUbicacion && (
                      <DropdownMenuItem onClick={abrirUbicacion} className="cursor-pointer gap-2">
                        <Icon icon="tabler:map-pin" height={17} className="text-primary" />
                        Ver ubicación
                      </DropdownMenuItem>
                    )}
                    {/* Eliminar/Quitar: misma condición de antes (sólo mientras
                        no se haya instalado). El servidor lo vuelve a comprobar. */}
                    {sePuedeBorrar && (
                      <>
                        {(!!waNumero || tieneUbicacion) && <DropdownMenuSeparator />}
                        <DropdownMenuItem
                          onClick={() => setBorrarOpen(true)}
                          className="cursor-pointer gap-2 text-error focus:text-error"
                        >
                          <Icon icon="tabler:trash" height={17} />
                          {cliente.migrado ? 'Quitar del panel' : 'Eliminar'}
                        </DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>

            {cliente.estado === 'aprobado' && (
              <p className="max-w-xs text-xs text-muted-foreground lg:text-right">
                Esperando que el técnico complete la instalación desde la app móvil.
              </p>
            )}
            {cliente.estado === 'pausado' && cliente.pausa_hasta && (
              <p className="text-xs text-muted-foreground">Pausado hasta {cliente.pausa_hasta}</p>
            )}
          </div>
        </div>
      </CardBox>

      {/* ── Cuatro indicadores ── */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icono="tabler:stack-2"
          etiqueta="Plan actual"
          valor={cliente.plan?.nombre ?? 'No disponible'}
          tono="primary"
          nota={
            cliente.plan
              ? `${cliente.plan.bajada_mbps} Mbps ↓ / ${cliente.plan.subida_mbps} Mbps ↑`
              : undefined
          }
        />
        <StatCard
          icono="tabler:cash"
          etiqueta="Cuota mensual"
          valor={cliente.monto_mensual != null ? soles(cliente.monto_mensual) : 'No disponible'}
          tono="success"
          nota={tieneDetalleCuota ? 'Incluye TV adicional' : undefined}
        />
        <StatCard
          icono="tabler:calendar-event"
          etiqueta="Próximo vencimiento"
          valor={fechaLarga(cliente.fecha_vencimiento)}
          tono="warning"
          nota={diasParaVencer}
        />
        <StatCard
          icono="tabler:shield-check"
          etiqueta="Estado de servicio"
          valor={ESTADO_LABEL[cliente.estado]}
          tono={cliente.estado === 'activo' ? 'success' : cliente.estado === 'suspendido' ? 'error' : 'info'}
          nota={cliente.compromiso_pago_hasta ? `Compromiso hasta ${cliente.compromiso_pago_hasta}` : undefined}
        />
      </div>

      {/* ── Pestañas: solo las que tienen datos reales ── */}
      <div className="-mb-2 flex gap-1 overflow-x-auto border-b border-ld">
        {PESTANAS.filter((p) => p.disponible).map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setPestana(p.id)}
            aria-current={pestana === p.id ? 'page' : undefined}
            className={`transition-ui flex shrink-0 items-center gap-2 rounded-t-lg border-b-2 px-4 py-2.5 text-sm font-medium ${
              pestana === p.id
                ? 'border-brand bg-lightbrand text-brand-strong dark:text-brand'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <Icon icon={p.icono} height={16} />
            {p.etiqueta}
          </button>
        ))}
      </div>

      {/* En Resumen, dos columnas (≈65% / 35%, como el prototipo). En las demás
          pestañas, la columna lateral no aplica y el contenido va a ancho
          completo. */}
      <div className={`grid grid-cols-1 items-start gap-5 ${pestana === 'resumen' ? 'xl:grid-cols-3' : ''}`}>
        {/* ── Columna principal ── */}
        <div className={`flex flex-col gap-5 ${pestana === 'resumen' ? 'xl:col-span-2' : ''}`}>
          {pestana === 'resumen' && (
            <>
              {/* Información del cliente: resumen personal + cuenta unificados
                  en una tarjeta compacta de dos columnas, como el prototipo.
                  El lápiz abre el mismo editor de siempre. */}
              <SectionCard
                titulo="Información del cliente"
                icono="tabler:user"
                extra={
                  <Button
                    variant="outline"
                    size="icon"
                    className="size-9 rounded-md"
                    onClick={abrirEditar}
                    aria-label="Editar cliente"
                  >
                    <Icon icon="tabler:pencil" height={16} />
                  </Button>
                }
              >
                <div className="grid gap-x-10 sm:grid-cols-2">
                  <div>
                    <DatoFila label="Titular" value={cliente.nombre} />
                    <DatoFila label="Dirección" value={cliente.direccion} />
                    {cliente.usuario_pppoe && (
                      <DatoFila
                        label="Usuario PPPoE"
                        value={<span className="font-mono">{cliente.usuario_pppoe}</span>}
                      />
                    )}
                    {cliente.ip_estatica && (
                      <DatoFila
                        label="IP estática"
                        value={<span className="font-mono">{cliente.ip_estatica}</span>}
                      />
                    )}
                  </div>
                  <div>
                    <DatoFila
                      label={cliente.tipo_documento === 'ruc' ? 'RUC' : 'DNI'}
                      value={cliente.tipo_documento === 'ruc' ? cliente.ruc : cliente.dni}
                    />
                    <DatoFila label="Teléfono" value={cliente.telefono} />
                    <DatoFila label="Zona" value={cliente.zona?.nombre} />
                    <DatoFila
                      label="Coordenadas"
                      value={
                        cliente.lat != null && cliente.lng != null
                          ? `${cliente.lat}, ${cliente.lng}`
                          : 'No disponible'
                      }
                    />
                    {cliente.tecnico_instalador && (
                      <DatoFila
                        label="Instalado por"
                        value={`${cliente.tecnico_instalador.nombre} (${ROL_LABEL[cliente.tecnico_instalador.rol]})`}
                      />
                    )}
                    {cliente.fecha_instalacion && (
                      <DatoFila label="Fecha de instalación" value={cliente.fecha_instalacion} />
                    )}
                    {cliente.precio_personalizado != null && (
                      <DatoFila
                        label="Cuota acordada"
                        value={
                          <span className="font-semibold text-brand-strong dark:text-brand">
                            {soles(cliente.precio_personalizado)} / mes
                          </span>
                        }
                      />
                    )}
                  </div>
                </div>

                {/* Datos que no entran en el resumen compacto pero que NO se
                    pierden: quedan en una sección desplegable. */}
                {(cliente.vendedor ||
                  cliente.aprobado_por ||
                  cliente.responsable_nombre ||
                  cliente.metros_cable != null) && (
                  <details className="group mt-4 border-t border-ld pt-3">
                    <summary className="flex cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-primary">
                      <Icon
                        icon="tabler:chevron-right"
                        height={16}
                        className="transition-transform group-open:rotate-90"
                      />
                      Más datos de la cuenta
                    </summary>
                    <div className="mt-2 grid gap-x-10 sm:grid-cols-2">
                      <div>
                        {cliente.vendedor && (
                          <DatoFila
                            label="Registrado por"
                            value={`${cliente.vendedor.nombre} (${ROL_LABEL[cliente.vendedor.rol]})`}
                          />
                        )}
                        {cliente.aprobado_por && (
                          <DatoFila
                            label="Aprobado por"
                            value={`${cliente.aprobado_por.nombre} (${ROL_LABEL[cliente.aprobado_por.rol]})`}
                          />
                        )}
                      </div>
                      <div>
                        {cliente.responsable_nombre && (
                          <DatoFila label="Responsable" value={cliente.responsable_nombre} />
                        )}
                        <DatoFila label="TVs" value={cliente.cantidad_tv} />
                        {cliente.metros_cable != null && (
                          <DatoFila label="Metros de cable" value={`${cliente.metros_cable} m`} />
                        )}
                      </div>
                    </div>
                  </details>
                )}
                {otrasLineas.length > 0 && (
                  <div className="mt-5 border-t border-ld pt-5">
                    <p className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Otras líneas de este titular
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {otrasLineas.map((l) => (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => navigate(`/clientes/${l.id}`)}
                          className="flex items-center justify-between gap-3 rounded-lg border border-ld bg-surface-2 px-3 py-2 text-left transition-colors hover:bg-muted"
                        >
                          <span className="min-w-0">
                            <span className="block truncate font-mono text-sm font-semibold text-foreground">
                              {l.usuario_pppoe}
                            </span>
                            <span className="block truncate text-xs text-muted-foreground">
                              <span className="capitalize">{etiquetaLinea(l.linea)}</span>
                              {l.zona ? ` · ${l.zona}` : ''}
                              {l.fecha_vencimiento ? ` · vence ${l.fecha_vencimiento}` : ''}
                            </span>
                          </span>
                          <StatusBadge estado={l.estado ?? ''} punto className="shrink-0 py-0.5" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {(cliente.notas || cliente.motivo_rechazo || cliente.motivo_no_instalado) && (
                  <div className="mt-5 grid gap-5 border-t border-ld pt-5">
                    {cliente.notas && <Field label="Notas" value={cliente.notas} />}
                    {cliente.motivo_rechazo && (
                      <Field label="Motivo de rechazo" value={cliente.motivo_rechazo} />
                    )}
                    {cliente.motivo_no_instalado && (
                      <Field label="Motivo no instalado" value={cliente.motivo_no_instalado} />
                    )}
                  </div>
                )}
              </SectionCard>

              {/* Pagos recientes: un vistazo sin salir del Resumen. «Ver todos»
                  abre la pestaña Pagos (no navega a otra pantalla); «Registrar
                  pago» usa el mismo flujo de siempre. */}
              {cliente.fecha_instalacion && (
                <SectionCard
                  titulo="Pagos recientes"
                  icono="tabler:receipt-2"
                  sinRelleno
                  extra={
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        className="rounded-md"
                        onClick={() => setPestana('pagos')}
                      >
                        <Icon icon="tabler:eye" height={15} className="mr-1" />
                        Ver todos
                      </Button>
                      <Button
                        variant="default"
                        size="sm"
                        className="rounded-md !text-white hover:!text-white"
                        onClick={abrirRegistrarPago}
                      >
                        <Icon icon="tabler:plus" height={15} className="mr-1" />
                        Registrar pago
                      </Button>
                    </>
                  }
                >
                  {pagos.length === 0 ? (
                    <div className="px-5 pb-5">
                      <EmptyState
                        icono="tabler:receipt-off"
                        titulo="Sin pagos registrados"
                        descripcion="Cuando registres un pago aparecerá aquí."
                      />
                    </div>
                  ) : (
                    <div className="overflow-x-auto px-5 pb-5">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>#</TableHead>
                            <TableHead>Mes</TableHead>
                            <TableHead>Fecha</TableHead>
                            <TableHead>Monto</TableHead>
                            <TableHead>Método</TableHead>
                            <TableHead>Estado</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {pagos.slice(0, 4).map((p) => (
                            <TableRow key={p.id}>
                              <TableCell className="font-mono text-xs text-muted-foreground">
                                {p.id}
                              </TableCell>
                              <TableCell>{p.mes_pagado}</TableCell>
                              <TableCell>{p.fecha_pago ?? '—'}</TableCell>
                              <TableCell className="font-semibold tabular-nums">
                                {soles(p.monto)}
                              </TableCell>
                              <TableCell className="capitalize">{p.metodo_pago ?? '—'}</TableCell>
                              <TableCell>
                                <span
                                  className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${PAGO_ESTADO_BADGE[p.estado] ?? 'bg-muted text-muted-foreground'}`}
                                >
                                  {PAGO_ESTADO_LABEL[p.estado] ?? p.estado}
                                </span>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </SectionCard>
              )}

              {/* Evidencias: miniaturas uniformes. «Ver todas» abre la pestaña
                  Evidencias; tocar una abre la misma visor/lightbox de siempre. */}
              {fotos.length > 0 && (
                <SectionCard
                  titulo="Evidencias"
                  icono="tabler:camera"
                  extra={
                    <Button
                      variant="outline"
                      size="sm"
                      className="rounded-md"
                      onClick={() => setPestana('evidencias')}
                    >
                      <Icon icon="tabler:photo" height={15} className="mr-1" />
                      Ver todas
                    </Button>
                  }
                >
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {fotos.slice(0, 4).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setFotoAbierta(f)}
                        className="transition-ui group overflow-hidden rounded-xl border border-ld"
                      >
                        <img
                          src={f.blobUrl}
                          alt={f.tipo ?? 'Evidencia'}
                          className="h-24 w-full object-cover transition-transform duration-[220ms] group-hover:scale-105"
                        />
                        <span className="block truncate px-2 py-1.5 text-[11px] capitalize text-muted-foreground">
                          {f.tipo ?? 'Evidencia'}
                        </span>
                      </button>
                    ))}
                  </div>
                </SectionCard>
              )}

              {/* Historial reciente: los últimos eventos. «Ver historial» abre
                  la pestaña Historial con el registro completo. */}
              {historial.length > 0 && (
                <SectionCard
                  titulo="Historial reciente"
                  icono="tabler:history"
                  extra={
                    <Button
                      variant="outline"
                      size="sm"
                      className="rounded-md"
                      onClick={() => setPestana('historial')}
                    >
                      <Icon icon="tabler:clock" height={15} className="mr-1" />
                      Ver historial
                    </Button>
                  }
                >
                  <ol className="relative ms-1 border-s border-ld">
                    {historial.slice(0, 4).map((h) => (
                      <li key={h.id} className="relative ms-4 pb-4 last:pb-0">
                        <span
                          className="absolute -start-[21px] top-1 size-2.5 rounded-full border-2 border-card"
                          style={{ backgroundColor: colorEvento(h.tipo) }}
                          aria-hidden="true"
                        />
                        <p className="text-sm leading-snug">{h.descripcion}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {new Date(h.creado_en).toLocaleString('es-PE', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </p>
                      </li>
                    ))}
                  </ol>
                </SectionCard>
              )}
            </>
          )}

          {pestana === 'pagos' && (
            <>
              <SectionCard
                titulo={`Calendario de pagos ${anioCalendario}`}
                icono="tabler:calendar-stats"
                extra={
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Año anterior"
                      onClick={() => setAnioCalendario((a) => a - 1)}
                    >
                      <Icon icon="tabler:chevron-left" height={18} />
                    </Button>
                    <span className="w-12 text-center text-sm font-semibold">{anioCalendario}</span>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Año siguiente"
                      onClick={() => setAnioCalendario((a) => a + 1)}
                    >
                      <Icon icon="tabler:chevron-right" height={18} />
                    </Button>
                  </div>
                }
              >
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                  {calendario.map((m, i) => (
                    <div
                      key={m.mes}
                      className={`rounded-xl border px-2 py-3 text-center ${MES_ESTADO_CLASS[m.estado] ?? ''}`}
                    >
                      <p className="text-sm font-bold">{MESES[i]}</p>
                      <p className="mt-0.5 text-[11px] font-medium">
                        {MES_ESTADO_LABEL[m.estado] ?? m.estado}
                      </p>
                    </div>
                  ))}
                </div>
              </SectionCard>

              <SectionCard
                titulo="Historial de pagos"
                icono="tabler:receipt-2"
                sinRelleno
                extra={
                  <>
                    {/* Todos los pagos de este cliente, para darle su estado
                        de cuenta sin tener que buscarlo en la lista general. */}
                    <BotonDescargarReporte
                      titulo={`Pagos de ${cliente.nombre}`}
                      onDescargar={(formato) =>
                        descargarReportePagos(formato, { cliente_id: Number(id) })
                      }
                    />
                    <Button
                      variant="lightprimary"
                      className="rounded-md"
                      onClick={abrirRegistrarPago}
                    >
                      <Icon icon="tabler:plus" height={16} className="mr-1" />
                      Registrar pago
                    </Button>
                  </>
                }
              >
                <div className="overflow-x-auto px-5 pb-5">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>#</TableHead>
                        <TableHead>Mes</TableHead>
                        <TableHead>Fecha</TableHead>
                        <TableHead>Monto</TableHead>
                        <TableHead>Método</TableHead>
                        <TableHead>Estado</TableHead>
                        <TableHead>Voucher</TableHead>
                        <TableHead className="text-right">Recibo</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {pagos.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={8}>
                            <EmptyState
                              icono="tabler:receipt-off"
                              titulo="Sin pagos registrados"
                              descripcion="Cuando registres un pago aparecerá en esta tabla."
                            />
                          </TableCell>
                        </TableRow>
                      )}
                      {pagos.map((p) => (
                        <TableRow key={p.id}>
                          <TableCell className="font-mono text-xs text-muted-foreground">
                            {p.id}
                          </TableCell>
                          <TableCell>{p.mes_pagado}</TableCell>
                          <TableCell>{p.fecha_pago ?? '—'}</TableCell>
                          <TableCell className="font-semibold tabular-nums">
                            {soles(p.monto)}
                          </TableCell>
                          <TableCell className="capitalize">{p.metodo_pago ?? '—'}</TableCell>
                          <TableCell>
                            <span
                              className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${PAGO_ESTADO_BADGE[p.estado] ?? 'bg-muted text-muted-foreground'}`}
                            >
                              {PAGO_ESTADO_LABEL[p.estado] ?? p.estado}
                            </span>
                          </TableCell>
                          <TableCell>
                            {p.ruta_comprobante ? (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 px-2"
                                disabled={cargandoComprobanteId === p.id}
                                onClick={() => handleVerComprobante(p)}
                              >
                                <Icon icon="tabler:eye" height={16} className="mr-1" />
                                {cargandoComprobanteId === p.id ? 'Abriendo…' : 'Ver'}
                              </Button>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end">
                              <Button
                                variant="ghost"
                                size="icon"
                                aria-label="Ver recibo"
                                onClick={() => setReciboAbierto(p.id)}
                              >
                                <Icon icon="tabler:printer" height={18} />
                              </Button>
                              {puedeBorrarPago && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  aria-label="Eliminar pago"
                                  title="Eliminar pago (solo administrador)"
                                  onClick={() => setBorrandoPago(p)}
                                >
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
              </SectionCard>
            </>
          )}

          {pestana === 'equipos' && (
            <SectionCard titulo="Infraestructura y equipo" icono="tabler:router">
              {/* Lo primero de la pestaña cuando falta: es la razón por la
                  que alguien la abre. Ámbar y no rojo —una ficha a medias es
                  trabajo pendiente, no una avería—. */}
              {cliente.faltan_datos && (
                <div className="mb-5 flex flex-col gap-3 rounded-xl border border-warning/40 bg-lightwarning p-4 sm:flex-row sm:items-center">
                  <Icon icon="tabler:clipboard-x" height={22} className="text-warning-text" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-warning-text">
                      Ficha incompleta
                    </p>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      Este cliente está conectado pero no tiene caja, borne o equipo
                      registrados. Mientras falten, el mapa de la zona muestra
                      libre un puerto que en realidad está ocupado.
                    </p>
                  </div>
                  {/* Solo el admin: el endpoint se lo niega a Atencion al
                      Cliente, y un boton que siempre falla es peor que no
                      tenerlo. Para los demas el recuadro sigue saliendo —que
                      se vea el pendiente es util aunque no puedan
                      resolverlo—, pero sin la promesa de poder hacerlo. */}
                  {puedeAprobar && (
                    <Button onClick={() => setCompletarOpen(true)} className="shrink-0">
                      <Icon icon="tabler:clipboard-check" height={17} className="me-1.5" />
                      Completar datos
                    </Button>
                  )}
                </div>
              )}

              {/* Cuando la ficha YA tiene datos, igual se puede corregir —la
                  caja/borne/precinto/potencia/metros, el equipo o su MAC—. Solo
                  admin, que es quien puede guardar. */}
              {!cliente.faltan_datos && puedeAprobar && cliente.tipo_conexion === 'fibra_optica' && (
                <div className="mb-4 flex justify-end">
                  <Button variant="outline" size="sm" onClick={() => setCompletarOpen(true)}>
                    <Icon icon="tabler:pencil" height={16} className="me-1.5" />
                    Editar datos de instalación
                  </Button>
                </div>
              )}

              <div className="grid gap-5 sm:grid-cols-2">
                <div className="rounded-xl border border-ld p-4">
                  <p className="flex items-center gap-1.5 text-xs font-semibold uppercase text-muted-foreground">
                    <Icon icon="tabler:box" height={15} className="text-primary" />
                    Caja NAP
                  </p>
                  <p className="mt-2 font-mono text-sm font-bold">
                    {cliente.borne?.caja_nap?.codigo ?? 'Sin asignar'}
                  </p>
                  {cliente.borne && (
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Borne {cliente.borne.numero}
                      {cliente.borne.codigo_precinto
                        ? ` · precinto ${cliente.borne.codigo_precinto}`
                        : ''}
                    </p>
                  )}
                  {cliente.borne?.potencia_optica_dbm != null && (
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Potencia óptica {cliente.borne.potencia_optica_dbm} dBm
                    </p>
                  )}
                </div>

                <div className="rounded-xl border border-ld p-4">
                  <p className="flex items-center gap-1.5 text-xs font-semibold uppercase text-muted-foreground">
                    <Icon icon="tabler:router" height={15} className="text-primary" />
                    ONU asignada
                  </p>
                  <p className="mt-2 font-mono text-sm font-bold">
                    {onuAsignada?.numero_serie ?? (onuAsignada ? 'Sin serie' : 'Sin asignar')}
                  </p>
                  {onuAsignada?.marca && (
                    <p className="mt-0.5 text-xs text-muted-foreground">{onuAsignada.marca}</p>
                  )}
                  {onuAsignada && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      MAC{' '}
                      {onuAsignada.mac ? (
                        <span className="font-mono">{onuAsignada.mac}</span>
                      ) : (
                        'sin registrar'
                      )}
                    </p>
                  )}
                </div>
              </div>

              {(cliente.equipo_marca || cliente.equipo_serial) && (
                <div className="mt-5 grid gap-5 border-t border-ld pt-5 sm:grid-cols-2 lg:grid-cols-3">
                  <Field label="Marca del equipo" value={cliente.equipo_marca} />
                  <Field label="Modelo" value={cliente.equipo_modelo} />
                  <Field label="Serie" value={cliente.equipo_serial} />
                  {cliente.equipo_fecha_entrega && (
                    <Field label="Entregado el" value={cliente.equipo_fecha_entrega} />
                  )}
                  {cliente.equipo_valor != null && (
                    <Field label="Valor" value={soles(cliente.equipo_valor)} />
                  )}
                  {cliente.estado_equipo && (
                    <Field label="Estado del equipo" value={cliente.estado_equipo} />
                  )}
                </div>
              )}
            </SectionCard>
          )}

          {pestana === 'evidencias' && (
            <SectionCard titulo="Evidencias" icono="tabler:camera">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {fotos.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFotoAbierta(f)}
                    className="transition-ui group overflow-hidden rounded-xl border border-ld"
                  >
                    <img
                      src={f.blobUrl}
                      alt={f.tipo ?? 'Evidencia'}
                      className="h-28 w-full object-cover transition-transform duration-[220ms] group-hover:scale-105"
                    />
                    <span className="block truncate px-2 py-1.5 text-[11px] capitalize text-muted-foreground">
                      {f.tipo ?? 'Evidencia'}
                    </span>
                  </button>
                ))}
              </div>
            </SectionCard>
          )}

          {pestana === 'historial' && (
            <SectionCard titulo="Historial de eventos" icono="tabler:history">
              {historial.length === 0 ? (
                <EmptyState
                  icono="tabler:history-off"
                  titulo="Sin eventos registrados"
                  descripcion="Las activaciones, cortes y reactivaciones aparecerán aquí."
                />
              ) : (
                <ol className="relative ms-2 border-s border-ld">
                  {historial.map((h) => (
                    <li key={h.id} className="relative ms-5 pb-5 last:pb-0">
                      <span
                        className="absolute -start-[25px] top-1 size-3 rounded-full border-2 border-card"
                        style={{ backgroundColor: colorEvento(h.tipo) }}
                        aria-hidden="true"
                      />
                      <p className="text-sm">{h.descripcion}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {new Date(h.creado_en).toLocaleString('es-PE', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </SectionCard>
          )}
        </div>

        {/* ── Columna derecha: contexto del cliente. Solo en Resumen; en las
            demás pestañas su contenido va a ancho completo. ── */}
        {pestana === 'resumen' && (
        <div className="flex flex-col gap-5">
          {cliente.plan && (
            <div className="relative overflow-hidden rounded-xl p-5 text-white shadow-md" style={{ background: 'linear-gradient(145deg, #1f1f1f, #000000)' }}>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-16 -top-16 size-48 rounded-full"
                style={{ background: 'var(--brand)', filter: 'blur(70px)', opacity: 0.35 }}
              />
              <div className="relative flex items-center justify-between gap-3">
                <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-white/80">
                  <Icon icon="tabler:wifi" height={16} className="text-brand" />
                  Plan contratado
                </p>
                <Badge className={`${ESTADO_BADGE[cliente.estado]} rounded-full px-2.5`}>
                  {ESTADO_LABEL[cliente.estado]}
                </Badge>
              </div>

              {/* Color explícito: globals.css aplica `h1..h6 { color: var(--foreground) }`
                  a todo el panel, y en tema claro pintaría este título de azul
                  oscuro sobre una tarjeta oscura. */}
              <h3 className="relative mt-3 text-2xl font-bold !text-white">{cliente.plan.nombre}</h3>
              <p className="relative mt-1 text-sm text-white/70">
                {cliente.tipo_conexion === 'fibra_optica' ? 'Fibra óptica' : 'Inalámbrico'}
                {cliente.plan.incluye_tv ? ' · Incluye TV' : ''}
              </p>

              <p className="relative mt-4 text-3xl font-extrabold">
                {cliente.monto_mensual != null ? soles(cliente.monto_mensual) : '—'}
                <span className="ms-1 text-sm font-medium text-white/70">/ mes</span>
              </p>

              {tieneDetalleCuota && (
                <ul className="relative mt-2 space-y-0.5">
                  {cliente.monto_mensual_detalle!.map((d, i) => (
                    <li key={i} className="flex items-center gap-1.5 text-xs text-white/70">
                      <Icon icon="tabler:circle-check" height={13} className="shrink-0 text-brand" />
                      {d.concepto} · {soles(d.monto)}
                    </li>
                  ))}
                </ul>
              )}

              <div className="relative mt-4 flex gap-6 border-t border-white/15 pt-4">
                <div className="flex items-center gap-2">
                  <Icon icon="tabler:arrow-down" height={20} className="text-brand" />
                  <div>
                    <p className="text-base font-bold leading-none">
                      {cliente.plan.bajada_mbps} Mbps
                    </p>
                    <p className="text-[11px] text-white/60">Descarga</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Icon icon="tabler:arrow-up" height={20} className="text-brand" />
                  <div>
                    <p className="text-base font-bold leading-none">
                      {cliente.plan.subida_mbps} Mbps
                    </p>
                    <p className="text-[11px] text-white/60">Subida</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Equipo instalado: solo con datos reales */}
          {(onuAsignada || cliente.borne) && (
            <SectionCard titulo="Equipo instalado" icono="tabler:device-desktop">
              <div className="space-y-2.5 text-sm">
                {onuAsignada ? (
                  <>
                    <p className="font-semibold">
                      {onuAsignada.marca ? `ONU ${onuAsignada.marca}` : 'ONU asignada'}
                    </p>
                    <Field
                      label="Número de serie"
                      value={<span className="font-mono">{onuAsignada.numero_serie ?? 'Sin serie'}</span>}
                    />
                    {/* Serie y MAC van en monoespaciada: se leen caracter a
                        caracter contra la etiqueta del equipo, y en una letra
                        proporcional el 0 y la O se confunden.
                        Cuando falta se dice, en vez de un guion: en un cliente
                        migrado la MAC es justo el dato que hay que ir a buscar,
                        y un guion no distingue «no tiene» de «no se anotó». */}
                    <Field
                      label="MAC"
                      value={
                        onuAsignada.mac ? (
                          <span className="font-mono">{onuAsignada.mac}</span>
                        ) : (
                          <span className="text-muted-foreground">Falta registrar</span>
                        )
                      }
                    />
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">Sin ONU asignada</p>
                )}
                {cliente.borne?.caja_nap && (
                  <Field
                    label="Caja NAP"
                    value={`${cliente.borne.caja_nap.codigo} · borne ${cliente.borne.numero}`}
                  />
                )}
                {cliente.fecha_instalacion && (
                  <Field label="Instalado" value={cliente.fecha_instalacion} />
                )}
              </div>
            </SectionCard>
          )}

          {/* Vencimiento y compromiso: datos que ya existían */}
          <SectionCard titulo="Vencimiento" icono="tabler:calendar-event">
            <p className="text-lg font-bold">{fechaLarga(cliente.fecha_vencimiento)}</p>
            {diasParaVencer && (
              <p className="mt-1 text-sm text-muted-foreground">{diasParaVencer}</p>
            )}
            {cliente.compromiso_pago_hasta && (
              <p className="mt-2 rounded-lg bg-lightwarning px-3 py-2 text-xs text-warning-text">
                Compromiso de pago hasta {cliente.compromiso_pago_hasta}
              </p>
            )}
            {cliente.pausa_hasta && (
              <p className="mt-2 rounded-lg bg-lightinfo px-3 py-2 text-xs text-info-text">
                En pausa hasta {cliente.pausa_hasta}
              </p>
            )}
          </SectionCard>

          {/* Acciones rápidas: atajos reales. «Ver ficha completa» no va (ya
              estamos en la ficha) y «Generar contrato» queda fuera a propósito
              hasta que se defina el documento. Sin botones sin función. */}
          {(!!waNumero || tieneUbicacion) && (
            <SectionCard titulo="Acciones rápidas" icono="tabler:bolt">
              <div className="flex flex-col gap-2">
                {!!waNumero && (
                  <Button
                    variant="lightsuccess"
                    className="w-full justify-start rounded-md"
                    onClick={abrirWhatsApp}
                  >
                    <Icon icon="tabler:brand-whatsapp" height={17} className="mr-1.5" />
                    Enviar WhatsApp
                  </Button>
                )}
                {tieneUbicacion && (
                  <Button
                    variant="outline"
                    className="w-full justify-start rounded-md"
                    onClick={abrirUbicacion}
                  >
                    <Icon icon="tabler:map-pin" height={17} className="mr-1.5" />
                    Ver ubicación
                  </Button>
                )}
              </div>
            </SectionCard>
          )}
        </div>
        )}
      </div>

      <AprobarClienteDialog
        cliente={aprobarOpen ? cliente : null}
        onClose={() => setAprobarOpen(false)}
        onAprobado={reload}
      />

      <CompletarDatosDialog
        cliente={cliente}
        open={completarOpen}
        onOpenChange={setCompletarOpen}
        onListo={reload}
        onuActual={onuAsignada}
      />

      <FormDialog
        open={rechazarOpen}
        onOpenChange={setRechazarOpen}
        title="Rechazar instalación"
        subtitle={cliente.nombre}
        icon="tabler:circle-x"
        tone="error"
        size="md"
        footer={
          <FormActions
            onCancel={() => setRechazarOpen(false)}
            submitLabel="Rechazar"
            submitIcon="tabler:circle-x"
            submitVariant="destructive"
            onSubmit={handleRechazar}
            disabled={!motivo.trim()}
          />
        }
      >
        <FormField label="Motivo del rechazo" icon="tabler:message-2" htmlFor="motivoRechazo" required>
          <Textarea
            id="motivoRechazo"
            placeholder="Motivo del rechazo"
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
          />
        </FormField>
      </FormDialog>

      <FormDialog
        open={borrarOpen}
        onOpenChange={setBorrarOpen}
        title={cliente.migrado ? 'Quitar del panel' : 'Eliminar cliente'}
        subtitle={cliente.nombre}
        icon="tabler:trash"
        tone="error"
        footer={
          <FormActions
            onCancel={() => setBorrarOpen(false)}
            cancelLabel="No, conservarlo"
            submitLabel={cliente.migrado ? 'Sí, quitar del panel' : 'Sí, eliminar'}
            submitIcon="tabler:trash"
            submitVariant="destructive"
            onSubmit={handleBorrar}
            submitting={borrando}
          />
        }
      >
        {cliente.migrado ? (
          <>
            <FormCallout tone="error">
              Se quita del panel el cliente, su historial y sus fotos. <strong className="font-semibold">Su
              conexión en el router NO se toca</strong> — no se le corta el servicio.
            </FormCallout>
            <p className="mt-3 text-sm text-muted-foreground">
              Úsalo para limpiar un cliente migrado mal cargado. Como ya existía
              en el router desde el sistema anterior, su internet sigue igual; solo
              desaparece del panel. Luego puedes volver a cargarlo con «Migrar
              cliente antiguo».
            </p>
          </>
        ) : (
          <>
            <FormCallout tone="error">
              Esto no se puede deshacer. Desaparecen el cliente, su historial y sus
              fotos, y se le quita el usuario PPPoE del MikroTik.
            </FormCallout>
            <p className="mt-3 text-sm text-muted-foreground">
              Se puede borrar porque nunca llegó a instalarse, así que no tiene
              pagos ni servicio que perder. Si alguna vez vuelve, se registra de
              nuevo —con otro número de cliente, porque los números no se
              reutilizan—.
            </p>
          </>
        )}
      </FormDialog>

      {/* Editar cliente */}
      <FormDialog
        open={editarOpen}
        onOpenChange={setEditarOpen}
        title="Editar cliente"
        subtitle={cliente.nombre}
        icon="tabler:edit"
        tone="primary"
        size="lg"
        footer={
          <FormActions
            onCancel={() => setEditarOpen(false)}
            submitLabel="Guardar cambios"
            onSubmit={handleGuardarEdicion}
            submitting={guardandoEdicion}
          />
        }
      >
        <FormGrid>
          <FormSection title="Datos del titular" icon="tabler:user">
            <FormField label="Nombre" htmlFor="editNombre" wide>
              <FieldIcon icon="tabler:user">
                <Input
                  id="editNombre"
                  value={editNombre}
                  onChange={(e) => setEditNombre(e.target.value)}
                />
              </FieldIcon>
            </FormField>
          </FormSection>

          <FormSection title="Información de contacto" icon="tabler:address-book">
            <FormField label="Teléfono" htmlFor="editTelefono">
              <FieldIcon icon="tabler:phone">
                <Input
                  id="editTelefono"
                  value={editTelefono}
                  onChange={(e) => setEditTelefono(e.target.value)}
                />
              </FieldIcon>
            </FormField>
            <FormField label="WhatsApp" htmlFor="editWhatsapp">
              <FieldIcon icon="tabler:brand-whatsapp">
                <Input
                  id="editWhatsapp"
                  value={editWhatsapp}
                  onChange={(e) => setEditWhatsapp(e.target.value)}
                  placeholder="Igual al teléfono si lo dejas vacío"
                />
              </FieldIcon>
            </FormField>
            <FormField label="Dirección" htmlFor="editDireccion" wide>
              <FieldIcon icon="tabler:map-2">
                <Input
                  id="editDireccion"
                  value={editDireccion}
                  onChange={(e) => setEditDireccion(e.target.value)}
                />
              </FieldIcon>
            </FormField>
            <FormField
              label="Ubicación (coordenadas)"
              htmlFor="editCoords"
              wide
              hint="Pégalas de Google Maps, ejemplo: -15.5000, -70.1330. Es lo que usa el botón «Cómo llegar» del técnico. Déjalo vacío para no tocarlo."
            >
              <FieldIcon icon="tabler:map-pin">
                <Input
                  id="editCoords"
                  value={editCoords}
                  onChange={(e) => setEditCoords(e.target.value)}
                  placeholder="-15.5000, -70.1330"
                />
              </FieldIcon>
            </FormField>
          </FormSection>

          <FormSection title="Datos del servicio" icon="tabler:router">
            <FormField label="Zona">
              <FieldIcon icon="tabler:map-pin">
                <Select value={editZonaId} onValueChange={setEditZonaId}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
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
            <FormField label="Plan">
              <FieldIcon icon="tabler:stack-2">
                <Select value={editPlanId} onValueChange={setEditPlanId}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {planes.map((p) => (
                      <SelectItem key={p.id} value={String(p.id)}>
                        {p.nombre} — S/ {p.precio.toFixed(2)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FieldIcon>
            </FormField>
            <FormField label="Cantidad de TVs" htmlFor="editCantidadTv">
              <Input
                id="editCantidadTv"
                type="number"
                min={0}
                value={editCantidadTv}
                onChange={(e) => setEditCantidadTv(e.target.value)}
              />
            </FormField>
            {/* Cuota negociada: solo admin, y el servidor lo vuelve a comprobar.
                Si se pone, ES lo que paga el cliente y lo que le llega por
                WhatsApp — sin cambiar el plan (que afectaría a todos). */}
            {puedeAprobar && (
              <FormField
                label="Cuota mensual personalizada (opcional)"
                htmlFor="editPrecioPersonalizado"
                wide
                hint="Solo para clientes con un precio acordado distinto al del plan. Si lo pones, ese es el monto que paga y el que le llega por WhatsApp. Déjalo vacío para usar el precio del plan."
              >
                <FieldIcon icon="tabler:cash">
                  <Input
                    id="editPrecioPersonalizado"
                    type="number"
                    min={0}
                    step="0.01"
                    inputMode="decimal"
                    placeholder="Ej. 45.00 — vacío = precio del plan"
                    value={editPrecioPersonalizado}
                    onChange={(e) => setEditPrecioPersonalizado(e.target.value)}
                  />
                </FieldIcon>
              </FormField>
            )}
            <FormField label="Tipo de conexión">
              <FieldIcon icon="tabler:router">
                <Select
                  value={editTipoConexion}
                  onValueChange={(v) => setEditTipoConexion(v as 'fibra_optica' | 'inalambrico')}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="fibra_optica">Fibra óptica</SelectItem>
                    <SelectItem value="inalambrico">Inalámbrico</SelectItem>
                  </SelectContent>
                </Select>
              </FieldIcon>
            </FormField>
            <FormField label="¿Viene del sistema anterior?" htmlFor="editMigrado" wide>
              <div className="flex items-start gap-3 rounded-lg border border-border bg-muted/40 p-3">
                <Switch
                  id="editMigrado"
                  checked={editMigrado}
                  onCheckedChange={setEditMigrado}
                  disabled={!puedeAprobar}
                />
                <div className="min-w-0 text-sm">
                  <p className="font-medium text-foreground">
                    {editMigrado ? 'Cliente migrado' : 'Cliente nuevo'}
                  </p>
                  <p className="mt-0.5 text-muted-foreground">
                    {cliente.fecha_instalacion
                      ? 'Este cliente ya está instalado, así que la marca no cambia nada de lo que ya pasó: queda como etiqueta de dónde salió. Lo que le falte de caja, borne o equipo se registra con «Completar datos», en la pestaña Equipos.'
                      : editMigrado
                        ? 'El técnico podrá cerrar la instalación sin caja NAP, borne, equipo ni fotos — de un cliente que ya estaba conectado no existen esos datos.'
                        : 'La instalación exigirá caja NAP, borne, equipo y fotos, como debe ser para todo cliente nuevo.'}
                  </p>
                </div>
              </div>
            </FormField>

            <FormField label="Notas" htmlFor="editNotas" wide>
              <Textarea
                id="editNotas"
                value={editNotas}
                onChange={(e) => setEditNotas(e.target.value)}
                rows={3}
              />
            </FormField>
          </FormSection>

          {/* Las fechas, solo para el administrador. Existen sobre todo para
              migrar: los datos vienen copiados del sistema viejo y ahi se
              cometen erratas. El servidor vuelve a comprobar el rol. */}
          {puedeAprobar && (
            <FormSection title="Fechas del servicio" icon="tabler:calendar-event">
              <FormField
                label="Fecha de instalación"
                htmlFor="editFechaInstalacion"
                hint="El día que se tendió el cable."
              >
                <Input
                  id="editFechaInstalacion"
                  type="date"
                  value={editFechaInstalacion}
                  onChange={(e) => setEditFechaInstalacion(e.target.value)}
                />
              </FormField>

              <FormField
                label="Fecha de activación"
                htmlFor="editFechaActivacion"
                aviso={
                  <>
                    <b>De aquí sale el día de pago.</b> Si la cambias y no tocas
                    el vencimiento, el sistema lo recalcula al día nuevo. Del 26
                    en adelante el cliente pasa a pagar el 1.
                  </>
                }
              >
                <Input
                  id="editFechaActivacion"
                  type="date"
                  value={editFechaActivacion}
                  onChange={(e) => setEditFechaActivacion(e.target.value)}
                />
              </FormField>

              <FormField
                label="Próximo vencimiento"
                htmlFor="editFechaVencimiento"
                wide
                aviso={
                  <>
                    Es la fecha que decide <b>cuándo se le cobra y cuándo se le
                    corta</b> — el corte automático salta 3 días después. En un
                    cliente migrado, pon la que traía del sistema viejo.
                  </>
                }
              >
                <Input
                  id="editFechaVencimiento"
                  type="date"
                  value={editFechaVencimiento}
                  onChange={(e) => setEditFechaVencimiento(e.target.value)}
                />
              </FormField>

              <div className="md:col-span-2">
                <FormCallout tone="info" className="px-3 py-2 text-xs">
                  Cada cambio de fecha queda escrito en el historial de este
                  cliente, con tu nombre y de qué fecha a cuál.
                </FormCallout>
              </div>
            </FormSection>
          )}

          {editError && (
            <div className="md:col-span-2">
              <FormCallout tone="error">{editError}</FormCallout>
            </div>
          )}
        </FormGrid>
      </FormDialog>

      {/* Pausa temporal */}
      <ConfirmDialog
        open={cortarOpen}
        onOpenChange={setCortarOpen}
        title="¿Cortar el servicio?"
        description={`${cliente.nombre}${cliente.zona ? `, de ${cliente.zona.nombre},` : ''} se quedará sin internet hasta que reactives su servicio.`}
        confirmText="Sí, cortar servicio"
        loadingText="Cortando…"
        cancelText="No, mantener activo"
        icon="tabler:plug-off"
        onConfirm={handleCortar}
      />

      <FormDialog
        open={pausarOpen}
        onOpenChange={setPausarOpen}
        title="Pausar servicio temporalmente"
        subtitle={cliente.nombre}
        icon="tabler:player-pause"
        tone="warning"
        size="md"
        footer={
          <FormActions
            onCancel={() => setPausarOpen(false)}
            submitLabel="Confirmar pausa"
            submitIcon="tabler:player-pause"
            onSubmit={handlePausar}
          />
        }
      >
        <FormField label="¿Por cuántos meses?" icon="tabler:calendar" htmlFor="mesesPausaDetalle">
          <Input
            id="mesesPausaDetalle"
            type="number"
            min={1}
            value={mesesPausa}
            onChange={(e) => setMesesPausa(e.target.value)}
          />
        </FormField>
      </FormDialog>

      {/* Registrar pago */}
      <FormDialog
        open={pagoDialogOpen}
        onOpenChange={setPagoDialogOpen}
        title={pagoCorteTemporal ? 'Marcar corte temporal' : 'Registrar pago'}
        subtitle={cliente.nombre}
        icon={pagoCorteTemporal ? 'tabler:plug-connected-x' : 'tabler:receipt-2'}
        tone={pagoCorteTemporal ? 'warning' : 'success'}
        size="lg"
        footer={
          <FormActions
            onCancel={() => setPagoDialogOpen(false)}
            submitLabel={pagoCorteTemporal ? 'Marcar corte temporal' : 'Registrar pago'}
            submitIcon={pagoCorteTemporal ? 'tabler:plug-connected-x' : 'tabler:receipt-2'}
            onSubmit={handleRegistrarPago}
            submitting={guardandoPago}
          />
        }
      >
        <FormGrid>
          {/* El mes en que el servicio estuvo cortado se deja anotado con un
              pago de S/ 0. Va arriba porque cambia el resto del formulario:
              un corte temporal no lleva importe ni forma de pago. */}
          <FormSection title="Qué se registra" icon="tabler:help-circle">
            <FormField label="Tipo de registro" htmlFor="pagoCorteTemporal" wide>
              <div className="flex items-start gap-3 rounded-lg border border-border bg-muted/40 p-3">
                <Switch
                  id="pagoCorteTemporal"
                  checked={pagoCorteTemporal}
                  onCheckedChange={setPagoCorteTemporal}
                />
                <div className="min-w-0 text-sm">
                  <p className="font-medium text-foreground">
                    {pagoCorteTemporal
                      ? 'Corte temporal — no se cobra nada'
                      : 'Pago normal'}
                  </p>
                  <p className="mt-0.5 text-muted-foreground">
                    {pagoCorteTemporal
                      ? 'El mes queda marcado en amarillo en el calendario. No reactiva al cliente ni mueve su fecha de vencimiento.'
                      : 'Actívalo si este mes el cliente estuvo cortado y no hay nada que cobrar.'}
                  </p>
                </div>
              </div>
            </FormField>
          </FormSection>

          <FormSection
            title={pagoCorteTemporal ? 'Mes cortado' : 'Meses a pagar'}
            icon="tabler:calendar-dollar"
          >
            <FormField
              label={pagoCorteTemporal ? 'Mes en que estuvo cortado' : 'Mes que paga'}
              htmlFor="pagoMes"
              wide
              hint={
                pagoCorteTemporal
                  ? 'Un corte temporal se anota de un mes por vez.'
                  : 'Desde este mes se arma el cobro.'
              }
            >
              <Input
                id="pagoMes"
                type="month"
                value={pagoMes}
                onChange={(e) => setPagoMes(e.target.value)}
              />
            </FormField>

            {/* El carrito reparte un importe entre varios meses, así que no
                tiene sentido cuando no hay importe. */}
            {!pagoCorteTemporal && (
              <FormField
                label={pagoMesesNum === 1 ? 'Mes en el cobro' : `Meses en el cobro (${pagoMesesNum})`}
                icon="tabler:shopping-cart"
                wide
              >
                <CarritoMeses
                  mesInicio={pagoMes}
                  meses={pagoMesesNum}
                  onChange={cambiarPagoMeses}
                  cuota={pagoCuota}
                />
              </FormField>
            )}
          </FormSection>

          {/* Un corte temporal va siempre con S/ 0: no hay importe que
              pedir ni descuento que aplicar. */}
          {!pagoCorteTemporal && (
          <FormSection title="Importe" icon="tabler:cash">
            <FormField
              label="Subtotal (S/)"
              htmlFor="pagoSubtotal"
              hint={pagoMesesNum > 1 ? `${pagoMesesNum} × S/ ${pagoCuota.toFixed(2)}` : undefined}
            >
              <Input
                id="pagoSubtotal"
                type="number"
                step="0.01"
                min={0}
                value={pagoSubtotal}
                onChange={(e) => setPagoSubtotal(e.target.value)}
              />
            </FormField>

            <FormField
              label="Descuento (S/)"
              htmlFor="pagoDescuento"
              hint="Déjalo en 0 si no le haces rebaja."
            >
              <Input
                id="pagoDescuento"
                type="number"
                step="0.01"
                min={0}
                value={pagoDescuento}
                onChange={(e) => setPagoDescuento(e.target.value)}
              />
            </FormField>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ld bg-card px-4 py-3 md:col-span-2">
              <span className="text-sm font-medium">Total a pagar</span>
              <span
                className={`text-xl font-bold tabular-nums ${pagoTotal > 0 ? 'text-success-text' : 'text-error-text'}`}
              >
                S/ {pagoTotal.toFixed(2)}
              </span>
            </div>
          </FormSection>
          )}

          <FormSection
            title={pagoCorteTemporal ? 'Cuándo se anota' : 'Forma de pago'}
            icon={pagoCorteTemporal ? 'tabler:calendar-event' : 'tabler:credit-card'}
          >
            <FormField
              label={pagoCorteTemporal ? 'Fecha en que se anota' : 'Fecha de pago'}
              htmlFor="pagoFecha"
              wide={pagoCorteTemporal}
            >
              <Input
                id="pagoFecha"
                type="date"
                value={pagoFecha}
                onChange={(e) => setPagoFecha(e.target.value)}
              />
            </FormField>
            {!pagoCorteTemporal && (
            <FormField label="Método de pago">
              <FieldIcon icon="tabler:credit-card">
                <Select value={pagoMetodo} onValueChange={setPagoMetodo}>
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
            )}

            {!pagoCorteTemporal && (
            <FormField
              label="Número de operación"
              htmlFor="pagoNumeroOperacion"
              wide
              hint={
                pagoMetodo !== 'efectivo' && !pagoNumeroOperacion
                  ? 'Recomendado para Yape/Plin/transferencia/depósito — evita registrar el mismo comprobante dos veces.'
                  : undefined
              }
            >
              <FieldIcon icon="tabler:hash">
                <Input
                  id="pagoNumeroOperacion"
                  value={pagoNumeroOperacion}
                  onChange={(e) => setPagoNumeroOperacion(e.target.value.toUpperCase())}
                />
              </FieldIcon>
            </FormField>
            )}
          </FormSection>

          {pagoError && (
            <div className="md:col-span-2">
              <FormCallout tone="error">{pagoError}</FormCallout>
            </div>
          )}
        </FormGrid>
      </FormDialog>

      {/* Visor de foto en grande */}
      <FormDialog
        open={!!fotoAbierta}
        onOpenChange={(o) => !o && setFotoAbierta(null)}
        title={fotoAbierta?.descripcion ?? 'Foto'}
        subtitle={
          fotoAbierta ? new Date(fotoAbierta.creado_en).toLocaleString('es-PE') : undefined
        }
        icon="tabler:photo"
        tone="primary"
        size="xl"
        footer={
          // Solo el admin: el servidor no se lo permite a nadie mas, y un
          // boton que siempre falla es peor que no tenerlo.
          puedeAprobar ? (
            <div className="flex w-full items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">
                Al eliminarla se borra también el archivo. No se puede deshacer.
              </p>
              <Button
                variant="lighterror"
                className="shrink-0 rounded-md"
                onClick={handleBorrarFoto}
                disabled={borrandoFoto}
              >
                <Icon icon="tabler:trash" height={16} className="mr-1" />
                {borrandoFoto ? 'Eliminando…' : 'Eliminar foto'}
              </Button>
            </div>
          ) : undefined
        }
      >
        {fotoAbierta && (
          <img
            src={fotoAbierta.blobUrl}
            alt={fotoAbierta.descripcion ?? 'Foto del cliente'}
            className="w-full rounded-xl"
          />
        )}
      </FormDialog>

      <FormDialog
        open={!!comprobanteAbierto}
        onOpenChange={(o) => {
          if (!o) {
            if (comprobanteAbierto) URL.revokeObjectURL(comprobanteAbierto.url);
            setComprobanteAbierto(null);
          }
        }}
        title={`Voucher — ${comprobanteAbierto?.pago.mes_pagado ?? ''}`}
        subtitle="Comprobante cargado por el cliente"
        icon="tabler:receipt"
        tone="success"
        size="md"
      >
        {comprobanteAbierto && (
          <img
            src={comprobanteAbierto.url}
            alt="Comprobante de pago"
            className="max-h-[60vh] w-full rounded-xl object-contain"
          />
        )}
      </FormDialog>

      <ReciboDialog pagoId={reciboAbierto} onOpenChange={(o) => !o && setReciboAbierto(null)} />

      <ConfirmDialog
        open={!!borrandoPago}
        onOpenChange={(v) => !v && setBorrandoPago(null)}
        title="Eliminar pago"
        description={
          borrandoPago
            ? `¿Eliminar el pago de ${soles(borrandoPago.monto)} del mes ${borrandoPago.mes_pagado}? `
              + 'Esto no se puede deshacer. La fecha de vencimiento se recalcula sola según los '
              + 'pagos que queden.'
            : undefined
        }
        onConfirm={handleBorrarPago}
      />
    </div>
  );
};

export default ClienteDetail;
