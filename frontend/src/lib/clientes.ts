import { api, type Usuario } from './api';

export type EstadoCliente =
  | 'pendiente_aprobacion'
  | 'rechazado'
  | 'aprobado'
  | 'no_instalado'
  | 'activo'
  | 'anulado'
  | 'suspendido'
  | 'pausado';

export type TipoConexion = 'fibra_optica' | 'inalambrico' | 'satelital';

export type Zona = {
  id: number;
  nombre: string;
  // Para abrir el mapa del registro centrado en la zona: el servidor (lat/lng)
  // o el punto de referencia (centro_lat/centro_lng). El endpoint /zonas ya los
  // trae; aquí solo se tipan como opcionales.
  lat?: number | null;
  lng?: number | null;
  centro_lat?: number | null;
  centro_lng?: number | null;
};
export type Plan = {
  id: number;
  codigo: string;
  nombre: string;
  bajada_mbps: number;
  subida_mbps: number;
  precio: number;
  incluye_tv: boolean;
  tv_incluidas: number;
  precio_tv_adicional: number | null;
  descripcion: string | null;
  activo: boolean;
  tipo_conexion: TipoConexion;
  costo_proveedor: number | null;
};

export type DetalleMontoItem = { concepto: string; monto: number };

export type EstadoEquipo = 'prestado' | 'comprado' | 'sin_equipo';

export type ClienteListItem = {
  id: number;
  /** Razón social cuando el cliente es una empresa */
  nombre: string;
  tipo_documento: TipoDocumento;
  dni: string | null;
  /** Cuál de las líneas del titular es esta ficha. 1 en casi todas; la 2 y
   *  la 3 son contrataciones adicionales del mismo DNI, y lo que las
   *  distingue de puertas afuera es el sufijo del usuario PPPoE. */
  linea: number;
  ruc: string | null;
  responsable_nombre: string | null;
  telefono: string | null;
  usuario_pppoe: string;
  ip_estatica: string | null;
  estado: EstadoCliente;
  tipo_conexion: TipoConexion | null;
  cantidad_tv: number;
  zona: Zona | null;
  plan: Plan | null;
  fecha_instalacion: string | null;
  /** El dia de pago sale de esta fecha, no de la de instalacion. */
  fecha_ultima_activacion: string | null;
  fecha_vencimiento: string | null;
  pausa_hasta: string | null;
  compromiso_pago_hasta: string | null;
  monto_mensual: number | null;
  monto_mensual_detalle: DetalleMontoItem[] | null;
  cuenta_starlink_email: string | null;
  /** Venía conectado desde antes del sistema. No se apaga nunca: es de dónde
   *  salió el cliente, y eso no cambia. */
  migrado: boolean;
  /** Ya instalado, de fibra, y todavía sin borne o sin equipo registrado. Lo
   *  calcula el servidor mirando la ficha, así que se apaga solo en cuanto
   *  alguien los completa — una marca que hay que acordarse de bajar termina
   *  siempre encendida. */
  faltan_datos: boolean;
  /** Instalado y sin una sola foto. Avisa, no bloquea: un cliente de hace
   *  tres años sin fotos no es culpa de nadie, es como entró. */
  sin_fotos: boolean;
};

export type ClienteOut = ClienteListItem & {
  telefono_whatsapp: string | null;
  direccion: string | null;
  lat: number | null;
  lng: number | null;
  zona_id: number | null;
  plan_id: number;
  motivo_rechazo: string | null;
  motivo_no_instalado: string | null;
  vendedor_id: number | null;
  aprobado_por_id: number | null;
  tecnico_instalador_id: number | null;
  vendedor: Usuario | null;
  aprobado_por: Usuario | null;
  tecnico_instalador: Usuario | null;
  borne: {
    numero: number;
    codigo_precinto: string | null;
    potencia_optica_dbm: number | null;
    caja_nap: { id: number; codigo: string } | null;
  } | null;
  fecha_aprobacion: string | null;
  metros_cable: number | null;
  /** Cuota negociada: si tiene valor, es lo que paga el cliente (reemplaza al
   *  precio del plan). null = usa el precio del plan. El monto ya calculado
   *  está en monto_mensual. */
  precio_personalizado: number | null;
  notas: string | null;
  creado_en: string;
  estado_equipo: EstadoEquipo | null;
  equipo_marca: string | null;
  equipo_modelo: string | null;
  equipo_serial: string | null;
  equipo_valor: number | null;
  equipo_fecha_entrega: string | null;
};

export type ClientesPage = {
  total: number;
  page: number;
  per_page: number;
  pages: number;
  items: ClienteListItem[];
};

