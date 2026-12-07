import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Icon } from '@iconify/react';
import CardBox from 'src/components/shared/CardBox';
import SectionCard from 'src/components/shared/SectionCard';
import EmptyState from 'src/components/shared/EmptyState';
import Pagination from 'src/components/shared/Pagination';
import SearchInput from 'src/components/shared/SearchInput';
import StatusBadge from 'src/components/shared/StatusBadge';
import { Input } from 'src/components/ui/input';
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
import { listZonas, type Zona } from 'src/lib/zonas';
import { ROL_LABEL } from 'src/lib/permisos';
import BotonDescargarReporte from 'src/components/shared/BotonDescargarReporte';
import {
  getReporteCaja, getReporteMensualZonas,
  descargarReporteCaja, descargarReporteZonas,
  type ReporteCaja, type ReporteZona,
} from 'src/lib/pagos';

const MESES = [
  { value: '01', label: 'Enero' }, { value: '02', label: 'Febrero' }, { value: '03', label: 'Marzo' },
  { value: '04', label: 'Abril' }, { value: '05', label: 'Mayo' }, { value: '06', label: 'Junio' },
  { value: '07', label: 'Julio' }, { value: '08', label: 'Agosto' }, { value: '09', label: 'Septiembre' },
  { value: '10', label: 'Octubre' }, { value: '11', label: 'Noviembre' }, { value: '12', label: 'Diciembre' },
];

const METODO_LABEL: Record<string, string> = {
  efectivo: 'Efectivo',
  yape: 'Yape',
  plin: 'Plin',
  transferencia: 'Transferencia',
  deposito: 'Depósito',
  otro: 'Otro',
};

const METODO_COLOR: Record<string, string> = {
  efectivo: 'bg-success',
  yape: 'bg-secondary',
  plin: 'bg-info',
  transferencia: 'bg-primary',
};

const METODO_ICONO: Record<string, string> = {
  efectivo: 'tabler:cash',
  yape: 'tabler:device-mobile',
  plin: 'tabler:device-mobile',
  transferencia: 'tabler:building-bank',
  deposito: 'tabler:building-bank',
  otro: 'tabler:dots',
};

