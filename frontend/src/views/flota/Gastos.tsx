import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Icon } from '@iconify/react';
import PageHeader from 'src/components/shared/PageHeader';
import CardBox from 'src/components/shared/CardBox';
import SectionCard from 'src/components/shared/SectionCard';
import EmptyState from 'src/components/shared/EmptyState';
import LoadingState from 'src/components/shared/LoadingState';
import ConfirmDialog from 'src/components/shared/ConfirmDialog';
import FotoRemota from 'src/components/shared/FotoRemota';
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
import { FormActions, FormCallout, FormDialog, FormField } from 'src/components/shared/form';
import {
  listGastos,
  crearGasto,
  eliminarGasto,
  getGastoFotoBlobUrl,
  getReporteFlota,
  listUnidades,
  TIPO_GASTO_LABEL,
  TIPO_GASTO_ICONO,
  type GastoVehiculo,
  type ReporteFlotaUnidad,
  type TipoGasto,
  type Unidad,
} from 'src/lib/flota';

const MESES = [
  { value: '01', label: 'Enero' }, { value: '02', label: 'Febrero' }, { value: '03', label: 'Marzo' },
  { value: '04', label: 'Abril' }, { value: '05', label: 'Mayo' }, { value: '06', label: 'Junio' },
  { value: '07', label: 'Julio' }, { value: '08', label: 'Agosto' }, { value: '09', label: 'Septiembre' },
  { value: '10', label: 'Octubre' }, { value: '11', label: 'Noviembre' }, { value: '12', label: 'Diciembre' },
];
const hoy = new Date();
const ANIOS = Array.from({ length: 4 }, (_, i) => String(hoy.getFullYear() - i));
const TIPOS: TipoGasto[] = ['aceite', 'taller', 'llantas', 'repuestos', 'otro'];

