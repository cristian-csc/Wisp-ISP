import { useEffect, useState } from 'react';
import { MapContainer, TileLayer, Marker, Circle, Polyline, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Icon } from '@iconify/react';
import {
  AjustarTamanoMapa,
  ControlesCapa,
  ControlesZoom,
  LeyendaMapa,
  MapaShell,
} from './ControlesMapa';
import type { Coordenadas } from 'src/lib/coordenadas';

// Mismo tope que el mapa de infraestructura: pasado z17, Esri devuelve el
// cartel gris de "Map data not yet available" en toda esta zona del Perú.
const MAX_ZOOM_SATELITE = 17;
const MAX_ZOOM_CALLE = 21;

type CapaMapa = 'calle' | 'satelite';

const CAPAS: Record<CapaMapa, { url: string; attribution: string }> = {
  calle: {
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  },
  satelite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri',
  },
};

const casaIcon = L.divIcon({
  html: `<div style="background:#C2410C;width:26px;height:26px;border-radius:50%;display:flex;align-items:center;justify-content:center;border:3px solid white;box-shadow:0 2px 6px rgba(0,0,0,0.35)">
    <svg width="14" height="14" viewBox="0 0 24 24" fill="white"><path d="M12 3l9 8h-3v9h-5v-6h-2v6H6v-9H3z"/></svg>
  </div>`,
  className: '',
  iconSize: [26, 26],
  iconAnchor: [13, 13],
});