export async function listClientes(params?: {
  page?: number;
  per_page?: number;
  search?: string;
  zona_id?: number;
  estado?: EstadoCliente;
  tipo_conexion?: string;
  /** Solo los que vienen del sistema anterior. */
  migrado?: boolean;
  /** Solo los que todavía no tienen caja, borne o equipo registrado. */
  faltan_datos?: boolean;
}): Promise<ClientesPage> {
  const { data } = await api.get<ClientesPage>('/clientes', { params });
  return data;
}

export async function getCliente(id: number): Promise<ClienteOut> {
  const { data } = await api.get<ClienteOut>(`/clientes/${id}`);
  return data;
}

export async function updateCliente(id: number, data: {
  nombre?: string;
  telefono?: string | null;
  telefono_whatsapp?: string | null;
  direccion?: string | null;
  zona_id?: number;
  plan_id?: number;
  cantidad_tv?: number;
  tipo_conexion?: TipoConexion;
  /** Marcar (o desmarcar) que el cliente viene del sistema anterior. Hace
   *  falta para los que ya estaban registrados antes de que existiera la
   *  marca. */
  migrado?: boolean;
  notas?: string | null;
  /** Ubicación de la vivienda. Van juntas o ninguna; omitirlas = no se tocan. */
  lat?: number | null;
  lng?: number | null;
  /** Solo un administrador puede mandarlas; el servidor lo comprueba y deja
   *  escrito el cambio en el historial del cliente. En formato AAAA-MM-DD. */
  fecha_instalacion?: string;
  fecha_ultima_activacion?: string;
  fecha_vencimiento?: string;
  /** Cuota negociada (solo admin). Un número la fija; null la borra (vuelve al
   *  precio del plan). Omitir = no se toca. */
  precio_personalizado?: number | null;
  cuenta_starlink_email?: string | null;
  estado_equipo?: EstadoEquipo;
  equipo_marca?: string;
  equipo_modelo?: string;
  equipo_serial?: string;
  equipo_valor?: number;
  equipo_fecha_entrega?: string;
}): Promise<ClienteOut> {
  const { data: out } = await api.put<ClienteOut>(`/clientes/${id}`, data);
  return out;
}

export type TipoDocumento = 'dni' | 'ruc';

export type ClienteCreateInput = {
  /** Razón social cuando el cliente es una empresa */
  nombre: string;
  tipo_documento?: TipoDocumento;
  /** DNI del que salen las credenciales PPPoE: del titular si es persona,
   *  del responsable si es empresa. Nunca el RUC, que es público. */
  dni: string;
  ruc?: string;
  responsable_nombre?: string;
  telefono?: string;
  telefono_whatsapp?: string;
  direccion?: string;
  lat?: number;
  lng?: number;
  /** Obligatoria salvo para satelitales, que no pertenecen a ninguna zona */
  zona_id?: number;
  plan_id: number;
  cantidad_tv?: number;
  tipo_conexion?: TipoConexion;
  /** Se manda en true cuando quien registra ya vio que ese DNI tiene
   *  servicio y aun así quiere darle otra línea. Sin esto, un DNI repetido
   *  se rechaza — que es lo que protege del alta por descuido. */
  linea_adicional?: boolean;
  /** El cliente ya estaba conectado antes de que existiera este sistema. Lo
   *  marca quien lo registra desde el panel, nunca el técnico desde la app:
   *  si el técnico pudiera, en un mes todas las instalaciones serían
   *  migradas y nos quedaríamos sin fotos ni datos de planta. Con la marca,
   *  su instalación se deja cerrar sin caja, borne ni equipo. */
  migrado?: boolean;
  notas?: string;
};

