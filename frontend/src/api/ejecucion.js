// Disparo del Módulo 1 (auditoría de logs). Exclusivo de la pestaña Ejecución.
import { fetchJson } from './cliente.js';

/** POST /api/tareas/auditoria → { tarea }. La ruta se envía tal cual; la valida el Módulo 3. */
export const iniciarAuditoria = (rutaAplicativo) =>
  fetchJson('/api/tareas/auditoria', { method: 'POST', body: { rutaAplicativo } });