function fechaCorta(iso: string) {
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a.slice(2)}`;
}

const Gastos = () => {
  const [mesSel, setMesSel] = useState(String(hoy.getMonth() + 1).padStart(2, '0'));
  const [anioSel, setAnioSel] = useState(String(hoy.getFullYear()));
  const mes = `${anioSel}-${mesSel}`;

  const [reporte, setReporte] = useState<ReporteFlotaUnidad[]>([]);
  const [gastos, setGastos] = useState<GastoVehiculo[]>([]);
  const [unidades, setUnidades] = useState<Unidad[]>([]);
  const [cargando, setCargando] = useState(true);
  const [filtroUnidad, setFiltroUnidad] = useState<number | null>(null);
  const [filtroTipo, setFiltroTipo] = useState<TipoGasto | 'todos'>('todos');
  const [aBorrar, setABorrar] = useState<GastoVehiculo | null>(null);

  // Formulario de registro (gerencia desde el panel).
  const [abierto, setAbierto] = useState(false);
  const [fUnidad, setFUnidad] = useState<string>('');
  const [fTipo, setFTipo] = useState<TipoGasto>('aceite');
  const [fMonto, setFMonto] = useState('');
  const [fDescripcion, setFDescripcion] = useState('');
  const [fFoto, setFFoto] = useState<File | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function cargar() {
    setCargando(true);
    Promise.all([
      getReporteFlota(mes),
      listGastos({ mes, per_page: 100 }),
      listUnidades(true),
    ])
      .then(([rep, pag, uni]) => {
        setReporte(rep);
        setGastos(pag.items);
        setUnidades(uni);
      })
      .finally(() => setCargando(false));
  }

  useEffect(() => {
    cargar();
    setFiltroUnidad(null);
    setFiltroTipo('todos');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mes]);

  const totales = useMemo(() => {
    const combustible = reporte.reduce((s, r) => s + r.combustible, 0);
    const gastosT = reporte.reduce((s, r) => s + r.gastos, 0);
    return { combustible, gastos: gastosT, total: combustible + gastosT };
  }, [reporte]);

  const detalle = gastos.filter(
    (g) =>
      (filtroUnidad == null || g.unidad_id === filtroUnidad) &&
      (filtroTipo === 'todos' || g.tipo === filtroTipo),
  );

  function abrirFormulario() {
    setFUnidad(unidades.length === 1 ? String(unidades[0].id) : '');
    setFTipo('aceite');
    setFMonto('');
    setFDescripcion('');
    setFFoto(null);
    setError(null);
    setAbierto(true);
  }

  async function registrar() {
    setError(null);
    const unidadId = Number(fUnidad);
    const monto = Number(fMonto);
    if (!unidadId) return setError('Elige la unidad.');
    if (!(monto > 0)) return setError('El monto debe ser mayor a 0.');
    setGuardando(true);
    try {
      await crearGasto({
        unidad_id: unidadId,
        tipo: fTipo,
        monto: Number(monto.toFixed(2)),
        descripcion: fDescripcion.trim() || undefined,
        foto: fFoto,
      });
      toast.success('Gasto registrado');
      setAbierto(false);
      cargar();
    } catch (e: any) {
      setError(e?.response?.data?.detail ?? 'No se pudo registrar el gasto');
    } finally {
      setGuardando(false);
    }
  }

  async function borrar() {
    if (!aBorrar) return;
    try {
      await eliminarGasto(aBorrar.id);
      toast.success('Gasto eliminado');
      cargar();
    } catch (e: any) {
      toast.error(e?.response?.data?.detail ?? 'No se pudo eliminar');
    }
  }

  return (
    <div>
      <PageHeader
        titulo="Gastos del vehículo"
        descripcion="Aceite, taller, llantas, repuestos y otros gastos de cada unidad. El combustible se ve en su propia pestaña."
        icono="solar:wrench-linear"
        acciones={
          <div className="flex flex-wrap gap-2">
            <Select value={mesSel} onValueChange={setMesSel}>
              <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
              <SelectContent>
                {MESES.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={anioSel} onValueChange={setAnioSel}>
              <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
              <SelectContent>
                {ANIOS.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button onClick={abrirFormulario}>
              <Icon icon="tabler:plus" width={16} className="mr-1" /> Registrar gasto
            </Button>
          </div>
        }
      />

      {cargando ? (
        <LoadingState />
      ) : (
        <div className="flex flex-col gap-6">
          {/* Totales del mes: combustible + gastos + total de flota */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <CardBox className="p-5">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Combustible</p>
              <p className="text-2xl font-bold">S/ {totales.combustible.toFixed(2)}</p>
            </CardBox>
            <CardBox className="p-5">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Otros gastos</p>
              <p className="text-2xl font-bold">S/ {totales.gastos.toFixed(2)}</p>
            </CardBox>
            <CardBox className="flex items-center justify-between gap-4 p-5">
              <div>
                <p className="text-xs uppercase tracking-wide text-muted-foreground">Total de flota</p>
                <p className="text-3xl font-bold">S/ {totales.total.toFixed(2)}</p>
              </div>
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-lightprimary text-primary-text">
                <Icon icon="solar:wallet-money-linear" width={26} />
              </span>
            </CardBox>
          </div>

          {/* Por unidad: combustible + gastos con desglose por tipo */}
          {reporte.length === 0 ? (
            <EmptyState
              icono="solar:wrench-linear"
              titulo="Sin movimientos este mes"
              descripcion="Cuando se registre combustible o un gasto (aceite, taller, llantas, repuestos) aparecerá aquí el total por unidad."
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {reporte.map((r) => {
                const activo = filtroUnidad === r.unidad_id;
                return (
                  <CardBox
                    key={r.unidad_id}
                    onClick={() => setFiltroUnidad(activo ? null : r.unidad_id)}
                    className={`cursor-pointer p-5 transition-all hover:-translate-y-0.5 hover:shadow-md ${activo ? 'ring-2 ring-primary' : ''}`}
                  >
                    <div className="mb-1 flex items-center gap-1.5 text-xs uppercase tracking-wide text-muted-foreground">
                      <Icon icon="tabler:car" height={13} />
                      {[r.marca, r.modelo].filter(Boolean).join(' · ') || 'Unidad'}
                    </div>
                    <h3 className="mb-1 text-lg font-bold tracking-wide">{r.placa}</h3>
                    <p className="text-2xl font-bold">S/ {r.total.toFixed(2)}</p>
                    <div className="mt-2 flex flex-col gap-0.5 text-xs text-muted-foreground">
                      <span>⛽ Combustible: S/ {r.combustible.toFixed(2)}</span>
                      {r.por_tipo.map((t) => (
                        <span key={t.tipo}>
                          {TIPO_GASTO_LABEL[t.tipo]}: S/ {t.total.toFixed(2)}
                        </span>
                      ))}
                    </div>
                  </CardBox>
                );
              })}
            </div>
          )}

          {/* Detalle de gastos */}
          <SectionCard
            titulo="Detalle de gastos"
            descripcion="Aceite, taller, llantas, repuestos y otros (sin el combustible)"
            sinRelleno
            extra={
              <div className="flex flex-wrap items-center gap-2">
                <Select value={filtroTipo} onValueChange={(v) => setFiltroTipo(v as TipoGasto | 'todos')}>
                  <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">Todos los tipos</SelectItem>
                    {TIPOS.map((t) => <SelectItem key={t} value={t}>{TIPO_GASTO_LABEL[t]}</SelectItem>)}
                  </SelectContent>
                </Select>
                {filtroUnidad != null && (
                  <Button variant="outline" size="sm" onClick={() => setFiltroUnidad(null)}>
                    <Icon icon="tabler:x" width={16} /> Ver todas las unidades
                  </Button>
                )}
              </div>
            }
          >
            {detalle.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icono="solar:wrench-linear"
                  titulo="Sin gastos"
                  descripcion="No hay gastos que coincidan con el filtro para este mes."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Fecha</TableHead>
                      <TableHead>Unidad</TableHead>
                      <TableHead>Tipo</TableHead>
                      <TableHead>Descripción</TableHead>
                      <TableHead>Monto</TableHead>
                      <TableHead>Registró</TableHead>
                      <TableHead>Boleta</TableHead>
                      <TableHead className="text-right">Acción</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {detalle.map((g) => (
                      <TableRow key={g.id}>
                        <TableCell className="whitespace-nowrap">{fechaCorta(g.fecha)}</TableCell>
                        <TableCell className="font-semibold">{g.unidad_placa ?? `#${g.unidad_id}`}</TableCell>
                        <TableCell>
                          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                            <Icon icon={TIPO_GASTO_ICONO[g.tipo]} width={16} className="text-muted-foreground" />
                            {TIPO_GASTO_LABEL[g.tipo]}
                          </span>
                        </TableCell>
                        <TableCell className="max-w-[16rem] truncate text-muted-foreground" title={g.descripcion ?? ''}>
                          {g.descripcion ?? '—'}
                        </TableCell>
                        <TableCell className="whitespace-nowrap font-semibold">S/ {g.monto.toFixed(2)}</TableCell>
                        <TableCell className="text-muted-foreground">{g.registrado_por_nombre ?? '—'}</TableCell>
                        <TableCell>
                          <FotoRemota
                            cargar={g.tiene_foto_boleta ? () => getGastoFotoBlobUrl(g.id) : null}
                            clave={`${g.id}-b`}
                            alt="Foto de la boleta"
                            ampliable
                            className="h-12 w-16 rounded-md"
                          />
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => setABorrar(g)}
                            aria-label="Eliminar gasto"
                            className="text-error-text hover:text-error-text"
                          >
                            <Icon icon="tabler:trash" width={17} />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </SectionCard>
        </div>
      )}

      {/* Registrar gasto */}
      <FormDialog
        open={abierto}
        onOpenChange={setAbierto}
        title="Registrar gasto de flota"
        subtitle="Aceite, taller, llantas, repuestos u otro"
        icon="solar:wrench-linear"
        size="md"
        footer={
          <FormActions
            onCancel={() => setAbierto(false)}
            submitLabel="Guardar gasto"
            submitIcon="tabler:check"
            onSubmit={registrar}
            submitting={guardando}
          />
        }
      >
        <div className="flex flex-col gap-4">
          <FormField label="Unidad" htmlFor="gUnidad" required>
            <Select value={fUnidad} onValueChange={setFUnidad}>
              <SelectTrigger id="gUnidad" className="w-full">
                <SelectValue placeholder="Elige la unidad" />
              </SelectTrigger>
              <SelectContent>
                {unidades.map((u) => (
                  <SelectItem key={u.id} value={String(u.id)}>
                    {u.placa}{[u.marca, u.modelo].filter(Boolean).length ? ` · ${[u.marca, u.modelo].filter(Boolean).join(' ')}` : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>

          <FormField label="Tipo de gasto" htmlFor="gTipo" required>
            <Select value={fTipo} onValueChange={(v) => setFTipo(v as TipoGasto)}>
              <SelectTrigger id="gTipo" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {TIPOS.map((t) => <SelectItem key={t} value={t}>{TIPO_GASTO_LABEL[t]}</SelectItem>)}
              </SelectContent>
            </Select>
          </FormField>

          <FormField label="Monto (S/)" htmlFor="gMonto" required>
            <Input
              id="gMonto"
              type="number"
              step="0.01"
              min={0}
              value={fMonto}
              onChange={(e) => setFMonto(e.target.value)}
            />
          </FormField>

          <FormField label="Descripción" htmlFor="gDesc" hint="Qué se hizo o qué se compró." wide>
            <Textarea
              id="gDesc"
              rows={2}
              value={fDescripcion}
              onChange={(e) => setFDescripcion(e.target.value.slice(0, 500))}
              placeholder="Ej: cambio de aceite y filtro"
            />
          </FormField>

          <FormField label="Foto de la boleta (opcional)" htmlFor="gFoto" wide>
            <Input
              id="gFoto"
              type="file"
              accept="image/*,.pdf"
              onChange={(e) => setFFoto(e.target.files?.[0] ?? null)}
            />
          </FormField>

          {error && <FormCallout tone="error">{error}</FormCallout>}
        </div>
      </FormDialog>

      <ConfirmDialog
        open={!!aBorrar}
        onOpenChange={(o) => !o && setABorrar(null)}
        title="¿Eliminar este gasto?"
        description="Se borra el registro y su foto. Esta acción no se puede deshacer."
        onConfirm={borrar}
      />
    </div>
  );
};

export default Gastos;
