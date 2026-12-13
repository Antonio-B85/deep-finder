// Endpoints del histórico (Dashboard) del Módulo 3. Solo lectura; nunca invocan a Claude.
import { fetchJson, seg } from './cliente.js';

/** `{ logs[], fechas: { anios, meses, dias }, rango }` del proyecto. */
export const obtenerCatalogo = (proyecto, o) => fetchJson(`/api/proyectos/${seg(proyecto)}/dashboard/catalogo`, o);

/**
 * Serie, agregado y métricas. `log` = clave del catálogo o 'todos'; `periodo` = 'historico' | AAAA | AAAA-MM | AAAA-MM-DD.
 * Los valores por defecto ('todos' / 'historico') se omiten de la query, como admite el Módulo 3.
 */
export function obtenerDashboard(proyecto, { log = 'todos', periodo = 'historico' } = {}, o) {
  const q = new URLSearchParams();
  if (log && log !== 'todos') q.set('log', log);
  if (periodo && periodo !== 'historico') q.set('periodo', periodo);
  const consulta = q.toString();
  return fetchJson(`/api/proyectos/${seg(proyecto)}/dashboard${consulta ? `?${consulta}` : ''}`, o);
}