const cajaIcon = L.divIcon({
  html: `<div style="background:#404040;width:18px;height:18px;border-radius:5px;display:flex;align-items:center;justify-content:center;border:2px solid white;box-shadow:0 2px 4px rgba(0,0,0,0.3);color:white;font-size:9px;font-weight:800">N</div>`,
  className: '',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

// Violeta, para que la mufa no se confunda con la casa del cliente, que es la
// chincheta naranja protagonista de este mapa.
const mufaIcon = L.divIcon({
  html: `<div style="background:#7c3aed;width:22px;height:22px;border-radius:50%;display:flex;align-items:center;justify-content:center;border:2px solid white;box-shadow:0 2px 4px rgba(0,0,0,0.3);color:white;font-size:11px;font-weight:800">M</div>`,
  className: '',
  iconSize: [22, 22],
  iconAnchor: [11, 11],
});

function ClickHandler({ onClick }: { onClick: (c: Coordenadas) => void }) {
  useMapEvents({
    click(e) {
      onClick({ lat: e.latlng.lat, lng: e.latlng.lng });
    },
  });
  return null;
}

function LimiteDeZoom({ max }: { max: number }) {
  const map = useMap();
  useEffect(() => {
    map.setMaxZoom(max);
    if (map.getZoom() > max) map.setZoom(max);
  }, [map, max]);
  return null;
}

/** Al marcar la casa desde el campo de texto, el mapa va a verla. */
function IrA({ punto }: { punto: Coordenadas | null }) {
  const map = useMap();
  useEffect(() => {
    if (punto) map.panTo([punto.lat, punto.lng]);
  }, [punto?.lat, punto?.lng]);
  return null;
}

export type CajaCercana = {
  id: number;
  codigo: string;
  lat?: number | null;
  lng?: number | null;
  /** Bornes libres, para saber si además de cerca tiene sitio */
  libres?: number;
};

/** La infraestructura dibujada de la zona, solo para mostrarla en el mapa:
 *  las mufas y las corridas (cables) que salen de ellas. Es para enseñarle al
 *  cliente por dónde llega la red; no se puede editar desde aquí. */
export type InfraMufa = {
  id: number;
  codigo: string;
  lat?: number | null;
  lng?: number | null;
  corridas?: { id: number; color: string; trazado?: Coordenadas[] | null }[];
};

/**
 * Marcar dónde está la casa de un cliente.
 *
 * Se toca el mapa o se arrastra el punto. Las cajas NAP de la zona se pintan
 * con su alcance práctico alrededor, que es el criterio de "¿acá hay
 * cobertura?": si la casa cae dentro de alguno de esos círculos, el drop
 * llega; si no, hay que tender más o buscar otra caja.
 */
const SelectorUbicacion = ({
  valor,
  onChange,
  cajas = [],
  mufas = [],
  radioCobertura = 150,
  mostrarCobertura = false,
  centroInicial,
  alto = 420,
}: {
  valor: Coordenadas | null;
  onChange: (c: Coordenadas) => void;
  cajas?: CajaCercana[];
  /** Mufas y sus corridas (cables), solo para mostrar la infraestructura de
   *  la zona y enseñarle al cliente la cobertura. */
  mufas?: InfraMufa[];
  /** Hasta dónde se estira el drop desde una caja, en metros */
  radioCobertura?: number;
  /** Pintar los círculos de alcance alrededor de cada caja. Apagado por
   *  defecto: con varias cajas se vuelve un laberinto de bolas grises. */
  mostrarCobertura?: boolean;
  /** Dónde abrir el mapa cuando todavía no hay nada marcado */
  centroInicial?: Coordenadas | null;
  alto?: number;
}) => {
  const [capa, setCapa] = useState<CapaMapa>('calle');
  const topeZoom = capa === 'satelite' ? MAX_ZOOM_SATELITE : MAX_ZOOM_CALLE;

  const cajasUbicadas = cajas.filter((c) => c.lat != null && c.lng != null);
  const mufasUbicadas = mufas.filter((m) => m.lat != null && m.lng != null);
  const hayCorridas = mufas.some((m) =>
    (m.corridas ?? []).some((c) => c.trazado != null && c.trazado.length > 1),
  );

  const centro: [number, number] = valor
    ? [valor.lat, valor.lng]
    : centroInicial
    ? [centroInicial.lat, centroInicial.lng]
    : cajasUbicadas[0]
    ? [cajasUbicadas[0].lat!, cajasUbicadas[0].lng!]
    : [-15.4997, -70.1337]; // Juliaca, si no hay ninguna referencia

  return (
    <MapaShell alto={alto}>
      {!valor && (
        <div className="bg-lightprimary text-primary-text text-sm font-medium px-3 py-2 flex items-center gap-2">
          <Icon icon="tabler:map-pin" height={16} />
          Toca el mapa donde está la casa — después puedes arrastrar el punto
        </div>
      )}

      <ControlesCapa
        valor={capa}
        onChange={setCapa}
        opciones={[
          { valor: 'calle', etiqueta: 'Calle' },
          { valor: 'satelite', etiqueta: 'Satélite' },
        ] as const}
      />

      <MapContainer
        center={centro}
        zoom={valor || centroInicial ? 17 : 14}
        maxZoom={MAX_ZOOM_CALLE}
        zoomControl={false}
        style={{ height: '100%', width: '100%' }}
      >
        <TileLayer
          attribution={CAPAS[capa].attribution}
          url={CAPAS[capa].url}
          maxNativeZoom={capa === 'satelite' ? MAX_ZOOM_SATELITE : 19}
          maxZoom={topeZoom}
        />
        <ClickHandler onClick={onChange} />
        <AjustarTamanoMapa />
        <ControlesZoom volverA={{ centro, zoom: 16 }} />
        <LimiteDeZoom max={topeZoom} />
        <IrA punto={valor} />

        {mostrarCobertura &&
          cajasUbicadas.map((c) => (
            <Circle
              key={`cob-${c.id}`}
              center={[c.lat!, c.lng!]}
              radius={radioCobertura}
              pathOptions={{ color: '#404040', weight: 1, fillOpacity: 0.08 }}
            />
          ))}

        {cajasUbicadas.map((c) => (
          <Marker key={c.id} position={[c.lat!, c.lng!]} icon={cajaIcon}>
            <Tooltip direction="top" offset={[0, -10]}>
              <b>{c.codigo}</b>
              {c.libres != null && ` · ${c.libres} borne${c.libres === 1 ? '' : 's'} libre${c.libres === 1 ? '' : 's'}`}
            </Tooltip>
          </Marker>
        ))}

        {/* La infraestructura dibujada de la zona: las corridas (cables) con su
            color y las mufas. Solo para verla — por dónde pasa la red. */}
        {mufas.flatMap((m) =>
          (m.corridas ?? [])
            .filter((c) => c.trazado != null && c.trazado.length > 1)
            .map((c) => (
              <Polyline
                key={`corrida-${c.id}`}
                positions={c.trazado!.map((p) => [p.lat, p.lng] as [number, number])}
                pathOptions={{ color: c.color, weight: 4, opacity: 0.9 }}
              />
            )),
        )}

        {mufasUbicadas.map((m) => (
          <Marker key={`mufa-${m.id}`} position={[m.lat!, m.lng!]} icon={mufaIcon}>
            <Tooltip direction="top" offset={[0, -10]}>
              <b>Mufa {m.codigo}</b>
            </Tooltip>
          </Marker>
        ))}

        {valor && (
          <Marker
            position={[valor.lat, valor.lng]}
            icon={casaIcon}
            draggable
            eventHandlers={{
              dragend: (e) => {
                const p = (e.target as L.Marker).getLatLng();
                onChange({ lat: p.lat, lng: p.lng });
              },
            }}
          />
        )}
      </MapContainer>

      <LeyendaMapa
        items={[
          { color: '#C2410C', texto: 'Casa del cliente' },
          ...(mufasUbicadas.length > 0 ? [{ color: '#7c3aed', texto: 'Mufa' }] : []),
          ...(cajasUbicadas.length > 0 ? [{ color: '#404040', texto: 'Caja NAP' }] : []),
          ...(hayCorridas ? [{ color: '#5d87ff', texto: 'Corrida (cable)' }] : []),
        ]}
        nota={
          mostrarCobertura && cajasUbicadas.length > 0
            ? `El círculo es el alcance de ${radioCobertura} m desde cada caja`
            : undefined
        }
      />
    </MapaShell>
  );
};

export default SelectorUbicacion;
