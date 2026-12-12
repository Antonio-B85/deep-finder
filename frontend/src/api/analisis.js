// Disparo del Módulo 2 (análisis con Claude por carpeta). Exclusivo de la pestaña Auditoría.
import { API_BASE } from '../config.js';
import { fetchJson } from './cliente.js';

/** POST /api/tareas/analisis → { tarea }. `carpeta` es la ruta relativa original ('' = raíz). */
export const iniciarAnalisis = ({ proyecto, auditoria, carpeta }) =>
  fetchJson('/api/tareas/analisis', { method: 'POST', body: { proyecto, auditoria, carpeta } });

/** URL absoluta del informe HTML servido por el Módulo 3 (`/api/reportes/...`). */
export const urlAbsolutaReporte = (url) => (url ? API_BASE + url : null);
