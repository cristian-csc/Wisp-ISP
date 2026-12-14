import * as SecureStore from 'expo-secure-store';

/** En desarrollo apunta al backend local (mobile/.env, EXPO_PUBLIC_API_URL) —
 * necesita ser la IP LAN de la PC, no localhost, para que el celular lo alcance
 * por WiFi.
 *
 * Sin esa variable cae al servidor de producción. Ojo: en los APK que se
 * construyen con EAS la variable NO viene de mobile/.env (ese archivo está en
 * .gitignore y no se sube), sino de `env` en eas.json. Este respaldo es la
 * última red: hasta el 2026-11-11 apuntaba a dominiowisp.com, un dominio de
 * relleno que ni siquiera existe, así que un APK sin la variable quedaba
 * inservible sin que nada lo avisara. */
export const BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? 'https://wispfibra.com/api';

async function getToken(): Promise<string | null> {
  return SecureStore.getItemAsync('token');
}

async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = await getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${BASE_URL}${path}`, { ...options, headers });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Error de red' }));
    throw new Error(err.detail ?? `Error ${res.status}`);
  }
  return res.json();
}

// ── Auth ──────────────────────────────────────────────────────────────────────

export type LoginAdminResponse = { access_token: string; token_type: string };

export async function loginAdmin(
  email: string,
  password: string,
): Promise<LoginAdminResponse> {
  const body = `username=${encodeURIComponent(email)}&password=${encodeURIComponent(password)}`;
  const res = await fetch(`${BASE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Credenciales incorrectas' }));
    throw new Error(err.detail ?? 'Credenciales incorrectas');
  }
  return res.json();
}

export type RolStaff = 'admin' | 'tecnico' | 'vendedor_campo' | 'atencion_cliente';
export type UsuarioMe = {
  id: number;
  nombre: string;
  email: string;
  rol: RolStaff;
  activo: boolean;
  telefono: string | null;
  dni: string | null;
  direccion: string | null;
  fecha_ingreso: string | null;
};

/** Trae el usuario autenticado — se usa justo después de loginAdmin para saber
 * su rol real y a qué sección del app enrutarlo (login no lo devuelve).
 * Recibe el token directamente porque se llama antes de que signIn() lo
 * persista en el storage de la sesión. */