export async function createCliente(data: ClienteCreateInput) {
  const res = await api.post<{ cliente: ClienteOut }>('/clientes', data);
  return res.data.cliente;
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
  plan?: string | null;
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
 *  Se pregunta mientras se escribe el documento, no al guardar. Un DNI
 *  repetido casi siempre es un error de tecleo, pero a veces es el mismo
 *  cliente pidiendo otra línea — y eso hay que poder ofrecerlo antes de
 *  que llene la ficha entera, no después de rechazársela. */
export async function verificarDni(dni: string) {
  const res = await api.get<ConsultaLineas>(`/clientes/verificar-dni/${dni}`);
  return res.data;
}

/** Las otras líneas del mismo titular, vistas desde la ficha de una.
 *
 *  Vacío para la inmensa mayoría de clientes, que tienen una sola. */
export async function lineasDelTitular(clienteId: number) {
  const res = await api.get<{ lineas: LineaDelTitular[] }>(
    `/clientes/${clienteId}/lineas`,
  );
  return res.data.lineas;
}

/** Registrar la caja, el borne y el equipo de un cliente YA instalado.
 *
 *  Es la otra mitad del cliente migrado: entró sin planta porque nadie la
 *  anotó hace años, y el flujo de instalación no sirve para arreglarlo —solo
 *  corre sobre clientes que esperan al técnico, y éste ya quedó activo—.
 *  Se manda solo lo que se sepa; lo que no venga se queda como estaba. */
export async function completarDatosInstalacion(id: number, data: {
  caja_nap_id?: number | null;
  numero_borne?: number | null;
  onu_id?: number | null;
  codigo_precinto?: string | null;
  potencia_optica_dbm?: number | null;
  metros_cable?: number | null;
}): Promise<{ ok: boolean; faltan_datos: boolean; sin_fotos: boolean }> {
  const { data: out } = await api.put(`/clientes/${id}/datos-de-instalacion`, data);
  return out;
}

/** Borrar del sistema a un cliente que nunca llegó a instalarse.
 *
 *  Borra de verdad: el cliente, su historial y sus fotos, y le quita el
 *  secreto PPPoE al MikroTik. No hay papelera. El servidor lo rechaza si el
 *  cliente llegó a instalarse o si tiene algún pago — para ésos existe el
 *  retiro, que cierra el servicio y conserva el registro. */
export async function deleteCliente(
  id: number,
  conservarMikrotik = false,
): Promise<{ ok: boolean; mikrotik_ok: boolean; mikrotik_conservado?: boolean }> {
  const { data } = await api.delete(`/clientes/${id}`, {
    params: { conservar_mikrotik: conservarMikrotik },
  });
  return data;
}

export async function activarSatelital(id: number, data: {
  cuenta_starlink_email?: string;
  estado_equipo?: EstadoEquipo;
  equipo_marca?: string;
  equipo_modelo?: string;
  equipo_serial?: string;
  equipo_valor?: number;
  equipo_fecha_entrega?: string;
}): Promise<ClienteOut> {
  const { data: out } = await api.post<ClienteOut>(`/clientes/${id}/activar-satelital`, data);
  return out;
}

/** Alta directa de un cliente MIGRADO: queda activo de una vez, sin pasar por
 *  el técnico ni enviar ningún mensaje de WhatsApp. El día de pago se hereda
 *  del sistema viejo (1-31) y la IP es la que el cliente ya tiene en el router
 *  (opcional). La planta —caja/borne/ONU— se completa aparte con
 *  completarDatosInstalacion. */
export async function activarMigrado(id: number, data: {
  dia_de_pago: number;
  ip_estatica?: string | null;
}): Promise<ClienteOut> {
  const { data: out } = await api.post(`/clientes/${id}/activar-migrado`, data);
  return out.cliente as ClienteOut;
}

export type IpsDisponibles = {
  zona: string;
  pool: string | null;
  total_pool: number;
  ocupadas: number;
  total_libres: number;
  /** La que ya tiene apuntada el panel, si la tiene. */
  ip_actual: string | null;
  /** La que el MikroTik ya le tiene fijada a su secreto PPPoE. Sale en los
   *  clientes migrados, que existían en el router antes que en el panel. */
  ip_en_el_router: string | null;
  /** La propuesta por defecto: la del router si es migrado, si no la primera
   *  libre. */
  sugerida: string | null;
  /** Recortada a 200 por el servidor; con eso hay de sobra para elegir. */
  disponibles: string[];
};

/** Las IP del pool PPPoE que estan libres en el router de la zona.
 *  Habla con el router, asi que tarda unos segundos. */
export async function ipsDisponibles(id: number): Promise<IpsDisponibles> {
  const { data } = await api.get(`/clientes/${id}/ips-disponibles`);
  return data;
}

/** Aprueba la instalacion. La IP fija es opcional: sin ella el router le da
 *  una del pool, pero entonces el corte por IP no es fiable. */
export async function aprobarCliente(id: number, ipEstatica?: string | null) {
  const { data } = await api.post(
    `/clientes/${id}/aprobar`,
    ipEstatica ? { ip_estatica: ipEstatica } : {},
  );
  return data as { ok: boolean; estado: string; mikrotik_ok: boolean; mikrotik_ya_existia: boolean; mikrotik_msg: string };
}

export async function rechazarCliente(id: number, motivo: string) {
  const { data } = await api.post(`/clientes/${id}/rechazar`, { motivo });
  return data;
}

export async function noInstalarCliente(id: number, motivo: string) {
  const { data } = await api.post(`/clientes/${id}/no-instalar`, { motivo });
  return data;
}

export async function cortarCliente(id: number) {
  const { data } = await api.post(`/clientes/${id}/cortar`);
  return data;
}

export async function reactivarCliente(id: number) {
  const { data } = await api.post(`/clientes/${id}/reactivar`);
  return data;
}

export async function pausarCliente(id: number, meses: number) {
  const { data } = await api.post(`/clientes/${id}/pausar`, { meses });
  return data as { ok: boolean; estado: string; pausa_hasta: string; mikrotik_ok: boolean };
}

export async function darCompromisoPago(id: number, fechaLimite: string) {
  const { data } = await api.post(`/clientes/${id}/compromiso-pago`, { fecha_limite: fechaLimite });
  return data as { ok: boolean; estado: string; compromiso_pago_hasta: string; mikrotik_ok: boolean };
}

/** Deshace un compromiso puesto por error.
 *
 *  Solo quita el plazo: NO vuelve a cortar el servicio, aunque la ficha se
 *  hubiera reactivado al darlo. De eso se encarga el corte automático
 *  cuando le toque — deshacer un error no debería poder causar otro. */
export async function quitarCompromisoPago(id: number) {
  const { data } = await api.delete(`/clientes/${id}/compromiso-pago`);
  return data as { ok: boolean; estado: string };
}

/** `corte_temporal` lo devuelve el backend desde siempre (sale del estado del
 *  pago del mes), pero faltaba aquí: el calendario lo pintaba bien de milagro,
 *  porque las tablas de estilos sí lo tenían y TypeScript no lo sabía. */
export type MesPago = {
  mes: string;
  estado: 'pagado' | 'vencido' | 'pendiente' | 'no_aplica' | 'futuro' | 'corte_temporal';
};

export async function getCalendarioPagos(clienteId: number, anio?: number): Promise<MesPago[]> {
  const { data } = await api.get(`/clientes/${clienteId}/calendario-pagos`, { params: anio ? { anio } : undefined });
  return data;
}

export type PppoeStatus = {
  conectado: boolean;
  uptime: string | null;
  ip_remota: string | null;
  error: string | null;
};

export async function getPppoeStatus(clienteId: number): Promise<PppoeStatus> {
  const { data } = await api.get(`/clientes/${clienteId}/pppoe-status`);
  return data;
}

export async function listZonas(): Promise<Zona[]> {
  const { data } = await api.get('/zonas');
  return data;
}

export async function listPlanes(params?: { tipo_conexion?: TipoConexion }): Promise<Plan[]> {
  const { data } = await api.get('/planes', { params });
  return data;
}


export type ConsultaDocumento = {
  encontrado: boolean;
  nombre: string | null;
  /** 'sistema' = ya es cliente · 'proveedor' = se consultó · lo demás, el motivo */
  origen: 'sistema' | 'proveedor' | 'formato' | 'sin_token' | 'sin_cuota' | 'no_existe' | 'sin_respuesta' | 'error_proveedor';
  motivo: string | null;
  cliente_id?: number;
  estado?: string | null;
  condicion?: string | null;
  direccion?: string | null;
  uso: { usadas: number; limite: number; restantes: number; aviso: boolean; agotado: boolean };
};

/** Busca el nombre de un DNI o la razón social de un RUC. La consulta la hace
 *  el backend (el token del proveedor no sale de ahí) y nunca lanza error:
 *  si algo falla devuelve el motivo y el nombre se escribe a mano. */
export async function consultarDocumento(tipo: 'dni' | 'ruc', numero: string) {
  const res = await api.get<ConsultaDocumento>('/consultas/documento', {
    params: { tipo, numero },
  });
  return res.data;
}

/** Cuantos clientes hay en cada estado. Una sola consulta al servidor: antes
 *  la pantalla pedia una lista entera por tarjeta solo para leer su total. */
export type ResumenEstados = {
  total: number;
  /** Todos los estados vienen siempre, aunque esten a cero. */
  por_estado: Record<EstadoCliente, number>;
};

export async function resumenEstados(params?: {
  tipo_conexion?: string;
  zona_id?: number;
}): Promise<ResumenEstados> {
  const { data } = await api.get('/clientes/resumen-estados', { params });
  return data;
}

/** Como se llama cada estado en pantalla, y de que color va. En un solo sitio
 *  para que el filtro, las tarjetas y la tabla no se contradigan. */
export const ESTADOS_CLIENTE: {
  valor: EstadoCliente;
  etiqueta: string;
  tono: 'success' | 'warning' | 'error' | 'primary' | 'muted';
}[] = [
  { valor: 'activo', etiqueta: 'Activos', tono: 'success' },
  { valor: 'pendiente_aprobacion', etiqueta: 'Pendientes de aprobacion', tono: 'warning' },
  { valor: 'aprobado', etiqueta: 'Aprobados, sin instalar', tono: 'primary' },
  { valor: 'no_instalado', etiqueta: 'No instalados', tono: 'muted' },
  { valor: 'suspendido', etiqueta: 'Suspendidos', tono: 'error' },
  { valor: 'pausado', etiqueta: 'Pausados', tono: 'warning' },
  { valor: 'rechazado', etiqueta: 'Rechazados', tono: 'muted' },
  { valor: 'anulado', etiqueta: 'Anulados', tono: 'muted' },
];
