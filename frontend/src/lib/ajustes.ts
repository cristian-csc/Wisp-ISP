import { api } from './api';

// Texto de "Formas de pago" que sale en los mensajes de WhatsApp (recordatorio,
// aviso de cobro, corte, etc.). Se edita desde Configuración → WhatsApp y vive
// en la base de datos, no en el código. Solo admin (endpoints en /admin).

export async function getFormasPago(): Promise<string> {
  const { data } = await api.get('/admin/formas-pago');
  return data.texto ?? '';
}

export async function saveFormasPago(texto: string): Promise<string> {
  const { data } = await api.put('/admin/formas-pago', { texto });
  return data.texto ?? '';
}
