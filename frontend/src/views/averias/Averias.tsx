import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { Icon } from '@iconify/react';
import CardBox from 'src/components/shared/CardBox';
import { Input } from 'src/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from 'src/components/ui/select';
import { listZonas, type Zona } from 'src/lib/zonas';
import { listAverias, type Averia } from 'src/lib/averias';
import { useRefrescoAlVolver } from 'src/lib/useRefrescoAlVolver';

function zonaIdDeAveria(a: Averia): number | null {
  return a.cliente?.zona?.id ?? a.caja_nap?.zona?.id ?? null;
}

const esActiva = (a: Averia) => a.estado !== 'resuelta';

type FiltroZona = 'todas' | 'con' | 'sin' | 'cliente' | 'planta';
type OrdenZona = 'mas' | 'menos' | 'nombre';

const Averias = () => {
  const navigate = useNavigate();
  const [zonas, setZonas] = useState<Zona[]>([]);
  const [averias, setAverias] = useState<Averia[]>([]);
  const [search, setSearch] = useState('');
  const [filtro, setFiltro] = useState<FiltroZona>('todas');
  const [orden, setOrden] = useState<OrdenZona>('mas');

  function recargar() {
    listZonas().then(setZonas);
    listAverias().then(setAverias);
  }

  useEffect(recargar, []);
  // El técnico abre y cierra averías desde el móvil: al volver a esta
  // ventana conviene traer lo que haya pasado mientras.
  useRefrescoAlVolver(recargar);

  // Métricas por zona, calculadas una vez.
  const resumenPorZona = useMemo(() => {
    const mapa = new Map<number, { deCliente: number; dePlanta: number; activas: number; activasCliente: number; activasPlanta: number }>();
    for (const z of zonas) {
      mapa.set(z.id, { deCliente: 0, dePlanta: 0, activas: 0, activasCliente: 0, activasPlanta: 0 });
    }
    for (const a of averias) {
      const zid = zonaIdDeAveria(a);
      if (zid == null) continue;
      const r = mapa.get(zid);
      if (!r) continue;
      const activa = esActiva(a);
      if (a.cliente_id) {
        r.deCliente += 1;
        if (activa) r.activasCliente += 1;
      }
      if (a.caja_nap_id) {
        r.dePlanta += 1;
        if (activa) r.activasPlanta += 1;
      }
      if (activa) r.activas += 1;
    }
    return mapa;
  }, [zonas, averias]);

  const zonasVista = useMemo(() => {
    const q = search.trim().toLowerCase();
    let lista = zonas.filter((z) => z.nombre.toLowerCase().includes(q));
    lista = lista.filter((z) => {
      const r = resumenPorZona.get(z.id);
      if (!r) return true;
      if (filtro === 'con') return r.activas > 0;
      if (filtro === 'sin') return r.activas === 0;
      if (filtro === 'cliente') return r.activasCliente > 0;
      if (filtro === 'planta') return r.activasPlanta > 0;
      return true;
    });
    lista = [...lista].sort((x, y) => {
      if (orden === 'nombre') return x.nombre.localeCompare(y.nombre);
      const ax = resumenPorZona.get(x.id)?.activas ?? 0;
      const ay = resumenPorZona.get(y.id)?.activas ?? 0;
      if (ax !== ay) return orden === 'menos' ? ax - ay : ay - ax;
      return x.nombre.localeCompare(y.nombre);
    });
    return lista;
  }, [zonas, search, filtro, orden, resumenPorZona]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex justify-between items-start flex-wrap gap-3">
        <div>
          <h1 className="text-2xl">Averías</h1>
          <p className="text-sm text-muted-foreground">Gestión y seguimiento de incidencias por zona</p>
        </div>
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
              placeholder="Buscar zona…"
            />
          </div>
          <Select value={filtro} onValueChange={(v) => setFiltro(v as FiltroZona)}>
            <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todas">Todas</SelectItem>
              <SelectItem value="con">Con averías</SelectItem>
              <SelectItem value="sin">Sin averías</SelectItem>
              <SelectItem value="cliente">Averías de clientes</SelectItem>
              <SelectItem value="planta">Averías de planta externa</SelectItem>
            </SelectContent>
          </Select>
          <Select value={orden} onValueChange={(v) => setOrden(v as OrdenZona)}>
            <SelectTrigger className="w-52"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="mas">Más averías activas</SelectItem>
              <SelectItem value="menos">Menos averías activas</SelectItem>
              <SelectItem value="nombre">Nombre de zona</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </CardBox>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {zonasVista.length === 0 && (
          <CardBox>
            <p className="text-center text-muted-foreground py-4">Ninguna zona coincide con la búsqueda.</p>
          </CardBox>
        )}
        {zonasVista.map((z) => {
          const r = resumenPorZona.get(z.id) ?? { deCliente: 0, dePlanta: 0, activas: 0, activasCliente: 0, activasPlanta: 0 };
          const activas = r.activas;

          return (
            <CardBox
              key={z.id}
              className="p-5 cursor-pointer card-hover transition-ui"
              onClick={() => navigate(`/averias/zona/${z.id}`)}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground uppercase tracking-wide mb-1">
                    <Icon icon="tabler:map-pin" height={13} />
                    Zona
                  </div>
                  <h3 className="text-lg font-semibold truncate mb-3">{z.nombre}</h3>
                  <div className="flex items-center gap-2">
                    <span className={`rounded-full p-1 flex items-center justify-center ${activas > 0 ? 'bg-warning/15' : 'bg-lightsuccess'}`}>
                      <Icon
                        icon={activas > 0 ? 'tabler:tool' : 'tabler:circle-check'}
                        height={14}
                        className={activas > 0 ? 'text-warning-text' : 'text-success-text'}
                      />
                    </span>
                    <p className="text-sm text-muted-foreground">
                      {activas > 0
                        ? `Requiere atención · ${activas} ${activas === 1 ? 'activa' : 'activas'}`
                        : 'Sin averías'}
                    </p>
                  </div>
                </div>
                <div className={`h-14 w-14 shrink-0 rounded-full flex items-center justify-center text-lg font-bold ${activas > 0 ? 'bg-warning/15 text-warning-text' : 'bg-lightsuccess text-success-text'}`}>
                  {activas}
                </div>
              </div>

              <div className="flex justify-between mt-4 pt-4 border-t border-ld text-xs">
                <span className="text-info font-medium">{r.deCliente} de clientes</span>
                <span className="text-secondary font-medium">{r.dePlanta} de planta externa</span>
              </div>
            </CardBox>
          );
        })}
      </div>
    </div>
  );
};

export default Averias;
