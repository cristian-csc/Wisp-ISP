import { api } from './api';

// ── Unidades vehiculares ──────────────────────────────────────────────────────

export type Unidad = {
  id: number;
  placa: string;
  marca: string | null;
  modelo: string | null;
  activo: boolean;
  tiene_foto: boolean;
  creado_en: string;
};

export type UnidadInput = {
  placa: string;
  marca?: string | null;
  modelo?: string | null;
  activo?: boolean;
};

export async function listUnidades(soloActivas = false): Promise<Unidad[]> {
  const { data } = await api.get('/unidades', { params: { solo_activas: soloActivas } });
  return data;
}

export async function crearUnidad(input: UnidadInput): Promise<Unidad> {
  const { data } = await api.post('/unidades', input);
  return data;
}

export async function actualizarUnidad(id: number, input: Partial<UnidadInput>): Promise<Unidad> {
  const { data } = await api.put(`/unidades/${id}`, input);
  return data;
}

export async function eliminarUnidad(id: number): Promise<void> {
  await api.delete(`/unidades/${id}`);
}

export async function subirFotoUnidad(id: number, archivo: File): Promise<Unidad> {
  const fd = new FormData();
  fd.append('archivo', archivo);
  const { data } = await api.post(`/unidades/${id}/foto`, fd);
  return data;
}

export async function getUnidadFotoBlobUrl(id: number): Promise<string> {
  const { data } = await api.get(`/unidades/${id}/foto`, { responseType: 'blob' });
  return URL.createObjectURL(data);
}

// ── Recargas de combustible ───────────────────────────────────────────────────

export type Recarga = {
  id: number;
  unidad_id: number;
  monto: number;
  fecha: string;
  nota: string | null;
  tiene_foto_surtidor: boolean;
  tiene_foto_boleta: boolean;
  registrado_por: number | null;
  creado_en: string;
  unidad_placa: string | null;
  registrado_por_nombre: string | null;
};

export type RecargasPage = {
  total: number;
  page: number;
  per_page: number;
  pages: number;
  items: Recarga[];
};

export async function listRecargas(params?: {
  page?: number;
  per_page?: number;
  mes?: string;
  unidad_id?: number;
}): Promise<RecargasPage> {
  const { data } = await api.get('/combustible', { params });
  return data;
}

export async function eliminarRecarga(id: number): Promise<void> {
  await api.delete(`/combustible/${id}`);
}

export async function getRecargaFotoBlobUrl(id: number, cual: 'surtidor' | 'boleta'): Promise<string> {
  const { data } = await api.get(`/combustible/${id}/foto-${cual}`, { responseType: 'blob' });
  return URL.createObjectURL(data);
}

export type ReporteUnidad = {
  unidad_id: number;
  placa: string;
  marca: string | null;
  modelo: string | null;
  total: number;
  recargas: number;
};

export async function getReporteCombustible(mes: string): Promise<ReporteUnidad[]> {
  const { data } = await api.get('/combustible/reporte', { params: { mes } });
  return data;
}

// ── Gastos de flota (aceite, taller, llantas, repuestos, otro) ─────────────────

export type TipoGasto = 'aceite' | 'taller' | 'llantas' | 'repuestos' | 'otro';

export const TIPO_GASTO_LABEL: Record<TipoGasto, string> = {
  aceite: 'Cambio de aceite',
  taller: 'Taller mecánico',
  llantas: 'Llantas / parchado',
  repuestos: 'Repuestos',
  otro: 'Otro',
};

export const TIPO_GASTO_ICONO: Record<TipoGasto, string> = {
  aceite: 'solar:oil-linear',
  taller: 'solar:wrench-linear',
  llantas: 'solar:wheel-angle-linear',
  repuestos: 'solar:settings-linear',
  otro: 'solar:box-linear',
};

export type GastoVehiculo = {
  id: number;
  unidad_id: number;
  tipo: TipoGasto;
  monto: number;
  fecha: string;
  descripcion: string | null;
  tiene_foto_boleta: boolean;
  registrado_por: number | null;
  creado_en: string;
  unidad_placa: string | null;
  registrado_por_nombre: string | null;
};

export type GastosPage = {
  total: number;
  page: number;
  per_page: number;
  pages: number;
  items: GastoVehiculo[];
};

export async function listGastos(params?: {
  page?: number;
  per_page?: number;
  mes?: string;
  unidad_id?: number;
  tipo?: TipoGasto;
}): Promise<GastosPage> {
  const { data } = await api.get('/gastos-vehiculo', { params });
  return data;
}

export async function crearGasto(input: {
  unidad_id: number;
  tipo: TipoGasto;
  monto: number;
  descripcion?: string;
  foto?: File | null;
}): Promise<GastoVehiculo> {
  const fd = new FormData();
  fd.append('unidad_id', String(input.unidad_id));
  fd.append('tipo', input.tipo);
  fd.append('monto', String(input.monto));
  if (input.descripcion) fd.append('descripcion', input.descripcion);
  if (input.foto) fd.append('foto_boleta', input.foto);
  const { data } = await api.post('/gastos-vehiculo', fd);
  return data;
}

export async function eliminarGasto(id: number): Promise<void> {
  await api.delete(`/gastos-vehiculo/${id}`);
}

export async function getGastoFotoBlobUrl(id: number): Promise<string> {
  const { data } = await api.get(`/gastos-vehiculo/${id}/foto-boleta`, { responseType: 'blob' });
  return URL.createObjectURL(data);
}

export type ReporteFlotaUnidad = {
  unidad_id: number;
  placa: string;
  marca: string | null;
  modelo: string | null;
  combustible: number;
  gastos: number;
  por_tipo: { tipo: TipoGasto; total: number }[];
  total: number;
};

/** Gasto total por unidad en el mes: combustible + gastos, con el desglose. */
export async function getReporteFlota(mes: string): Promise<ReporteFlotaUnidad[]> {
  const { data } = await api.get('/gastos-vehiculo/reporte-flota', { params: { mes } });
  return data;
}
