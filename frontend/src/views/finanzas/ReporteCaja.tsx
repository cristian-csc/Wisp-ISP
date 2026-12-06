import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Icon } from '@iconify/react';
import SectionCard from 'src/components/shared/SectionCard';
import StatCard from 'src/components/shared/StatCard';
import EmptyState from 'src/components/shared/EmptyState';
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
};

const METODO_COLOR: Record<string, string> = {
  efectivo: 'bg-success',
  yape: 'bg-secondary',
  plin: 'bg-info',
  transferencia: 'bg-primary',
};

function capitalizar(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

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

const hoy = new Date();
const hoyStr = hoy.toISOString().split('T')[0];

type ModoPeriodo = 'dia' | 'mes' | 'anio' | 'rango';
const MODOS: { value: ModoPeriodo; label: string }[] = [
  { value: 'dia', label: 'Día' },
  { value: 'mes', label: 'Mes' },
  { value: 'anio', label: 'Año' },
  { value: 'rango', label: 'Rango' },
];

function ultimoDiaMes(anio: string, mes: string): string {
  const d = new Date(Number(anio), Number(mes), 0).getDate();
  return String(d).padStart(2, '0');
}

function etiquetaMesKey(mkey: string): string {
  const [a, m] = mkey.split('-');
  return `${MESES.find((x) => x.value === m)?.label ?? m} ${a}`;
}

function fechaCorta(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

const ReporteCajaView = () => {
  const [zonas, setZonas] = useState<Zona[]>([]);
  const [zona, setZona] = useState('todas');
  const [caja, setCaja] = useState<ReporteCaja | null>(null);

  // Selector de período: un solo lugar para día, mes, año o rango libre.
  const [modo, setModo] = useState<ModoPeriodo>('dia');
  const [fecha, setFecha] = useState(hoyStr);
  const [pMes, setPMes] = useState(String(hoy.getMonth() + 1).padStart(2, '0'));
  const [pAnio, setPAnio] = useState(String(hoy.getFullYear()));
  const [rDesde, setRDesde] = useState(hoyStr);
  const [rHasta, setRHasta] = useState(hoyStr);

  // Bloque de abajo (recaudación mensual por zona), independiente del selector.
  const [mesSel, setMesSel] = useState(String(hoy.getMonth() + 1).padStart(2, '0'));
  const [anioSel, setAnioSel] = useState(String(hoy.getFullYear()));
  const [porZona, setPorZona] = useState<ReporteZona[]>([]);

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

  useEffect(() => {
    listZonas().then(setZonas);
  }, []);

  useEffect(() => {
    getReporteCaja(desde, hasta, zona === 'todas' ? undefined : Number(zona)).then(setCaja);
  }, [desde, hasta, zona]);

  useEffect(() => {
    getReporteMensualZonas(`${anioSel}-${mesSel}`).then(setPorZona);
  }, [mesSel, anioSel]);

  const maxMetodo = Math.max(1, ...(caja?.por_metodo.map((m) => m.total) ?? [0]));
  const maxUsuario = Math.max(1, ...(caja?.por_usuario.map((u) => u.total) ?? [0]));
  const maxZonaCaja = Math.max(1, ...(caja?.por_zona.map((z) => z.total) ?? [0]));
  const maxMesCaja = Math.max(1, ...(caja?.por_mes.map((m) => m.total) ?? [0]));
  const maxZona = Math.max(1, ...porZona.map((z) => z.total));
  const totalMesZonas = porZona.reduce((n, z) => n + z.total, 0);

  const mostrarPorZona = zona === 'todas' && (caja?.por_zona.length ?? 0) > 1;
  const mostrarPorMes = !caja?.es_un_dia && (caja?.por_mes.length ?? 0) > 1;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-lightprimary">
            <Icon icon="tabler:report-money" width={22} className="text-primary" />
          </span>
          <div>
            <h1 className="text-2xl">Reporte de Caja</h1>
            <p className="text-sm text-muted-foreground">Caja por día, mes, año o rango — y recaudación mensual por zona</p>
          </div>
        </div>
        <Link
          to="/finanzas/reporte-instalaciones"
          className="transition-ui inline-flex items-center gap-2 rounded-lg border border-ld px-3 py-2 text-sm hover:border-primary/40 hover:text-primary"
        >
          <Icon icon="tabler:tool" width={17} />
          Ingresos por instalación
        </Link>
      </div>

      {/* ── Selector de período: Día / Mes / Año / Rango ── */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-lg border border-ld p-0.5">
          {MODOS.map((m) => (
            <button
              key={m.value}
              type="button"
              onClick={() => setModo(m.value)}
              className={`transition-ui rounded-md px-3 py-1.5 text-sm font-medium ${
                modo === m.value ? 'bg-primary text-white' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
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

        <BotonDescargarReporte
          titulo="Caja de este período"
          onDescargar={(formato) =>
            descargarReporteCaja(formato, desde, hasta, zona === 'todas' ? undefined : Number(zona))
          }
        />
      </div>

      {/* ── Caja del período ── */}
      <SectionCard
        titulo={caja?.es_un_dia ? 'Corte de caja del día' : 'Caja del período'}
        icono="tabler:cash-banknote"
        descripcion={periodoLabel}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
          <StatCard icono="tabler:cash" etiqueta="Total recaudado" valor={`S/ ${(caja?.total ?? 0).toFixed(2)}`} tono="success" />
          <StatCard icono="tabler:receipt" etiqueta="Pagos registrados" valor={caja?.cantidad_pagos ?? 0} tono="primary" />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-8 gap-y-6">
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-3">Por método de pago</h4>
            {(!caja || caja.por_metodo.length === 0) ? (
              <EmptyState icono="tabler:credit-card-off" titulo="Sin pagos en este período" />
            ) : (
              caja.por_metodo.map((m) => (
                <BarraFila
                  key={m.metodo}
                  label={METODO_LABEL[m.metodo] ?? capitalizar(m.metodo)}
                  sublabel={`${m.cantidad} pago${m.cantidad === 1 ? '' : 's'}`}
                  valor={m.total}
                  max={maxMetodo}
                  color={METODO_COLOR[m.metodo] ?? 'bg-muted-foreground'}
                />
              ))
            )}
          </div>

          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-3">Quién cobró</h4>
            {(!caja || caja.por_usuario.length === 0) ? (
              <EmptyState icono="tabler:user-off" titulo="Sin pagos en este período" />
            ) : (
              caja.por_usuario.map((u) => (
                <BarraFila
                  key={u.usuario_id ?? 0}
                  label={u.nombre}
                  sublabel={u.rol ? ROL_LABEL[u.rol] ?? u.rol : undefined}
                  valor={u.total}
                  max={maxUsuario}
                  color="bg-secondary"
                />
              ))
            )}
          </div>

          {mostrarPorMes && (
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-3">Mes a mes</h4>
              {caja?.por_mes.map((m) => (
                <BarraFila
                  key={m.mes}
                  label={etiquetaMesKey(m.mes)}
                  sublabel={`${m.cantidad} pago${m.cantidad === 1 ? '' : 's'}`}
                  valor={m.total}
                  max={maxMesCaja}
                  color="bg-info"
                />
              ))}
            </div>
          )}

          {mostrarPorZona && (
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-3">Por zona</h4>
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
            </div>
          )}
        </div>
      </SectionCard>

      <SectionCard
        titulo={caja?.incluir_detalle ? 'Detalle de pagos' : 'Resumen mes a mes'}
        icono="tabler:list-details"
        descripcion={caja?.incluir_detalle ? undefined : 'El período es largo; se muestra el resumen por mes en vez del detalle pago a pago.'}
        sinRelleno
      >
        {caja?.incluir_detalle !== false ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{caja?.es_un_dia ? 'Hora' : 'Fecha'}</TableHead>
                <TableHead>Cliente</TableHead>
                <TableHead>Zona</TableHead>
                <TableHead>Método</TableHead>
                <TableHead>Monto</TableHead>
                <TableHead>Registrado por</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(!caja || caja.pagos.length === 0) && (
                <TableRow>
                  <TableCell colSpan={6} className="p-0">
                    <EmptyState icono="tabler:receipt-off" titulo="Sin pagos registrados en este período" />
                  </TableCell>
                </TableRow>
              )}
              {caja?.pagos.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="text-sm">
                    {caja.es_un_dia
                      ? (p.hora ? new Date(p.hora).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' }) : '—')
                      : (p.fecha ? fechaCorta(p.fecha) : '—')}
                  </TableCell>
                  <TableCell className="text-sm">{p.cliente_nombre ?? `#${p.cliente_id}`}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">{p.zona_nombre ?? '—'}</TableCell>
                  <TableCell className="text-sm">{METODO_LABEL[p.metodo_pago] ?? capitalizar(p.metodo_pago)}</TableCell>
                  <TableCell className="text-sm font-medium">S/ {p.monto.toFixed(2)}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">{p.registrado_por ?? '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Mes</TableHead>
                <TableHead>Pagos</TableHead>
                <TableHead>Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {caja.por_mes.length === 0 && (
                <TableRow>
                  <TableCell colSpan={3} className="p-0">
                    <EmptyState icono="tabler:receipt-off" titulo="Sin pagos en este período" />
                  </TableCell>
                </TableRow>
              )}
              {caja.por_mes.map((m) => (
                <TableRow key={m.mes}>
                  <TableCell className="text-sm">{etiquetaMesKey(m.mes)}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">{m.cantidad}</TableCell>
                  <TableCell className="text-sm font-medium">S/ {m.total.toFixed(2)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </SectionCard>

      {/* ── Recaudación mensual por zona ── */}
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
                {Array.from({ length: 4 }, (_, i) => String(hoy.getFullYear() - i)).map((a) => (
                  <SelectItem key={a} value={a}>{a}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <BotonDescargarReporte
              titulo="Recaudación del mes por zona"
              onDescargar={(formato) => descargarReporteZonas(formato, `${anioSel}-${mesSel}`)}
            />
          </>
        }
      >
        {porZona.length === 0 ? (
          <EmptyState icono="tabler:map-off" titulo="Sin pagos registrados este mes" />
        ) : (
          porZona.map((z) => (
            <BarraFila
              key={z.zona_id}
              label={z.zona_nombre}
              sublabel={`${z.cantidad_pagos} pagos · ${z.clientes_distintos} clientes`}
              valor={z.total}
              max={maxZona}
              color="bg-primary"
            />
          ))
        )}
      </SectionCard>
    </div>
  );
};

export default ReporteCajaView;