function capitalizar(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function metodoLabel(m: string) {
  return METODO_LABEL[m] ?? capitalizar(m);
}

/** Una barra horizontal compacta: etiqueta, sub-etiqueta, importe y proporción. */
function BarraFila({ label, sublabel, valor, max, color }: {
  label: string; sublabel?: string; valor: number; max: number; color: string;
}) {
  const pct = max > 0 ? Math.max(4, Math.round((valor / max) * 100)) : 0;
  return (
    <div className="mb-3 last:mb-0">
      <div className="flex justify-between items-baseline text-sm mb-1 gap-2">
        <span className="font-medium truncate">
          {label}
          {sublabel && <span className="text-xs text-muted-foreground ml-1.5">{sublabel}</span>}
        </span>
        <span className="font-semibold whitespace-nowrap">S/ {valor.toFixed(2)}</span>
      </div>
      <div className="h-2 rounded-full bg-muted overflow-hidden">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** Columna de estadística con su chip de título, igual en las tres. */
function ColumnaStat({ titulo, icono, vacio, hayDatos, children }: {
  titulo: string; icono: string; vacio: string; hayDatos: boolean; children: React.ReactNode;
}) {
  return (
    <div>
      <span className="mb-3 inline-flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-1.5 text-sm font-semibold">
        <Icon icon={icono} width={16} className="text-muted-foreground" />
        {titulo}
      </span>
      {hayDatos ? children : <EmptyState icono="tabler:chart-bar-off" titulo={vacio} />}
    </div>
  );
}

type ModoPeriodo = 'dia' | 'mes' | 'anio' | 'rango';
const MODOS: { value: ModoPeriodo; label: string }[] = [
  { value: 'dia', label: 'Día' },
  { value: 'mes', label: 'Mes' },
  { value: 'anio', label: 'Año' },
  { value: 'rango', label: 'Rango' },
];
const POR_PAGINA = [10, 20, 50];

function ultimoDiaMes(anio: string, mes: string): string {
  return String(new Date(Number(anio), Number(mes), 0).getDate()).padStart(2, '0');
}

function etiquetaMesKey(mkey: string): string {
  const [a, m] = mkey.split('-');
  return `${MESES.find((x) => x.value === m)?.label ?? m} ${a}`;
}

function fechaCorta(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

const hoy = new Date();
const hoyStr = hoy.toISOString().split('T')[0];

const ReporteCajaView = () => {
  const [zonas, setZonas] = useState<Zona[]>([]);
  const [zona, setZona] = useState('todas');
  const [caja, setCaja] = useState<ReporteCaja | null>(null);

  // Selector de período: un solo panel para día, mes, año o rango.
  const [modo, setModo] = useState<ModoPeriodo>('dia');
  const [fecha, setFecha] = useState(hoyStr);
  const [pMes, setPMes] = useState(String(hoy.getMonth() + 1).padStart(2, '0'));
  const [pAnio, setPAnio] = useState(String(hoy.getFullYear()));
  const [rDesde, setRDesde] = useState(hoyStr);
  const [rHasta, setRHasta] = useState(hoyStr);

  // Filtros de la tabla de detalle (refinan los pagos ya cargados del período).
  const [buscar, setBuscar] = useState('');
  const [fMetodo, setFMetodo] = useState('todos');
  const [fZona, setFZona] = useState('todas');
  const [fResp, setFResp] = useState('todos');
  const [porPagina, setPorPagina] = useState(10);
  const [pagina, setPagina] = useState(1);

  // Bloque de abajo (recaudación mensual por zona), independiente del selector.
  const [mesSel, setMesSel] = useState(String(hoy.getMonth() + 1).padStart(2, '0'));
  const [anioSel, setAnioSel] = useState(String(hoy.getFullYear()));
  const [porZonaMes, setPorZonaMes] = useState<ReporteZona[]>([]);

  const anios = Array.from({ length: 6 }, (_, i) => String(hoy.getFullYear() - i));

  const { desde, hasta } = useMemo((): { desde: string; hasta: string } => {
    if (modo === 'mes') return { desde: `${pAnio}-${pMes}-01`, hasta: `${pAnio}-${pMes}-${ultimoDiaMes(pAnio, pMes)}` };
    if (modo === 'anio') return { desde: `${pAnio}-01-01`, hasta: `${pAnio}-12-31` };
    if (modo === 'rango') return { desde: rDesde, hasta: rHasta };
    return { desde: fecha, hasta: fecha };
  }, [modo, fecha, pMes, pAnio, rDesde, rHasta]);

  const periodoLabel = useMemo((): string => {
    if (modo === 'mes') return `${MESES.find((m) => m.value === pMes)?.label} ${pAnio}`;
    if (modo === 'anio') return `Año ${pAnio}`;
    if (modo === 'rango') return `${fechaCorta(rDesde)} – ${fechaCorta(rHasta)}`;
    return capitalizar(new Date(`${fecha}T00:00:00`).toLocaleDateString('es-PE', { day: 'numeric', month: 'long', year: 'numeric' }));
  }, [modo, fecha, pMes, pAnio, rDesde, rHasta]);

  const rangoValido = desde <= hasta;

  useEffect(() => {
    listZonas().then(setZonas);
  }, []);

  useEffect(() => {
    if (!rangoValido) return;
    getReporteCaja(desde, hasta, zona === 'todas' ? undefined : Number(zona)).then(setCaja);
  }, [desde, hasta, zona, rangoValido]);

  useEffect(() => {
    getReporteMensualZonas(`${anioSel}-${mesSel}`).then(setPorZonaMes);
  }, [mesSel, anioSel]);

  // Al cambiar de período o de filtro, volver a la primera página.
  useEffect(() => {
    setPagina(1);
  }, [desde, hasta, zona, buscar, fMetodo, fZona, fResp, porPagina]);

  const pagos = caja?.pagos ?? [];

  const metodosEnDatos = useMemo(() => Array.from(new Set(pagos.map((p) => p.metodo_pago))), [pagos]);
  const zonasEnDatos = useMemo(
    () => Array.from(new Set(pagos.map((p) => p.zona_nombre).filter((z): z is string => !!z))),
    [pagos],
  );
  const respEnDatos = useMemo(
    () => Array.from(new Set(pagos.map((p) => p.registrado_por).filter((r): r is string => !!r))),
    [pagos],
  );

  const pagosFiltrados = useMemo(() => {
    const q = buscar.trim().toLowerCase();
    return pagos.filter((p) =>
      (!q || (p.cliente_nombre?.toLowerCase().includes(q)) || (p.cliente_dni?.toLowerCase().includes(q))) &&
      (fMetodo === 'todos' || p.metodo_pago === fMetodo) &&
      (fZona === 'todas' || p.zona_nombre === fZona) &&
      (fResp === 'todos' || p.registrado_por === fResp),
    );
  }, [pagos, buscar, fMetodo, fZona, fResp]);

  const totalFiltrados = pagosFiltrados.length;
  const totalPaginas = Math.max(1, Math.ceil(totalFiltrados / porPagina));
  const paginaSegura = Math.min(pagina, totalPaginas);
  const inicio = (paginaSegura - 1) * porPagina;
  const pagosPagina = pagosFiltrados.slice(inicio, inicio + porPagina);
  const resumenPag = totalFiltrados === 0
    ? 'Sin pagos'
    : `Mostrando ${inicio + 1}–${Math.min(inicio + porPagina, totalFiltrados)} de ${totalFiltrados} pagos`;

  const maxMetodo = Math.max(1, ...(caja?.por_metodo.map((m) => m.total) ?? [0]));
  const maxUsuario = Math.max(1, ...(caja?.por_usuario.map((u) => u.total) ?? [0]));
  const maxZonaCaja = Math.max(1, ...(caja?.por_zona.map((z) => z.total) ?? [0]));
  const maxMes = Math.max(1, ...(caja?.por_mes.map((m) => m.total) ?? [0]));
  const maxZonaMes = Math.max(1, ...porZonaMes.map((z) => z.total));
  const totalMesZonas = porZonaMes.reduce((n, z) => n + z.total, 0);

  const esDia = caja?.es_un_dia ?? (desde === hasta);
  const hayDetalle = caja?.incluir_detalle ?? false;

  const btnModo = (activo: boolean) =>
    `transition-ui rounded-md px-3 py-1.5 text-sm font-medium ${
      activo ? 'bg-primary text-white' : 'text-muted-foreground hover:text-foreground'
    }`;

  return (
    <div className="flex flex-col gap-5">
      {/* ── Encabezado ── */}
      <div className="flex items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-lightprimary">
          <Icon icon="tabler:report-money" width={22} className="text-primary" />
        </span>
        <div>
          <h1 className="text-2xl">Reporte de Caja</h1>
          <p className="text-sm text-muted-foreground">Caja por día, mes, año o rango — y recaudación mensual por zona</p>
        </div>
      </div>

      {/* ── Selector de período + acciones ── */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-lg border border-ld p-0.5">
          {MODOS.map((m) => (
            <button key={m.value} type="button" onClick={() => setModo(m.value)} className={btnModo(modo === m.value)}>
              {m.label}
            </button>
          ))}
        </div>

        {modo === 'dia' && (
          <Input type="date" className="w-44" value={fecha} onChange={(e) => setFecha(e.target.value)} />
        )}
        {modo === 'mes' && (
          <>
            <Select value={pMes} onValueChange={setPMes}>
              <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
              <SelectContent>{MESES.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={pAnio} onValueChange={setPAnio}>
              <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
              <SelectContent>{anios.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}</SelectContent>
            </Select>
          </>
        )}
        {modo === 'anio' && (
          <Select value={pAnio} onValueChange={setPAnio}>
            <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
            <SelectContent>{anios.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}</SelectContent>
          </Select>
        )}
        {modo === 'rango' && (
          <div className="flex items-center gap-2">
            <Input type="date" className="w-40" value={rDesde} max={rHasta} onChange={(e) => setRDesde(e.target.value)} />
            <span className="text-sm text-muted-foreground">a</span>
            <Input type="date" className="w-40" value={rHasta} min={rDesde} onChange={(e) => setRHasta(e.target.value)} />
          </div>
        )}

        <Select value={zona} onValueChange={setZona}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="todas">Todas las zonas</SelectItem>
            {zonas.map((z) => <SelectItem key={z.id} value={String(z.id)}>{z.nombre}</SelectItem>)}
          </SelectContent>
        </Select>

        <div className="ms-auto flex flex-wrap items-center gap-2">
          <BotonDescargarReporte
            titulo="Caja de este período"
            onDescargar={(formato) =>
              descargarReporteCaja(formato, desde, hasta, zona === 'todas' ? undefined : Number(zona))
            }
          />
          <Link
            to="/finanzas/reporte-instalaciones"
            className="transition-ui inline-flex items-center gap-2 rounded-lg border border-ld px-3 py-2 text-sm hover:border-primary/40 hover:text-primary"
          >
            <Icon icon="tabler:tool" width={17} />
            Ingresos por instalación
          </Link>
        </div>
      </div>

      {!rangoValido && (
        <CardBox className="p-4">
          <p className="flex items-center gap-2 text-sm text-error">
            <Icon icon="tabler:alert-triangle" width={18} />
            La fecha inicial no puede ser posterior a la final.
          </p>
        </CardBox>
      )}

      {/* ── Caja del período: resumen + 3 columnas de estadística ── */}
      <CardBox className="overflow-hidden !p-0">
        <div className="flex flex-wrap items-stretch gap-4 border-b border-ld p-5">
          <div className="flex min-w-[12rem] items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-lightprimary">
              <Icon icon="tabler:cash-banknote" width={21} className="text-primary" />
            </span>
            <div>
              <p className="text-base font-semibold leading-tight">Caja del período</p>
              <p className="text-sm text-muted-foreground">{periodoLabel}</p>
            </div>
          </div>
          <div className="flex flex-1 min-w-[12rem] items-center gap-3 rounded-xl bg-surface-2 px-4 py-3">
            <Icon icon="tabler:cash" width={22} className="shrink-0 text-success" />
            <div>
              <p className="text-xs text-muted-foreground">Total recaudado</p>
              <p className="text-2xl font-bold leading-tight">S/ {(caja?.total ?? 0).toFixed(2)}</p>
            </div>
          </div>
          <div className="flex flex-1 min-w-[12rem] items-center gap-3 rounded-xl bg-surface-2 px-4 py-3">
            <Icon icon="tabler:receipt" width={22} className="shrink-0 text-primary" />
            <div>
              <p className="text-xs text-muted-foreground">Pagos registrados</p>
              <p className="text-2xl font-bold leading-tight">{caja?.cantidad_pagos ?? 0}</p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-x-8 gap-y-6 p-5 lg:grid-cols-3">
          <ColumnaStat titulo="Por método de pago" icono="tabler:credit-card" vacio="Sin pagos" hayDatos={(caja?.por_metodo.length ?? 0) > 0}>
            {caja?.por_metodo.map((m) => (
              <BarraFila
                key={m.metodo}
                label={metodoLabel(m.metodo)}
                sublabel={`${m.cantidad} pago${m.cantidad === 1 ? '' : 's'}`}
                valor={m.total}
                max={maxMetodo}
                color={METODO_COLOR[m.metodo] ?? 'bg-muted-foreground'}
              />
            ))}
          </ColumnaStat>

          <ColumnaStat titulo="Quién cobró" icono="tabler:user" vacio="Sin pagos" hayDatos={(caja?.por_usuario.length ?? 0) > 0}>
            {caja?.por_usuario.map((u) => (
              <BarraFila
                key={u.usuario_id ?? 0}
                label={u.nombre}
                sublabel={u.rol ? ROL_LABEL[u.rol] ?? u.rol : undefined}
                valor={u.total}
                max={maxUsuario}
                color="bg-secondary"
              />
            ))}
          </ColumnaStat>

          <ColumnaStat titulo="Por zona" icono="tabler:map-pin" vacio="Sin pagos" hayDatos={(caja?.por_zona.length ?? 0) > 0}>
            {caja?.por_zona.map((z) => (
              <BarraFila
                key={z.zona_id ?? 0}
                label={z.zona_nombre}
                sublabel={`${z.cantidad} pago${z.cantidad === 1 ? '' : 's'}`}
                valor={z.total}
                max={maxZonaCaja}
                color="bg-primary"
              />
            ))}
          </ColumnaStat>
        </div>
      </CardBox>

      {/* ── Detalle de pagos (día/mes/rango corto) o Resumen mes a mes (año/rango largo) ── */}
      {hayDetalle ? (
        <SectionCard titulo="Detalle de pagos" icono="tabler:list-details" sinRelleno>
          <div className="flex flex-col gap-4 px-5 pb-5">
            {/* Filtros de la tabla */}
            <div className="flex flex-wrap items-center gap-2.5">
              <SearchInput value={buscar} onChange={setBuscar} placeholder="Buscar por cliente o DNI…" className="w-full sm:w-64" />
              <Select value={fMetodo} onValueChange={setFMetodo}>
                <SelectTrigger className="w-40"><SelectValue placeholder="Método" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Método: Todos</SelectItem>
                  {metodosEnDatos.map((m) => <SelectItem key={m} value={m}>{metodoLabel(m)}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={fZona} onValueChange={setFZona}>
                <SelectTrigger className="w-40"><SelectValue placeholder="Zona" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="todas">Zona: Todas</SelectItem>
                  {zonasEnDatos.map((z) => <SelectItem key={z} value={z}>{z}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={fResp} onValueChange={setFResp}>
                <SelectTrigger className="w-48"><SelectValue placeholder="Responsable" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Responsable: Todos</SelectItem>
                  {respEnDatos.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                </SelectContent>
              </Select>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-ld px-3 py-2 text-sm text-muted-foreground">
                <Icon icon="tabler:calendar" width={15} />
                {esDia ? fechaCorta(desde) : `${fechaCorta(desde)} – ${fechaCorta(hasta)}`}
              </span>
              <Select value={String(porPagina)} onValueChange={(v) => setPorPagina(Number(v))}>
                <SelectTrigger className="ms-auto w-36"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {POR_PAGINA.map((n) => <SelectItem key={n} value={String(n)}>{n} por página</SelectItem>)}
                </SelectContent>
              </Select>
            </div>

            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Fecha</TableHead>
                    <TableHead>Hora</TableHead>
                    <TableHead>Cliente</TableHead>
                    <TableHead>Zona</TableHead>
                    <TableHead>Método</TableHead>
                    <TableHead>Monto</TableHead>
                    <TableHead>Registrado por</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead className="text-end">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {totalFiltrados === 0 && (
                    <TableRow>
                      <TableCell colSpan={9} className="p-0">
                        <EmptyState icono="tabler:receipt-off" titulo="Sin pagos para estos filtros" />
                      </TableCell>
                    </TableRow>
                  )}
                  {pagosPagina.map((p) => (
                    <TableRow key={p.id} className="hover:bg-muted/30">
                      <TableCell className="whitespace-nowrap text-sm">{p.fecha ? fechaCorta(p.fecha) : '—'}</TableCell>
                      <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                        {p.hora ? new Date(p.hora).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' }) : '—'}
                      </TableCell>
                      <TableCell className="text-sm">{p.cliente_nombre ?? `#${p.cliente_id}`}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{p.zona_nombre ?? '—'}</TableCell>
                      <TableCell className="text-sm">
                        <span className="inline-flex items-center gap-2">
                          <span className="grid size-6 shrink-0 place-items-center rounded-md bg-surface-2">
                            <Icon icon={METODO_ICONO[p.metodo_pago] ?? 'tabler:coin'} width={14} className="text-muted-foreground" />
                          </span>
                          {metodoLabel(p.metodo_pago)}
                        </span>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-sm font-semibold">S/ {p.monto.toFixed(2)}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{p.registrado_por ?? '—'}</TableCell>
                      <TableCell><StatusBadge estado="pagado" /></TableCell>
                      <TableCell className="text-end">
                        <Link
                          to={`/clientes/${p.cliente_id}`}
                          aria-label="Ver cliente"
                          className="transition-ui inline-grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-primary"
                        >
                          <Icon icon="tabler:dots" width={18} />
                        </Link>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <Pagination pagina={paginaSegura} totalPaginas={totalPaginas} onCambiar={setPagina} resumen={resumenPag} />
          </div>
        </SectionCard>
      ) : (
        <SectionCard
          titulo="Resumen mes a mes"
          icono="tabler:calendar-stats"
          descripcion="El período es largo; se muestra el resumen por mes en vez del detalle pago a pago."
        >
          {(caja?.por_mes.length ?? 0) === 0 ? (
            <EmptyState icono="tabler:receipt-off" titulo="Sin pagos en este período" />
          ) : (
            caja?.por_mes.map((m) => (
              <BarraFila
                key={m.mes}
                label={etiquetaMesKey(m.mes)}
                sublabel={`${m.cantidad} pago${m.cantidad === 1 ? '' : 's'}`}
                valor={m.total}
                max={maxMes}
                color="bg-info"
              />
            ))
          )}
        </SectionCard>
      )}

      {/* ── Recaudación mensual por zona (análisis independiente) ── */}
      <SectionCard
        titulo="Recaudación mensual por zona"
        icono="tabler:chart-bar"
        descripcion={`Total del mes: S/ ${totalMesZonas.toFixed(2)}`}
        extra={
          <>
            <Select value={mesSel} onValueChange={setMesSel}>
              <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
              <SelectContent>
                {MESES.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={anioSel} onValueChange={setAnioSel}>
              <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
              <SelectContent>
                {anios.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}
              </SelectContent>
            </Select>
            <BotonDescargarReporte
              titulo="Recaudación del mes por zona"
              onDescargar={(formato) => descargarReporteZonas(formato, `${anioSel}-${mesSel}`)}
            />
          </>
        }
      >
        {porZonaMes.length === 0 ? (
          <EmptyState icono="tabler:map-off" titulo="Sin pagos registrados este mes" />
        ) : (
          porZonaMes.map((z) => (
            <BarraFila
              key={z.zona_id}
              label={z.zona_nombre}
              sublabel={`${z.cantidad_pagos} pagos · ${z.clientes_distintos} clientes`}
              valor={z.total}
              max={maxZonaMes}
              color="bg-primary"
            />
          ))
        )}
      </SectionCard>
    </div>
  );
};

export default ReporteCajaView;
