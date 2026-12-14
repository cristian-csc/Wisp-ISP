import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Icon } from '@iconify/react';
import CardBox from 'src/components/shared/CardBox';
import SectionCard from 'src/components/shared/SectionCard';
import StatCard from 'src/components/shared/StatCard';
import { Badge } from 'src/components/ui/badge';
import { Button } from 'src/components/ui/button';
import { Textarea } from 'src/components/ui/textarea';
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
  FieldIcon,
  FormActions,
  FormCallout,
  FormDialog,
  FormField,
  FormGrid,
  FormSection,
} from 'src/components/shared/form';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from 'src/components/ui/tooltip';
import ClienteSearchInput from 'src/components/apps/pagos/ClienteSearchInput';
import { getZona, listTecnicosZona, type Zona, type Tecnico } from 'src/lib/zonas';
import { listCajasNap, type CajaNap } from 'src/lib/cajasnap';
import { listUsuarios } from 'src/lib/usuarios';
import { listOnus, type Onu } from 'src/lib/onus';
import { listEvidenciasAveria, getEvidenciaBlobUrl, eliminarEvidencia, type Evidencia } from 'src/lib/evidencias';
import { useCurrentUser } from 'src/lib/useCurrentUser';
import { useRefrescoAlVolver } from 'src/lib/useRefrescoAlVolver';
import type { Usuario } from 'src/lib/api';
import type { ClienteListItem } from 'src/lib/clientes';
import {
  listAverias,
  createAveria,
  asignarAveria,
  iniciarAveria,
  resolverAveria,
  editarAveria,
  eliminarAveria,
  type Averia,
} from 'src/lib/averias';

const ESTADO_LABEL: Record<Averia['estado'], string> = {
  pendiente: 'Pendiente',
  asignada: 'Asignada',
  en_proceso: 'En atención',
  resuelta: 'Resuelta',
};

const ESTADO_BADGE: Record<Averia['estado'], string> = {
  pendiente: 'bg-lightwarning text-warning-text',
  asignada: 'bg-lightinfo text-info-text',
  en_proceso: 'bg-lightsecondary text-secondary',
  resuelta: 'bg-lightsuccess text-success-text',
};

const MOTIVOS_CLIENTE = ['Cambio de router', 'Conectores', 'Cable drop', 'Patchcord', 'Cambio de roseta'];
const MOTIVOS_PLANTA = ['Sin potencia óptica', 'Caja dañada', 'Corte de troncal'];

type FiltroTipo = 'todas' | 'cliente' | 'planta';
type FiltroEstado = 'todas' | 'pendiente' | 'en_proceso' | 'resuelta';
type Orden = 'reciente' | 'antigua';

const esActiva = (a: Averia) => a.estado !== 'resuelta';

/** Un dato del detalle. Si no hay valor, se dice — no se esconde la fila:
 *  saber que la potencia NO se midió también es información. */
function Dato({ etiqueta, valor }: { etiqueta: string; valor: string | null }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {etiqueta}
      </p>
      <p className="mt-0.5 truncate text-sm text-foreground">
        {valor ?? <span className="text-muted-foreground">Sin registrar</span>}
      </p>
    </div>
  );
}

