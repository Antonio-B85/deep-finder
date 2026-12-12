// Endpoints de solo lectura del Módulo 3 (compartidos por Ejecución y Auditoría). Ninguno invoca a Claude.
import { fetchJson, seg } from './cliente.js';

export const obtenerSalud = (o) => fetchJson('/api/salud', o);

export const listarProyectos = (o) => fetchJson('/api/proyectos', o);

export const listarAuditorias = (proyecto, o) => fetchJson(`/api/proyectos/${seg(proyecto)}/auditorias`, o);

export const obtenerDetalle = (proyecto, auditoria, o) =>
  fetchJson(`/api/proyectos/${seg(proyecto)}/auditorias/${seg(auditoria)}`, o);

export const obtenerBloques = (proyecto, auditoria, origen, o) =>
  fetchJson(`/api/proyectos/${seg(proyecto)}/auditorias/${seg(auditoria)}/bloques?log=${seg(origen)}`, o);

export const obtenerTareaActual = (o) => fetchJson('/api/tareas/actual', o);

export const obtenerTarea = (id, o) => fetchJson(`/api/tareas/${seg(id)}`, o);

/**
 * Rutas absolutas ya auditadas (`rutaAplicativo` de cada proyecto), sin duplicados.
 * @returns {Promise<string[]>}
 */
export async function listarRutasConocidas() {
  const { proyectos = [] } = await listarProyectos();
  const rutas = new Map();
  for (const p of proyectos) {
    try {
      const { auditorias = [] } = await listarAuditorias(p.nombre);
      const ruta = auditorias.find((a) => a.rutaAplicativo)?.rutaAplicativo;
      if (ruta && !rutas.has(ruta.toLowerCase())) rutas.set(ruta.toLowerCase(), ruta);
    } catch {
      // un proyecto ilegible no impide listar los demás
    }
  }
  return [...rutas.values()];
}