export async function getMeWithToken(token: string): Promise<UsuarioMe> {
  const res = await fetch(`${BASE_URL}/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'No se pudo obtener el usuario' }));
    throw new Error(err.detail ?? 'No se pudo obtener el usuario');
  }
  return res.json();
}

/** Igual que arriba, pero para cuando ya hay sesión activa (pantalla de
 * cuenta) — usa el token guardado en vez de pedirlo por parámetro. */
export async function getMe(): Promise<UsuarioMe> {
  return request('/auth/me');
}

/** Autoservicio — cualquier usuario puede actualizar su propio teléfono y
 * dirección. Nombre, DNI, fecha de ingreso, rol y activo los controla solo
 * el administrador desde la web. */
export async function actualizarMiPerfil(data: { telefono?: string; direccion?: string }): Promise<UsuarioMe> {
  return request('/auth/me', { method: 'PUT', body: JSON.stringify(data) });
}

export async function cambiarPassword(passwordActual: string, passwordNueva: string): Promise<void> {
  await request('/auth/password', {
    method: 'PUT',
    body: JSON.stringify({ password_actual: passwordActual, password_nueva: passwordNueva }),
  });
}

/** Error de la API que además trae el código HTTP, para poder distinguir
 *  «te equivocaste de contraseña» (401) de «todavía no tienes contraseña»
 *  (409), que llevan a sitios distintos. */
export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = 'ApiError';
  }
}

/** Sin token: el cliente que pide su código todavía no tiene sesión. */
async function requestSinSesion<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const datos = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(res.status, datos?.detail ?? `Error ${res.status}`);
  }
  return datos as T;
}

// ── Cliente (app móvil) ───────────────────────────────────────────────────────

export type MiCuenta = {
  id: number;
  nombre: string;
  telefono: string | null;
  direccion: string | null;
  estado: 'activo' | 'suspendido' | 'anulado';
  plan: { nombre: string; bajada_mbps: number; subida_mbps: number; precio: number } | null;
  fecha_vencimiento: string | null;
  fecha_instalacion: string | null;
};

export async function getMiCuenta(): Promise<MiCuenta> {
  return request('/cliente/me');
}

export async function cambiarPin(pinActual: string, pinNuevo: string): Promise<void> {
  return request('/cliente/cambiar-pin', {
    method: 'POST',
    body: JSON.stringify({ pin_actual: pinActual, pin_nuevo: pinNuevo }),
  });
}

export type Pago = {
  id: number;
  mes_pagado: string;
  fecha_pago: string;
  monto: number;
  metodo_pago: string;
  numero_operacion: string | null;
};

export async function getMisPagos(page = 1): Promise<{ items: Pago[]; total: number; pages: number }> {
  return request(`/cliente/mis-pagos?page=${page}&per_page=12`);
}

// ── Dashboard ─────────────────────────────────────────────────────────────────

export type DashboardStats = {
  total_clientes: number;
  clientes_activos: number;
  clientes_suspendidos: number;
  ingresos_mes_actual: number;
};

export async function getDashboardStats(): Promise<DashboardStats> {
  return request('/dashboard/stats');
}

// ── Admin: Clientes ───────────────────────────────────────────────────────────

export type MesPago = { mes: string; estado: 'pagado' | 'vencido' | 'pendiente' | 'no_aplica' };

export type EstadoCliente =
  | 'pendiente_aprobacion'
  | 'aprobado'
  | 'rechazado'
  | 'activo'
  | 'no_instalado'
  | 'suspendido'
  | 'anulado';

export type ClienteListItem = {
  id: number;
  nombre: string;
  dni: string | null;
  /** Cuál de las líneas del titular es esta ficha. 1 en casi todas; la 2 y
   *  la 3 son contrataciones adicionales del mismo DNI. En una lista de
   *  trabajo salen como dos tarjetas con el mismo nombre, y esto es lo
   *  único que las distingue. */
  linea: number;
  telefono: string | null;
  usuario_pppoe: string;
  ip_estatica: string | null;
  lat: number | null;
  lng: number | null;
  estado: EstadoCliente;
  tipo_conexion: 'fibra_optica' | 'inalambrico' | null;
  cantidad_tv: number;
  plan: { id: number; nombre: string; precio: number } | null;
  zona: { id: number; nombre: string; costo_instalacion?: number } | null;
  fecha_instalacion: string | null;
  fecha_vencimiento: string | null;
  monto_mensual: number | null;
  meses_pago?: MesPago[];
  /** Venia conectado desde antes del sistema: de el no hay caja, borne,
   *  equipo ni fotos, y por eso su instalacion no los exige. No se apaga
   *  nunca — es de donde salio el cliente. */
  migrado?: boolean;
  /** Ya instalado, de fibra, y todavia sin borne o sin equipo registrado.
   *  Lo calcula el servidor; se apaga solo cuando alguien lo completa. */
  faltan_datos?: boolean;
  /** Instalado y sin una sola foto. Avisa, no bloquea: un cliente de hace
   *  tres anos sin fotos no es culpa de nadie. */
  sin_fotos?: boolean;
};

export async function getClientes(params?: {
  page?: number;
  per_page?: number;
  search?: string;
  estado?: string;
  zona_id?: number;
  solo_mis_instalaciones?: boolean;
  /** Los que dio de alta quien pregunta. Un técnico ve su zona entera, así
   *  que para contar lo suyo hay que pedirlo. */
  solo_mis_registros?: boolean;
}): Promise<{ items: ClienteListItem[]; total: number; pages: number }> {
  const q = new URLSearchParams({
    page: String(params?.page ?? 1),
    per_page: String(params?.per_page ?? 50),
    ...(params?.search ? { search: params.search } : {}),
    ...(params?.estado ? { estado: params.estado } : {}),
    ...(params?.zona_id ? { zona_id: String(params.zona_id) } : {}),
    ...(params?.solo_mis_instalaciones ? { solo_mis_instalaciones: 'true' } : {}),
    ...(params?.solo_mis_registros ? { solo_mis_registros: 'true' } : {}),
  });
  return request(`/clientes?${q}`);
}

export type ClienteDetalle = ClienteListItem & {
  direccion: string | null;
  // La contrasena PPPoE y el hash del PIN ya no vienen del API (hallazgo A-3
  // de la auditoria): ninguna pantalla los usaba y se los llevaba todo tecnico
  // y toda vendedora en la lista de clientes de su zona.
  motivo_rechazo?: string | null;
  motivo_no_instalado?: string | null;
};

export async function getCliente(id: number): Promise<ClienteDetalle> {
  return request(`/clientes/${id}`);
}

/** Registrar la caja, el borne y el equipo de un cliente YA instalado.
 *
 *  Es la otra mitad del cliente migrado: entra sin planta porque nadie la
 *  anoto hace anos, y esto es donde se apunta el dia que el tecnico por fin
 *  la ve. Se manda solo lo que se sepa; lo que no venga se queda como
 *  estaba. */
export async function completarDatosInstalacion(
  clienteId: number,
  data: {
    caja_nap_id?: number | null;
    numero_borne?: number | null;
    onu_id?: number | null;
    codigo_precinto?: string | null;
    potencia_optica_dbm?: number | null;
    metros_cable?: number | null;
    lat?: number | null;
    lng?: number | null;
  },
): Promise<{ ok: boolean; faltan_datos: boolean; sin_fotos: boolean }> {
  return request(`/clientes/${clienteId}/datos-de-instalacion`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

/** Registro de captación (vendedor/técnico en campo). El usuario/clave PPPoE
 * se derivan del DNI en el backend — acá no se envían. Queda `pendiente_aprobacion`. */
export type ClienteRegistroInput = {
  /** Razón social cuando el cliente es una empresa */
  nombre: string;
  tipo_documento?: 'dni' | 'ruc';
  /** DNI del que salen las credenciales PPPoE: del titular si es persona,
   *  del responsable si es empresa. Nunca el RUC, que es público. */
  dni: string;
  ruc?: string | null;
  responsable_nombre?: string | null;
  telefono?: string | null;
  telefono_whatsapp?: string | null;
  direccion?: string | null;
  lat?: number | null;
  lng?: number | null;
  zona_id: number;
  plan_id: number;
  cantidad_tv?: number;
  tipo_conexion?: 'fibra_optica' | 'inalambrico';
  notas?: string | null;
  /** Se manda en true cuando quien registra ya vio que ese DNI tiene
   *  servicio y aun así quiere darle otra línea. Sin esto, el servidor
   *  rechaza el DNI repetido — que es lo que protege del alta por
   *  descuido. */
  linea_adicional?: boolean;
};

export async function crearCliente(data: ClienteRegistroInput): Promise<{ cliente: ClienteDetalle }> {
  return request('/clientes', { method: 'POST', body: JSON.stringify(data) });
}

/** Una de las líneas que un DNI ya tiene registradas. */
export type LineaDelTitular = {
  id: number;
  /** 1, 2 o 3 */
  linea: number;
  nombre?: string;
  usuario_pppoe: string;
  estado: string | null;
  zona: string | null;
  direccion: string | null;
  fecha_vencimiento: string | null;
};

export type ConsultaLineas = {
  dni: string;
  existe: boolean;
  titular?: string;
  telefono?: string | null;
  /** false cuando ya tiene las tres líneas que permite el sistema */
  puede_agregar: boolean;
  proxima_linea?: number | null;
  lineas: LineaDelTitular[];
};

/** ¿Este DNI ya tiene servicio?
 *
 *  Se pregunta mientras se escribe el documento, no al guardar. En el campo
 *  eso importa más que en la oficina: la vendedora está en la puerta de la
 *  casa, y enterarse al final —después de la foto, el mapa y el plan— de
 *  que el DNI estaba repetido significa volver a empezar. */
export async function verificarDni(dni: string): Promise<ConsultaLineas> {
  return request(`/clientes/verificar-dni/${dni}`);
}

export async function aprobarCliente(id: number): Promise<{ ok: boolean; mikrotik_ok: boolean; mikrotik_msg: string }> {
  return request(`/clientes/${id}/aprobar`, { method: 'POST' });
}

export async function rechazarCliente(id: number, motivo: string): Promise<void> {
  return request(`/clientes/${id}/rechazar`, { method: 'POST', body: JSON.stringify({ motivo }) });
}

export type InstalarClienteInput = {
  // Opcionales: un cliente inalambrico va por antena y PPPoE, sin caja NAP,
  // sin borne y sin ONU. El servidor los exige solo cuando es fibra.
  caja_nap_id?: number | null;
  numero_borne?: number | null;
  onu_id?: number | null;
  metros_cable?: number;
  potencia_optica_dbm?: number;
  codigo_precinto?: string;
  /** AAAA-MM-DD. El dia en que quedo funcionando; de ahi sale el dia de pago
   *  del cliente. Si no va, el servidor usa hoy. */
  fecha_activacion?: string;
  /** Ubicacion corregida de la casa en el mapa. Opcional: si el tecnico no la
   *  toca, queda la del registro. */
  lat?: number | null;
  lng?: number | null;
};

export async function instalarCliente(id: number, data: InstalarClienteInput): Promise<void> {
  return request(`/clientes/${id}/instalar`, { method: 'POST', body: JSON.stringify(data) });
}

export async function noInstalarCliente(id: number, motivo: string): Promise<void> {
  return request(`/clientes/${id}/no-instalar`, { method: 'POST', body: JSON.stringify({ motivo }) });
}

export async function suspenderCliente(id: number): Promise<void> {
  return request(`/clientes/${id}/cortar`, { method: 'POST' });
}

export async function activarCliente(id: number): Promise<void> {
  return request(`/clientes/${id}/reactivar`, { method: 'POST' });
}

export async function registrarPago(data: {
  cliente_id: number;
  monto: number;
  mes_pagado: string;
  fecha_pago: string;
  metodo_pago: string;
  numero_operacion?: string;
}): Promise<void> {
  return request('/pagos', { method: 'POST', body: JSON.stringify(data) });
}

export async function getZonas(): Promise<
  { id: number; nombre: string; total_clientes?: number }[]
> {
  // El conteo viene en la misma respuesta y ayuda a reconocer la zona en la
  // lista: una con 40 clientes no se confunde con una recien creada.
  const data: { items?: { id: number; nombre: string; total_clientes?: number }[] } =
    await request('/zonas?per_page=100');
  return (data.items ?? (data as any)) as { id: number; nombre: string; total_clientes?: number }[];
}

export async function getPlanes(): Promise<{ id: number; nombre: string; precio: number }[]> {
  return request('/planes?activo=true');
}

// ── ONUs (inventario) ────────────────────────────────────────────────────────

export type EstadoOnu = 'en_almacen' | 'asignado_tecnico' | 'instalado' | 'danado' | 'perdido';

export type Onu = {
  id: number;
  numero_serie: string;
  mac: string | null;
  marca: string | null;
  wifi_version: string | null;
  estado: EstadoOnu;
  tecnico_id: number | null;
  cliente_id: number | null;
  fecha_asignacion_tecnico: string | null;
  fecha_instalacion: string | null;
};

/** Sin filtro de técnico: el backend ya limita a "mis ONUs" cuando el
 * usuario autenticado tiene rol técnico. */
export async function getOnus(params?: { estado?: EstadoOnu }): Promise<Onu[]> {
  const q = new URLSearchParams();
  if (params?.estado) q.set('estado', params.estado);
  const qs = q.toString();
  return request(`/onus${qs ? `?${qs}` : ''}`);
}

export async function marcarOnu(id: number, estado: 'danado' | 'perdido' | 'en_almacen'): Promise<Onu> {
  return request(`/onus/${id}/marcar`, { method: 'POST', body: JSON.stringify({ estado }) });
}

export type WifiVersion = 'wifi5' | 'wifi6';

/** El N° de serie GPON trae de fábrica el prefijo del fabricante: ASKY = Askey,
 * MSTC = Mitrastar. Permite llenar la marca sola en cuanto se escanea. */
export function detectarMarcaOnu(numeroSerie: string): string | null {
  const s = numeroSerie.trim().toUpperCase();
  if (s.startsWith('ASKY')) return 'Askey';
  if (s.startsWith('MSTC')) return 'Mitrastar';
  return null;
}

/** El técnico registra en el sistema un equipo que el almacén le dio sin
 * pasar antes por el sistema (escaneado en campo) — queda asignado a él
 * directamente, sin pasar por el stock general del admin. */
export async function registrarOnuPropio(data: {
  numero_serie: string;
  mac?: string;
  marca?: string;
  wifi_version?: WifiVersion;
}): Promise<Onu> {
  return request('/onus/registrar-propio', { method: 'POST', body: JSON.stringify(data) });
}

// ── Cajas NAP / Bornes ────────────────────────────────────────────────────────

export type Borne = {
  id: number;
  numero: number;
  estado: 'libre' | 'ocupado' | 'danado';
  cliente_id: number | null;
  codigo_precinto: string | null;
  cliente: { id: number; nombre: string } | null;
};

export async function setCodigoPrecinto(borneId: number, codigoPrecinto: string | null): Promise<Borne> {
  return request(`/cajas-nap/bornes/${borneId}/precinto`, {
    method: 'PUT',
    body: JSON.stringify({ codigo_precinto: codigoPrecinto }),
  });
}

export type CajaNap = {
  id: number;
  codigo: string;
  zona_id: number;
  mufa_id: number | null;
  /** El codigo de la mufa de la que cuelga la caja. El id solo no sirve en
   *  campo: una zona puede tener varias mufas y hay que saber cual es. */
  mufa_codigo: string | null;
  lat: number | null;
  lng: number | null;
  capacidad_bornes: number;
  descripcion: string | null;
  activo: boolean;
  bornes: Borne[];
};

/** Sin filtro de zona: el backend ya limita a las zonas asignadas cuando el
 * usuario autenticado es técnico. */
export async function getCajasNap(zonaId?: number): Promise<CajaNap[]> {
  return request(`/cajas-nap${zonaId ? `?zona_id=${zonaId}` : ''}`);
}

export async function getCajaNap(id: number): Promise<CajaNap> {
  return request(`/cajas-nap/${id}`);
}

// ── Mufas ─────────────────────────────────────────────────────────────────────

/** Un tendido (cable) que sale de la mufa; solo para dibujarlo en el mapa. */
export type Corrida = {
  id: number;
  nombre: string;
  /** Hexadecimal #rrggbb, para distinguir corridas que se cruzan. */
  color: string;
  metros: number | null;
  trazado: { lat: number; lng: number }[] | null;
};

export type Mufa = {
  id: number;
  codigo: string;
  zona_id: number;
  lat: number | null;
  lng: number | null;
  descripcion: string | null;
  activo: boolean;
  total_cajas: number;
  corridas?: Corrida[];
};

/** Sin filtro de zona: el backend ya limita a las zonas asignadas cuando el
 * usuario autenticado es técnico. */
export async function getMufas(zonaId?: number): Promise<Mufa[]> {
  return request(`/mufas${zonaId ? `?zona_id=${zonaId}` : ''}`);
}

// ── Averías ───────────────────────────────────────────────────────────────────

export type EstadoAveria = 'pendiente' | 'asignada' | 'en_proceso' | 'resuelta';

export type Averia = {
  id: number;
  cliente_id: number | null;
  caja_nap_id: number | null;
  borne_id: number | null;
  motivo_reportado: string;
  diagnostico_solucion: string | null;
  estado: EstadoAveria;
  tecnico_asignado_id: number | null;
  onu_reemplazada_id: number | null;
  onu_nueva_id: number | null;
  potencia_optica_dbm: number | null;
  fecha_reporte: string;
  fecha_atencion: string | null;
  cliente: { id: number; nombre: string; dni: string | null; telefono: string | null; telefono_whatsapp: string | null; lat: number | null; lng: number | null; zona: { id: number; nombre: string } | null } | null;
  caja_nap: { id: number; codigo: string; zona: { id: number; nombre: string } | null } | null;
};

export async function getAveria(id: number): Promise<Averia> {
  return request(`/averias/${id}`);
}

export async function getAverias(params?: { estado?: EstadoAveria; cliente_id?: number }): Promise<Averia[]> {
  const q = new URLSearchParams();
  if (params?.estado) q.set('estado', params.estado);
  if (params?.cliente_id) q.set('cliente_id', String(params.cliente_id));
  const qs = q.toString();
  return request(`/averias${qs ? `?${qs}` : ''}`);
}

export async function crearAveria(data: {
  cliente_id?: number;
  caja_nap_id?: number;
  borne_id?: number;
  motivo_reportado: string;
}): Promise<Averia> {
  return request('/averias', { method: 'POST', body: JSON.stringify(data) });
}

export async function iniciarAveria(id: number): Promise<Averia> {
  return request(`/averias/${id}/iniciar`, { method: 'POST' });
}

export async function resolverAveria(id: number, data: {
  diagnostico_solucion: string;
  onu_reemplazada_id?: number;
  onu_nueva_id?: number;
  potencia_optica_dbm?: number;
}): Promise<Averia> {
  return request(`/averias/${id}/resolver`, { method: 'POST', body: JSON.stringify(data) });
}

// ── Evidencias (fotos) ───────────────────────────────────────────────────────

/** Sube la foto de la fachada tomada al registrar un cliente. Se llama después
 * de crearCliente() porque el backend exige un cliente_id ya existente. */
export async function subirFotoFachada(clienteId: number, fotoUri: string, descripcion = 'Fachada de la vivienda (registro)'): Promise<void> {
  const token = await getToken();
  const form = new FormData();
  form.append('tipo', 'otro');
  form.append('cliente_id', String(clienteId));
  form.append('descripcion', descripcion);
  form.append('archivo', {
    uri: fotoUri,
    name: 'fachada.jpg',
    type: 'image/jpeg',
  } as any);

  const res = await fetch(`${BASE_URL}/evidencias`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    body: form,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'No se pudo subir la foto' }));
    throw new Error(err.detail ?? 'No se pudo subir la foto');
  }
}

/** Sube una foto de evidencia de la instalación (power meter, caja NAP con
 * precinto, router) — queda como respaldo visual de los datos que el
 * técnico escribió a mano (potencia, N° de precinto, etc). */
export async function subirEvidenciaInstalacion(clienteId: number, fotoUri: string, descripcion: string): Promise<void> {
  const token = await getToken();
  const form = new FormData();
  form.append('tipo', 'instalacion');
  form.append('cliente_id', String(clienteId));
  form.append('descripcion', descripcion);
  form.append('archivo', {
    uri: fotoUri,
    name: 'instalacion.jpg',
    type: 'image/jpeg',
  } as any);

  const res = await fetch(`${BASE_URL}/evidencias`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    body: form,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'No se pudo subir la foto' }));
    throw new Error(err.detail ?? 'No se pudo subir la foto');
  }
}

export type Evidencia = {
  id: number;
  averia_id: number | null;
  cliente_id: number | null;
  tipo: 'instalacion' | 'averia' | 'otro';
  ruta_archivo: string;
  descripcion: string | null;
  creado_en: string;
};

export async function getEvidenciasCliente(clienteId: number): Promise<Evidencia[]> {
  return request(`/evidencias?cliente_id=${clienteId}`);
}

export async function getEvidenciasAveria(averiaId: number): Promise<Evidencia[]> {
  return request(`/evidencias?averia_id=${averiaId}`);
}

export async function getEvidenciasOrdenRetiro(ordenRetiroId: number): Promise<Evidencia[]> {
  return request(`/evidencias?orden_retiro_id=${ordenRetiroId}`);
}

/** Las fotos de evidencia requieren el token de auth para descargarse — no
 * son públicas. <Image> de React Native sí soporta headers en el source,
 * a diferencia de un <img> de web (que necesita blob URL). */
export async function getEvidenciaImageSource(evidenciaId: number): Promise<{ uri: string; headers: Record<string, string> }> {
  const token = await getToken();
  return {
    uri: `${BASE_URL}/evidencias/${evidenciaId}/archivo`,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  };
}

/** Sube una foto de evidencia para una avería — tanto del problema (al
 * reportarla) como de la solución (al resolverla), distinguidas por
 * `descripcion`, no por un campo nuevo. */
export async function subirEvidenciaAveria(averiaId: number, fotoUri: string, descripcion: string): Promise<void> {
  const token = await getToken();
  const form = new FormData();
  form.append('tipo', 'averia');
  form.append('averia_id', String(averiaId));
  form.append('descripcion', descripcion);
  form.append('archivo', {
    uri: fotoUri,
    name: 'evidencia.jpg',
    type: 'image/jpeg',
  } as any);

  const res = await fetch(`${BASE_URL}/evidencias`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    body: form,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'No se pudo subir la foto' }));
    throw new Error(err.detail ?? 'No se pudo subir la foto');
  }
}

// ── Órdenes de retiro ─────────────────────────────────────────────────────────

/** Recojo de equipo cuando un cliente da de baja el servicio — roseta,
 * patchcord y router/ONU. El cable drop nunca se recoge, queda en la vivienda. */
export type EstadoOrdenRetiro = 'pendiente' | 'completado';

export type OrdenRetiro = {
  id: number;
  cliente_id: number;
  tecnico_asignado_id: number | null;
  motivo: string;
  estado: EstadoOrdenRetiro;
  fecha_solicitud: string;
  fecha_retiro: string | null;
  onu_retirada_id: number | null;
  retiro_roseta: boolean;
  retiro_patchcord: boolean;
  observaciones: string | null;
  cliente: {
    id: number;
    nombre: string;
    dni: string | null;
    telefono: string | null;
    telefono_whatsapp: string | null;
    direccion: string | null;
    estado: string;
    zona: { id: number; nombre: string } | null;
  } | null;
  tecnico_asignado: UsuarioMe | null;
  // La ONU/router hoy instalado en el cliente — el backend la calcula para
  // que el técnico sepa cuál recoger sin tener que adivinar el ID.
  onu_actual: Onu | null;
  /** Resultado del mensaje de despedida al cliente. Solo viene al completar. */
  whatsapp_enviado?: boolean | null;
  whatsapp_detalle?: string | null;
};

export async function getOrdenesRetiro(estado?: EstadoOrdenRetiro): Promise<OrdenRetiro[]> {
  return request(`/ordenes-retiro${estado ? `?estado=${estado}` : ''}`);
}

export async function getOrdenRetiro(id: number): Promise<OrdenRetiro> {
  return request(`/ordenes-retiro/${id}`);
}

/** Cierra el retiro. De paso deja al día los datos del cliente: el número es
 *  importante porque ahí le llega el mensaje de despedida. */
export async function completarOrdenRetiro(id: number, data: {
  onu_retirada_id?: number;
  retiro_roseta: boolean;
  retiro_patchcord: boolean;
  observaciones?: string;
  telefono?: string;
  telefono_whatsapp?: string;
  direccion?: string;
}): Promise<OrdenRetiro> {
  return request(`/ordenes-retiro/${id}/completar`, { method: 'POST', body: JSON.stringify(data) });
}

/** Sube una foto de evidencia del equipo retirado — mismo mecanismo que las
 * fotos de averías, distinguida por `orden_retiro_id` en vez de `averia_id`. */
export async function subirEvidenciaRetiro(ordenId: number, fotoUri: string, descripcion: string): Promise<void> {
  const token = await getToken();
  const form = new FormData();
  form.append('tipo', 'retiro');
  form.append('orden_retiro_id', String(ordenId));
  form.append('descripcion', descripcion);
  form.append('archivo', {
    uri: fotoUri,
    name: 'retiro.jpg',
    type: 'image/jpeg',
  } as any);

  const res = await fetch(`${BASE_URL}/evidencias`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    body: form,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'No se pudo subir la foto' }));
    throw new Error(err.detail ?? 'No se pudo subir la foto');
  }
}

// ── Jornadas de vendedor de campo ──────────────────────────────────────────────

export type UbicacionVendedor = {
  lat: number;
  lng: number;
  precision_m?: number | null;
  capturado_en?: string | null;
  registrado_en: string;
};

export type Jornada = {
  id: number;
  vendedor: { id: number; nombre: string } | null;
  zona: { id: number; nombre: string } | null;
  estado: 'activa' | 'finalizada';
  lat_inicio: number;
  lng_inicio: number;
  monto_pasaje: number | null;
  monto_reclamado: number | null;
  nota_reclamo: string | null;
  reclamo_reintegrado: boolean;
  lat_fin: number | null;
  lng_fin: number | null;
  iniciado_en: string;
  finalizado_en: string | null;
  ultima_ubicacion: UbicacionVendedor | null;
};

export async function iniciarJornada(lat: number, lng: number, zonaId?: number | null): Promise<Jornada> {
  return request('/jornadas/iniciar', {
    method: 'POST',
    body: JSON.stringify({ lat, lng, zona_id: zonaId ?? null }),
  });
}

export async function pingJornada(punto: {
  lat: number;
  lng: number;
  /** Precisión del GPS en metros, si el aparato la reportó. */
  precision_m?: number | null;
  /** Hora real del fix (ISO). Permite que un punto sincronizado tarde conserve
   *  su hora verdadera y que el servidor deduplique reenvíos. */
  capturado_en?: string;
}): Promise<UbicacionVendedor> {
  return request('/jornadas/ping', { method: 'POST', body: JSON.stringify(punto) });
}

export async function finalizarJornada(lat: number | null, lng: number | null): Promise<Jornada> {
  // lat/lng pueden ir en null: cerrar la jornada no debe depender de un GPS.
  return request('/jornadas/finalizar', { method: 'POST', body: JSON.stringify({ lat, lng }) });
}

export async function getMiJornadaActiva(): Promise<Jornada | null> {
  return request('/jornadas/mi-jornada-activa');
}

export async function reportarReclamoPasaje(jornadaId: number, montoReclamado: number, nota?: string): Promise<Jornada> {
  return request(`/jornadas/${jornadaId}/reclamo-pasaje`, {
    method: 'PUT',
    body: JSON.stringify({ monto_reclamado: montoReclamado, nota: nota || undefined }),
  });
}


export type ConsultaDocumento = {
  encontrado: boolean;
  nombre: string | null;
  origen: 'sistema' | 'proveedor' | 'formato' | 'sin_token' | 'sin_cuota' | 'no_existe' | 'sin_respuesta' | 'error_proveedor';
  motivo: string | null;
  cliente_id?: number;
  estado?: string | null;
  uso: { usadas: number; limite: number; restantes: number; aviso: boolean; agotado: boolean };
};

/** Busca el nombre de un DNI o la razon social de un RUC. La consulta la hace
 *  el backend: el token del proveedor nunca viaja dentro de la app. */
export async function consultarDocumento(
  tipo: 'dni' | 'ruc',
  numero: string,
): Promise<ConsultaDocumento> {
  return request(`/consultas/documento?tipo=${tipo}&numero=${encodeURIComponent(numero)}`);
}


// ── Flota: unidades y combustible ─────────────────────────────────────────────

export type UnidadMovil = {
  id: number;
  placa: string;
  marca: string | null;
  modelo: string | null;
};

/** Las unidades activas, para elegir cuál se cargó de combustible. */
export async function getUnidades(): Promise<UnidadMovil[]> {
  return request('/unidades?solo_activas=true');
}

/** Registra una recarga de combustible con sus dos fotos (surtidor y boleta).
 *  Va como multipart: NO se pone Content-Type a mano, para que fetch arme el
 *  "boundary" él solo; si se forza a application/json el servidor no lee el
 *  formulario ni los archivos. */
export async function registrarRecargaCombustible(params: {
  unidadId: number;
  monto: number;
  fotoSurtidorUri: string;
  fotoBoletaUri: string;
}): Promise<void> {
  const token = await getToken();
  const fd = new FormData();
  fd.append('unidad_id', String(params.unidadId));
  fd.append('monto', String(params.monto));
  fd.append('foto_surtidor', { uri: params.fotoSurtidorUri, name: 'surtidor.jpg', type: 'image/jpeg' } as any);
  fd.append('foto_boleta', { uri: params.fotoBoletaUri, name: 'boleta.jpg', type: 'image/jpeg' } as any);

  const res = await fetch(`${BASE_URL}/combustible`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: fd,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Error de red' }));
    throw new Error(err.detail ?? `Error ${res.status}`);
  }
}

export type TipoGastoVehiculo = 'aceite' | 'taller' | 'llantas' | 'repuestos' | 'otro';

/** Registra un gasto de la unidad que NO es combustible (aceite, taller,
 *  llantas, repuestos, otro). La foto de la boleta es opcional. Va como
 *  multipart, igual que la recarga de combustible. */
export async function registrarGastoVehiculo(params: {
  unidadId: number;
  tipo: TipoGastoVehiculo;
  monto: number;
  descripcion?: string;
  fotoUri?: string | null;
}): Promise<void> {
  const token = await getToken();
  const fd = new FormData();
  fd.append('unidad_id', String(params.unidadId));
  fd.append('tipo', params.tipo);
  fd.append('monto', String(params.monto));
  if (params.descripcion) fd.append('descripcion', params.descripcion);
  if (params.fotoUri) {
    fd.append('foto_boleta', { uri: params.fotoUri, name: 'boleta.jpg', type: 'image/jpeg' } as any);
  }

  const res = await fetch(`${BASE_URL}/gastos-vehiculo`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: fd,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Error de red' }));
    throw new Error(err.detail ?? `Error ${res.status}`);
  }
}