function fechaHora(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-PE', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

function ChipsMotivo({ opciones, onPick }: { opciones: string[]; onPick: (texto: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2 mb-2">
      {opciones.map((m) => (
        <button
          key={m}
          type="button"
          className="text-xs rounded-full border border-ld px-3 py-1 hover:bg-primary/5 hover:border-primary"
          onClick={() => onPick(m)}
        >
          {m}
        </button>
      ))}
    </div>
  );
}

type EvidenciaConUrl = Evidencia & { blobUrl: string };

const AveriaZonaDetail = () => {
  const navigate = useNavigate();
  const { zonaId } = useParams();
  const zid = Number(zonaId);
  const { user } = useCurrentUser();
  const puedeAsignar = user?.rol === 'admin';
  const puedeOperar = puedeAsignar || user?.rol === 'tecnico';
  const puedeReportarPlanta = user?.rol !== 'atencion_cliente';
  const puedeEliminar = user?.rol === 'admin';

  const [zona, setZona] = useState<Zona | null>(null);
  const [cajas, setCajas] = useState<CajaNap[]>([]);
  const [tecnicos, setTecnicos] = useState<Usuario[]>([]);
  // Técnicos responsables de ESTA zona (Red → Zonas). Son los que ya ven las
  // averías de la zona en su app automáticamente: aquí solo se muestran.
  const [tecnicosZona, setTecnicosZona] = useState<Tecnico[]>([]);
  const [averias, setAverias] = useState<Averia[]>([]);

  // Búsqueda y filtros de la tabla unificada.
  const [search, setSearch] = useState('');
  const [filtroTipo, setFiltroTipo] = useState<FiltroTipo>('todas');
  const [filtroEstado, setFiltroEstado] = useState<FiltroEstado>('todas');
  const [orden, setOrden] = useState<Orden>('reciente');

  const [openCliente, setOpenCliente] = useState(false);
  const [clienteSel, setClienteSel] = useState<ClienteListItem | null>(null);
  const [motivoCliente, setMotivoCliente] = useState('');
  const [errorCliente, setErrorCliente] = useState<string | null>(null);

  const [openPlanta, setOpenPlanta] = useState(false);
  const [cajaSel, setCajaSel] = useState('');
  const [motivoPlanta, setMotivoPlanta] = useState('');
  const [errorPlanta, setErrorPlanta] = useState<string | null>(null);

  const [asignando, setAsignando] = useState<Averia | null>(null);
  const [tecnicoSel, setTecnicoSel] = useState('');

  const [resolviendo, setResolviendo] = useState<Averia | null>(null);
  const [diagnostico, setDiagnostico] = useState('');
  const [potencia, setPotencia] = useState('');
  const [cambiarOnu, setCambiarOnu] = useState(false);
  const [onuViejaId, setOnuViejaId] = useState('');
  const [onuNuevaId, setOnuNuevaId] = useState('');
  const [onusViejas, setOnusViejas] = useState<Onu[]>([]);
  const [onusNuevas, setOnusNuevas] = useState<Onu[]>([]);

  const [viendoEvidencias, setViendoEvidencias] = useState<Averia | null>(null);
  const [evidencias, setEvidencias] = useState<EvidenciaConUrl[]>([]);

  const [editando, setEditando] = useState<Averia | null>(null);
  const [motivoEditado, setMotivoEditado] = useState('');

  const [eliminando, setEliminando] = useState<Averia | null>(null);

  async function reload() {
    setAverias(await listAverias({ zona_id: zid }));
  }

  useEffect(() => {
    getZona(zid).then(setZona);
    listCajasNap(zid).then(setCajas);
    listUsuarios().then((all) => setTecnicos(all.filter((u) => u.rol === 'tecnico'))).catch(() => setTecnicos([]));
    listTecnicosZona(zid).then(setTecnicosZona).catch(() => setTecnicosZona([]));
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zid]);

  // El técnico abre y cierra averías desde el móvil: al volver a esta ventana
  // conviene traer lo que haya pasado mientras.
  useRefrescoAlVolver(reload);

  // ── Indicadores (de los estados reales, sobre toda la zona) ──────────────
  const activas = averias.filter(esActiva).length;
  const totalClientes = averias.filter((a) => a.cliente_id).length;
  const totalPlanta = averias.filter((a) => a.caja_nap_id).length;
  const enProceso = averias.filter((a) => a.estado === 'en_proceso').length;
  const pendientes = averias.filter((a) => a.estado === 'pendiente' || a.estado === 'asignada').length;
  const resueltas = averias.filter((a) => a.estado === 'resuelta').length;

  // ── Nombre del técnico responsable que se muestra en cada fila ───────────
  const nombresZona = tecnicosZona.map((t) => t.nombre).join(', ');
  function responsableDe(a: Averia): string | null {
    // Si ya hay alguien atendiéndola (la tomó o fue reasignada), ese manda.
    if (a.tecnico_asignado) return a.tecnico_asignado.nombre;
    // Si no, el/los responsable(s) de la zona, que ya la ven en su app.
    return nombresZona || null;
  }

  // ── Lista filtrada y ordenada ────────────────────────────────────────────
  const averiasFiltradas = useMemo(() => {
    const q = search.trim().toLowerCase();
    let lista = averias.filter((a) => {
      if (filtroTipo === 'cliente' && !a.cliente_id) return false;
      if (filtroTipo === 'planta' && !a.caja_nap_id) return false;
      if (filtroEstado === 'pendiente' && !(a.estado === 'pendiente' || a.estado === 'asignada')) return false;
      if (filtroEstado === 'en_proceso' && a.estado !== 'en_proceso') return false;
      if (filtroEstado === 'resuelta' && a.estado !== 'resuelta') return false;
      if (q) {
        const texto = [
          a.cliente?.nombre,
          a.caja_nap?.codigo,
          a.motivo_reportado,
        ].filter(Boolean).join(' ').toLowerCase();
        if (!texto.includes(q)) return false;
      }
      return true;
    });
    lista = [...lista].sort((x, y) => {
      // Las activas primero siempre; dentro de cada grupo, por fecha.
      if (esActiva(x) !== esActiva(y)) return esActiva(x) ? -1 : 1;
      const fx = new Date(x.fecha_reporte).getTime();
      const fy = new Date(y.fecha_reporte).getTime();
      return orden === 'reciente' ? fy - fx : fx - fy;
    });
    return lista;
  }, [averias, search, filtroTipo, filtroEstado, orden, nombresZona]);

  // Movimientos recientes para el panel lateral — son las averías reales de la
  // zona ordenadas por fecha, no un historial aparte inventado.
  const recientes = useMemo(
    () => [...averias]
      .sort((a, b) => new Date(b.fecha_reporte).getTime() - new Date(a.fecha_reporte).getTime())
      .slice(0, 5),
    [averias],
  );

  async function handleCrearCliente(e: FormEvent) {
    e.preventDefault();
    setErrorCliente(null);
    if (!clienteSel) {
      setErrorCliente('Busca y selecciona un cliente.');
      return;
    }
    try {
      await createAveria({ cliente_id: clienteSel.id, motivo_reportado: motivoCliente });
      setOpenCliente(false);
      setClienteSel(null);
      setMotivoCliente('');
      reload();
    } catch (err: any) {
      setErrorCliente(err?.response?.data?.detail ?? 'No se pudo registrar la avería');
    }
  }

  async function handleCrearPlanta(e: FormEvent) {
    e.preventDefault();
    setErrorPlanta(null);
    if (!cajaSel) {
      setErrorPlanta('Selecciona una caja NAP.');
      return;
    }
    try {
      await createAveria({ caja_nap_id: Number(cajaSel), motivo_reportado: motivoPlanta });
      setOpenPlanta(false);
      setCajaSel('');
      setMotivoPlanta('');
      reload();
    } catch (err: any) {
      setErrorPlanta(err?.response?.data?.detail ?? 'No se pudo registrar la avería');
    }
  }

  async function handleAsignar() {
    if (!asignando || !tecnicoSel) return;
    await asignarAveria(asignando.id, Number(tecnicoSel));
    setAsignando(null);
    setTecnicoSel('');
    reload();
  }

  function abrirReasignar(a: Averia) {
    setAsignando(a);
    // Preselecciona quien la atiende ahora, para que reasignar sea un cambio
    // consciente y no partir de vacío.
    setTecnicoSel(a.tecnico_asignado_id ? String(a.tecnico_asignado_id) : '');
  }

  async function handleIniciar(a: Averia) {
    await iniciarAveria(a.id);
    reload();
  }

  async function abrirResolver(a: Averia) {
    setResolviendo(a);
    setDiagnostico('');
    setPotencia('');
    setCambiarOnu(false);
    setOnuViejaId('');
    setOnuNuevaId('');
    if (a.cliente_id) {
      const [viejas, nuevas] = await Promise.all([
        listOnus({ estado: 'instalado', cliente_id: a.cliente_id }),
        a.tecnico_asignado_id ? listOnus({ estado: 'asignado_tecnico', tecnico_id: a.tecnico_asignado_id }) : Promise.resolve([]),
      ]);
      setOnusViejas(viejas);
      setOnusNuevas(nuevas);
    }
  }

  async function handleResolver() {
    if (!resolviendo) return;
    await resolverAveria(resolviendo.id, {
      diagnostico_solucion: diagnostico,
      potencia_optica_dbm: potencia ? Number(potencia) : undefined,
      onu_reemplazada_id: cambiarOnu && onuViejaId ? Number(onuViejaId) : undefined,
      onu_nueva_id: cambiarOnu && onuNuevaId ? Number(onuNuevaId) : undefined,
    });
    setResolviendo(null);
    reload();
  }

  async function abrirEvidencias(a: Averia) {
    setViendoEvidencias(a);
    const lista = await listEvidenciasAveria(a.id);
    const conUrl = await Promise.all(
      lista.map(async (ev) => ({ ...ev, blobUrl: await getEvidenciaBlobUrl(ev.id) })),
    );
    setEvidencias(conUrl);
  }

  function cerrarEvidencias() {
    evidencias.forEach((e) => URL.revokeObjectURL(e.blobUrl));
    setEvidencias([]);
    setViendoEvidencias(null);
  }

  async function handleEliminarEvidencia(evidenciaId: number) {
    await eliminarEvidencia(evidenciaId);
    setEvidencias((prev) => {
      const borrada = prev.find((e) => e.id === evidenciaId);
      if (borrada) URL.revokeObjectURL(borrada.blobUrl);
      return prev.filter((e) => e.id !== evidenciaId);
    });
  }

  function abrirEditar(a: Averia) {
    setEditando(a);
    setMotivoEditado(a.motivo_reportado);
  }

  async function handleEditar() {
    if (!editando) return;
    await editarAveria(editando.id, motivoEditado);
    setEditando(null);
    reload();
  }

  async function handleEliminar() {
    if (!eliminando) return;
    await eliminarAveria(eliminando.id);
    setEliminando(null);
    reload();
  }

  function AccionesRow({ a }: { a: Averia }) {
    return (
      <TooltipProvider>
        <div className="flex justify-end gap-1">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" onClick={() => abrirEvidencias(a)}>
                <Icon icon="tabler:file-description" height={18} />
              </Button>
            </TooltipTrigger>
            <TooltipContent><p>Ver detalle</p></TooltipContent>
          </Tooltip>
          {/* Una avería sin dueño se la queda el técnico que la empieza, sin
              pasar por una asignación previa del administrador. */}
          {(a.estado === 'pendiente' || a.estado === 'asignada') && puedeOperar && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" onClick={() => handleIniciar(a)}>
                  <Icon icon="tabler:player-play" height={18} />
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                <p>{a.estado === 'pendiente' ? 'Tomar y atender' : 'Iniciar atención'}</p>
              </TooltipContent>
            </Tooltip>
          )}
          {a.estado !== 'resuelta' && a.estado !== 'pendiente' && puedeOperar && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" onClick={() => abrirResolver(a)}>
                  <Icon icon="tabler:check" height={18} className="text-success" />
                </Button>
              </TooltipTrigger>
              <TooltipContent><p>Resolver</p></TooltipContent>
            </Tooltip>
          )}
          {/* Reasignar es excepcional: enviar a otro técnico cuando el de la
              zona no puede. No cambia los responsables de la zona. */}
          {(a.estado === 'pendiente' || a.estado === 'asignada') && puedeAsignar && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" onClick={() => abrirReasignar(a)}>
                  <Icon icon="tabler:user-share" height={18} />
                </Button>
              </TooltipTrigger>
              <TooltipContent><p>Reasignar / Solicitar apoyo</p></TooltipContent>
            </Tooltip>
          )}
          {a.estado !== 'resuelta' && puedeAsignar && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" onClick={() => abrirEditar(a)}>
                  <Icon icon="tabler:pencil" height={18} />
                </Button>
              </TooltipTrigger>
              <TooltipContent><p>Corregir motivo</p></TooltipContent>
            </Tooltip>
          )}
          {puedeEliminar && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" onClick={() => setEliminando(a)}>
                  <Icon icon="tabler:trash" height={18} className="text-error" />
                </Button>
              </TooltipTrigger>
              <TooltipContent><p>Eliminar</p></TooltipContent>
            </Tooltip>
          )}
        </div>
      </TooltipProvider>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Cabecera con ruta de navegación */}
      <div className="flex items-center gap-3 flex-wrap">
        <Button variant="ghost" size="icon" onClick={() => navigate('/averias')}>
          <Icon icon="tabler:arrow-left" height={20} />
        </Button>
        <div className="min-w-0">
          <nav className="flex items-center gap-1 text-xs text-muted-foreground">
            <button type="button" className="hover:text-foreground" onClick={() => navigate('/averias')}>Averías</button>
            <Icon icon="tabler:chevron-right" height={13} />
            <span className="truncate text-foreground">{zona?.nombre ?? '…'}</span>
          </nav>
          <h1 className="text-2xl truncate">{zona?.nombre ?? 'Cargando…'}</h1>
          <p className="text-sm text-muted-foreground">Gestión de averías de esta zona</p>
        </div>
        <div className="ml-auto flex flex-wrap justify-end gap-2">
          {puedeReportarPlanta && (
            <Button variant="outline" onClick={() => setOpenPlanta(true)}>
              <Icon icon="tabler:antenna" height={16} className="mr-1" />
              Nueva avería de planta externa
            </Button>
          )}
          <Button onClick={() => setOpenCliente(true)}>
            <Icon icon="tabler:user-exclamation" height={16} className="mr-1" />
            Nueva avería de cliente
          </Button>
        </div>
      </div>

      {/* Indicadores */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5">
        <StatCard icono="tabler:alert-triangle" etiqueta="Activas" valor={activas} />
        <StatCard icono="tabler:user" etiqueta="De clientes" valor={totalClientes} />
        <StatCard icono="tabler:antenna" etiqueta="De planta externa" valor={totalPlanta} />
        <StatCard icono="tabler:progress" etiqueta="En proceso" valor={enProceso} />
        <StatCard icono="tabler:circle-check" etiqueta="Resueltas" valor={resueltas} />
      </div>

      {/* Buscador y filtros */}
      <CardBox className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[12rem] flex-1">
            <Icon
              icon="tabler:search"
              height={18}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="text"
              className="pl-10"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por cliente, caja NAP o motivo…"
            />
          </div>
          <Select value={filtroTipo} onValueChange={(v) => setFiltroTipo(v as FiltroTipo)}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todas">Todas</SelectItem>
              <SelectItem value="cliente">Clientes</SelectItem>
              <SelectItem value="planta">Planta externa</SelectItem>
            </SelectContent>
          </Select>
          <Select value={filtroEstado} onValueChange={(v) => setFiltroEstado(v as FiltroEstado)}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todas">Todos los estados</SelectItem>
              <SelectItem value="pendiente">Pendientes</SelectItem>
              <SelectItem value="en_proceso">En proceso</SelectItem>
              <SelectItem value="resuelta">Resueltas</SelectItem>
            </SelectContent>
          </Select>
          <Select value={orden} onValueChange={(v) => setOrden(v as Orden)}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="reciente">Más recientes</SelectItem>
              <SelectItem value="antigua">Más antiguas</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </CardBox>

      {/* Tabla unificada + panel de resumen */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <SectionCard
            titulo="Averías de la zona"
            icono="tabler:list-check"
            descripcion={`${averiasFiltradas.length} de ${averias.length} registros`}
            sinRelleno
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12">#</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Cliente / Caja NAP</TableHead>
                  <TableHead>Motivo</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>Reportada</TableHead>
                  <TableHead>Técnico responsable</TableHead>
                  <TableHead className="text-end">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {averiasFiltradas.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
                      {averias.length === 0
                        ? 'Esta zona no tiene averías registradas.'
                        : 'Ninguna avería coincide con los filtros.'}
                    </TableCell>
                  </TableRow>
                )}
                {averiasFiltradas.map((a) => {
                  const responsable = responsableDe(a);
                  return (
                    <TableRow key={a.id}>
                      <TableCell className="text-xs text-muted-foreground">#{a.id}</TableCell>
                      <TableCell>
                        {a.cliente_id ? (
                          <Badge className="rounded-md bg-lightinfo text-info-text">Cliente</Badge>
                        ) : (
                          <Badge className="rounded-md bg-lightsecondary text-secondary">Planta</Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        {a.cliente_id ? (
                          <button
                            type="button"
                            className="text-sm text-primary hover:underline"
                            onClick={() => navigate(`/clientes/${a.cliente_id}`)}
                          >
                            {a.cliente?.nombre ?? `#${a.cliente_id}`}
                          </button>
                        ) : (
                          <span className="text-sm font-medium">{a.caja_nap?.codigo ?? `#${a.caja_nap_id}`}</span>
                        )}
                      </TableCell>
                      <TableCell className="max-w-xs truncate text-sm">{a.motivo_reportado}</TableCell>
                      <TableCell><Badge className={`${ESTADO_BADGE[a.estado]} rounded-md`}>{ESTADO_LABEL[a.estado]}</Badge></TableCell>
                      <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                        {new Date(a.fecha_reporte).toLocaleDateString('es-PE')}
                      </TableCell>
                      <TableCell className="text-sm">
                        {responsable ?? (
                          <span className="text-xs italic text-muted-foreground">Sin responsable configurado</span>
                        )}
                      </TableCell>
                      <TableCell className="text-end"><AccionesRow a={a} /></TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </SectionCard>
        </div>

        {/* Panel de resumen de la zona */}
        <div className="flex flex-col gap-6">
          <SectionCard titulo="Resumen de la zona" icono="tabler:chart-donut">
            <div className="flex flex-col gap-3">
              <ResumenFila etiqueta="Pendientes" valor={pendientes} color="bg-warning" />
              <ResumenFila etiqueta="En proceso" valor={enProceso} color="bg-secondary" />
              <ResumenFila etiqueta="Resueltas" valor={resueltas} color="bg-success" />
              <div className="mt-1 flex items-center justify-between border-t border-ld pt-3 text-sm">
                <span className="text-muted-foreground">Total de registros</span>
                <span className="font-semibold">{averias.length}</span>
              </div>
            </div>
          </SectionCard>

          <SectionCard titulo="Técnicos de la zona" icono="tabler:users">
            {tecnicosZona.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Sin responsable configurado. Asígnalo en Red → Zonas.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {tecnicosZona.map((t) => (
                  <div key={t.id} className="flex items-center gap-2 text-sm">
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-lightprimary">
                      <Icon icon="tabler:user" height={14} className="text-primary" />
                    </span>
                    <span className="truncate">{t.nombre}</span>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>

          <SectionCard titulo="Actividad reciente" icono="tabler:history">
            {recientes.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sin movimientos todavía.</p>
            ) : (
              <div className="flex flex-col gap-3">
                {recientes.map((a) => (
                  <div key={a.id} className="flex items-start gap-2.5">
                    <span className={`mt-1.5 size-2 shrink-0 rounded-full ${a.estado === 'resuelta' ? 'bg-success' : esActiva(a) ? 'bg-warning' : 'bg-muted'}`} />
                    <div className="min-w-0">
                      <p className="truncate text-sm">
                        {a.cliente?.nombre ?? (a.caja_nap ? `Caja ${a.caja_nap.codigo}` : 'Planta externa')}
                        <span className="text-muted-foreground"> · {ESTADO_LABEL[a.estado]}</span>
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {a.motivo_reportado} — {new Date(a.fecha_reporte).toLocaleDateString('es-PE')}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>
        </div>
      </div>

      {/* Reportar avería de cliente */}
      <FormDialog
        open={openCliente}
        onOpenChange={setOpenCliente}
        title="Avería de cliente"
        subtitle="Reporta una falla en el servicio de un cliente"
        icon="tabler:alert-triangle"
        tone="warning"
        size="md"
        footer={
          <FormActions
            onCancel={() => setOpenCliente(false)}
            submitLabel="Guardar"
            submitForm="averia-cliente-form"
          />
        }
      >
        <form id="averia-cliente-form" onSubmit={handleCrearCliente} className="flex flex-col gap-5">
          <FormField label="Cliente" icon="tabler:user" required>
            <ClienteSearchInput
              value={clienteSel}
              onChange={setClienteSel}
              placeholder="Buscar por nombre o DNI…"
            />
          </FormField>

          <FormField label="Motivo reportado" icon="tabler:message-2" required>
            <ChipsMotivo
              opciones={MOTIVOS_CLIENTE}
              onPick={(m) => setMotivoCliente((prev) => (prev ? `${prev}, ${m}` : m))}
            />
            <Textarea
              value={motivoCliente}
              onChange={(e) => setMotivoCliente(e.target.value)}
              required
            />
          </FormField>

          {errorCliente && <FormCallout tone="error">{errorCliente}</FormCallout>}
        </form>
      </FormDialog>

      {/* Reportar avería de planta externa */}
      <FormDialog
        open={openPlanta}
        onOpenChange={setOpenPlanta}
        title="Avería de planta externa"
        subtitle="Falla en una caja NAP o en el tendido"
        icon="tabler:box"
        tone="warning"
        size="md"
        footer={
          <FormActions
            onCancel={() => setOpenPlanta(false)}
            submitLabel="Guardar"
            submitForm="averia-planta-form"
          />
        }
      >
        <form id="averia-planta-form" onSubmit={handleCrearPlanta} className="flex flex-col gap-5">
          <FormField label="Caja NAP" icon="tabler:box" required>
            <FieldIcon icon="tabler:box">
              <Select value={cajaSel} onValueChange={setCajaSel}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Selecciona una caja NAP" />
                </SelectTrigger>
                <SelectContent>
                  {cajas.map((c) => (
                    <SelectItem key={c.id} value={String(c.id)}>
                      {c.codigo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FieldIcon>
          </FormField>

          <FormField label="Motivo reportado" icon="tabler:message-2" required>
            <ChipsMotivo
              opciones={MOTIVOS_PLANTA}
              onPick={(m) => setMotivoPlanta((prev) => (prev ? `${prev}, ${m}` : m))}
            />
            <Textarea
              value={motivoPlanta}
              onChange={(e) => setMotivoPlanta(e.target.value)}
              required
            />
          </FormField>

          {errorPlanta && <FormCallout tone="error">{errorPlanta}</FormCallout>}
        </form>
      </FormDialog>

      {/* Reasignar / Solicitar apoyo */}
      <FormDialog
        open={!!asignando}
        onOpenChange={(o) => !o && setAsignando(null)}
        title="Reasignar / Solicitar apoyo"
        subtitle="Enviar esta avería a otro técnico"
        icon="tabler:user-share"
        tone="primary"
        size="md"
        footer={
          <FormActions
            onCancel={() => setAsignando(null)}
            submitLabel="Reasignar"
            submitIcon="tabler:user-check"
            onSubmit={handleAsignar}
            disabled={!tecnicoSel}
          />
        }
      >
        <div className="flex flex-col gap-4">
          <FormCallout>
            Reasignar afecta <span className="font-medium">solo esta avería</span>. No cambia los
            técnicos responsables de la zona.
          </FormCallout>
          <div className="grid gap-x-5 gap-y-3 sm:grid-cols-2">
            <Dato
              etiqueta="Responsable(s) de la zona"
              valor={nombresZona || null}
            />
            <Dato
              etiqueta="Atiende ahora"
              valor={asignando?.tecnico_asignado?.nombre ?? null}
            />
          </div>
          <FormField label="Enviar a" icon="tabler:tool">
            <FieldIcon icon="tabler:tool">
              <Select value={tecnicoSel} onValueChange={setTecnicoSel}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Selecciona un técnico" />
                </SelectTrigger>
                <SelectContent>
                  {tecnicos.map((t) => (
                    <SelectItem key={t.id} value={String(t.id)}>
                      {t.nombre}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FieldIcon>
          </FormField>
        </div>
      </FormDialog>

      {/* Resolver */}
      <FormDialog
        open={!!resolviendo}
        onOpenChange={(o) => !o && setResolviendo(null)}
        title="Resolver avería"
        subtitle="Qué se encontró y qué se hizo"
        icon="tabler:circle-check"
        tone="success"
        size="lg"
        footer={
          <FormActions
            onCancel={() => setResolviendo(null)}
            submitLabel="Marcar resuelta"
            submitIcon="tabler:circle-check"
            onSubmit={handleResolver}
            disabled={!diagnostico.trim()}
          />
        }
      >
        <div className="flex flex-col gap-5">
          <FormCallout>
            Motivo reportado:{' '}
            <span className="font-medium">{resolviendo?.motivo_reportado}</span>
          </FormCallout>

          <FormGrid>
            <FormField label="¿Qué se hizo realmente?" icon="tabler:clipboard-text" required wide>
              <Textarea
                placeholder="Puede ser distinto de lo reportado"
                value={diagnostico}
                onChange={(e) => setDiagnostico(e.target.value)}
              />
            </FormField>

            <FormField
              label="Potencia óptica medida (dBm, opcional)"
              icon="tabler:wave-sine"
              htmlFor="potenciaAveria"
              wide
            >
              <Input
                id="potenciaAveria"
                type="number"
                step="0.1"
                value={potencia}
                onChange={(e) => setPotencia(e.target.value)}
              />
            </FormField>

            {resolviendo?.cliente_id && (
              <div className="flex items-center justify-between gap-4 rounded-xl border border-ld bg-surface-2 px-4 py-3 md:col-span-2">
                <div>
                  <p className="text-sm font-medium">Se cambió la ONU</p>
                  <p className="text-xs text-muted-foreground">
                    La vieja queda dañada, la nueva sale del stock del técnico asignado.
                  </p>
                </div>
                <Switch checked={cambiarOnu} onCheckedChange={setCambiarOnu} />
              </div>
            )}

            {resolviendo?.cliente_id && cambiarOnu && (
              <FormSection title="Cambio de ONU" icon="tabler:device-nfc">
                <FormField label="ONU retirada (dañada)">
                  <FieldIcon icon="tabler:device-nfc-off">
                    <Select value={onuViejaId} onValueChange={setOnuViejaId}>
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Selecciona la ONU instalada" />
                      </SelectTrigger>
                      <SelectContent>
                        {onusViejas.map((o) => (
                          <SelectItem key={o.id} value={String(o.id)}>
                            {o.numero_serie}
                          </SelectItem>
                        ))}
                        {onusViejas.length === 0 && (
                          <div className="p-2 text-xs text-muted-foreground">
                            No hay ONU instalada registrada para este cliente
                          </div>
                        )}
                      </SelectContent>
                    </Select>
                  </FieldIcon>
                </FormField>
                <FormField label="ONU nueva (del stock del técnico)">
                  <FieldIcon icon="tabler:device-nfc">
                    <Select value={onuNuevaId} onValueChange={setOnuNuevaId}>
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Selecciona la ONU de reemplazo" />
                      </SelectTrigger>
                      <SelectContent>
                        {onusNuevas.map((o) => (
                          <SelectItem key={o.id} value={String(o.id)}>
                            {o.numero_serie}
                          </SelectItem>
                        ))}
                        {onusNuevas.length === 0 && (
                          <div className="p-2 text-xs text-muted-foreground">
                            El técnico no tiene ONUs disponibles
                          </div>
                        )}
                      </SelectContent>
                    </Select>
                  </FieldIcon>
                </FormField>
              </FormSection>
            )}
          </FormGrid>
        </div>
      </FormDialog>

      {/* Detalle de la avería.
          Antes esto enseñaba solo las fotos. Una foto prueba que el técnico
          estuvo ahí, pero no dice qué encontró, qué hizo ni con cuánta
          potencia la dejó — y todo eso ya se guardaba. Faltaba mostrarlo. */}
      <FormDialog
        open={!!viendoEvidencias}
        onOpenChange={(o) => !o && cerrarEvidencias()}
        title="Detalle de la avería"
        subtitle={viendoEvidencias?.cliente?.nombre
          ?? (viendoEvidencias?.caja_nap ? `Caja ${viendoEvidencias.caja_nap.codigo}` : 'Planta externa')}
        icon="tabler:file-description"
        tone="primary"
        size="xl"
      >
        {viendoEvidencias && (
          <div className="mb-5 flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${ESTADO_BADGE[viendoEvidencias.estado]}`}>
                {ESTADO_LABEL[viendoEvidencias.estado]}
              </span>
              {viendoEvidencias.tecnico_asignado && (
                <span className="text-xs text-muted-foreground">
                  Atendió <b className="text-foreground">{viendoEvidencias.tecnico_asignado.nombre}</b>
                </span>
              )}
            </div>

            <div className="rounded-lg border border-ld bg-surface-2 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Motivo reportado
              </p>
              <p className="mt-1 whitespace-pre-wrap text-sm text-foreground">
                {viendoEvidencias.motivo_reportado}
              </p>
            </div>

            {viendoEvidencias.diagnostico_solucion ? (
              <div className="rounded-lg border border-ld bg-lightsuccess/40 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-success-text">
                  Qué se hizo
                </p>
                <p className="mt-1 whitespace-pre-wrap text-sm text-foreground">
                  {viendoEvidencias.diagnostico_solucion}
                </p>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Todavía no se registra la solución: la avería sigue abierta.
              </p>
            )}

            <div className="grid gap-x-5 gap-y-3 sm:grid-cols-2">
              <Dato etiqueta="Reportada" valor={fechaHora(viendoEvidencias.fecha_reporte)} />
              <Dato etiqueta="Resuelta" valor={fechaHora(viendoEvidencias.fecha_atencion)} />
              <Dato
                etiqueta="Potencia óptica"
                valor={viendoEvidencias.potencia_optica_dbm != null
                  ? `${viendoEvidencias.potencia_optica_dbm} dBm`
                  : null}
              />
              {(viendoEvidencias.onu_reemplazada || viendoEvidencias.onu_nueva) && (
                <Dato
                  etiqueta="Cambio de equipo"
                  valor={`${viendoEvidencias.onu_reemplazada?.numero_serie ?? '—'} → ${viendoEvidencias.onu_nueva?.numero_serie ?? '—'}`}
                />
              )}
            </div>
          </div>
        )}

        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Evidencias
        </p>
        {evidencias.length === 0 && (
          <p className="py-2 text-sm text-muted-foreground">
            Sin fotos registradas para esta avería.
          </p>
        )}
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
          {evidencias.map((ev) => (
            <div key={ev.id} className="group relative">
              <img
                src={ev.blobUrl}
                alt={ev.descripcion ?? 'Evidencia'}
                className="h-32 w-full rounded-xl border border-ld object-cover"
              />
              <p className="mt-1 truncate text-xs text-muted-foreground">{ev.descripcion ?? '—'}</p>
              {puedeEliminar && (
                <Button
                  variant="lighterror"
                  size="icon"
                  className="absolute right-1 top-1 h-6 w-6"
                  onClick={() => handleEliminarEvidencia(ev.id)}
                >
                  <Icon icon="tabler:trash" height={13} />
                </Button>
              )}
            </div>
          ))}
        </div>
      </FormDialog>

      {/* Corregir motivo */}
      <FormDialog
        open={!!editando}
        onOpenChange={(o) => !o && setEditando(null)}
        title="Corregir motivo reportado"
        subtitle="Ajusta lo que se anotó al reportar"
        icon="tabler:edit"
        tone="primary"
        size="md"
        footer={
          <FormActions
            onCancel={() => setEditando(null)}
            submitLabel="Guardar"
            onSubmit={handleEditar}
            disabled={!motivoEditado.trim()}
          />
        }
      >
        <FormField label="Motivo reportado" icon="tabler:message-2" htmlFor="motivoEditado" required>
          <Textarea
            id="motivoEditado"
            value={motivoEditado}
            onChange={(e) => setMotivoEditado(e.target.value)}
          />
        </FormField>
      </FormDialog>

      {/* Eliminar avería */}
      <FormDialog
        open={!!eliminando}
        onOpenChange={(o) => !o && setEliminando(null)}
        title="Eliminar avería"
        subtitle="Esta acción no se puede deshacer"
        icon="tabler:trash"
        tone="error"
        size="md"
        footer={
          <FormActions
            onCancel={() => setEliminando(null)}
            submitLabel="Eliminar"
            submitIcon="tabler:trash"
            submitVariant="destructive"
            onSubmit={handleEliminar}
          />
        }
      >
        <FormCallout tone="error">
          Se eliminará el reporte y sus evidencias. Esta acción no se puede deshacer.
        </FormCallout>
      </FormDialog>
    </div>
  );
};

/** Fila del resumen: etiqueta, puntito de color y cantidad. */
function ResumenFila({ etiqueta, valor, color }: { etiqueta: string; valor: number; color: string }) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="flex items-center gap-2">
        <span className={`size-2.5 rounded-full ${color}`} />
        {etiqueta}
      </span>
      <span className="font-semibold">{valor}</span>
    </div>
  );
}

export default AveriaZonaDetail;
