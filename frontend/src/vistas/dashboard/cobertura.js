// Cobertura del análisis con Claude (MEJORA_*.html) calculada en el frontend, sin tocar el backend.
// Unidad = carpeta con errores de cada auditoría (un informe por carpeta, CLAUDE.md §5). El estado de cada
// carpeta es `carpetas[].claude.estado` de GET /api/proyectos/:p/auditorias/:a (Módulo 3).
import { listarAuditorias, obtenerDetalle } from '../../api/lectura.js';
import { CONCURRENCIA_COBERTURA } from '../../config.js';
import { esAbortado, mapaConcurrente } from '../../utilidades/concurrencia.js';
import { enPeriodo } from './periodo.js';

export const ESTADOS_COBERTURA = Object.freeze(['completado', 'procesando', 'fallido', 'pendiente']);

/** Ruta relativa comparable: separadores unificados y minúsculas (misma regla que el Módulo 3). */
export const rutaComparable = (ruta) =>
  String(ruta ?? '')
    .split(/[\\/]+/)
    .filter(Boolean)
    .join('/')
    .toLowerCase();

/** Lo único que se guarda de un detalle: estado de Claude y claves de log de cada carpeta. */
export function resumenDetalle(detalle) {
  return {
    auditoria: detalle?.auditoria?.nombre ?? '',
    carpetas: (detalle?.carpetas ?? []).map((c) => ({
      ruta: rutaComparable(c.rutaNormalizada ?? c.rutaRelativa),
      estado: ESTADOS_COBERTURA.includes(c.claude?.estado) ? c.claude.estado : 'pendiente',
      claves: (c.archivos ?? []).map((a) => String(a.clave ?? '').toLowerCase()).filter(Boolean),
    })),
  };
}

/** ¿La tarea es un análisis de esta carpeta? (para mostrarla "en proceso" al vuelo) */
export function esAnalisisDe(tarea, proyecto, auditoria, ruta) {
  const p = tarea?.tipo === 'analisis' && tarea.estado === 'ejecutando' ? tarea.parametros : null;
  return Boolean(
    p &&
      String(p.proyecto ?? '').toLowerCase() === String(proyecto ?? '').toLowerCase() &&
      String(p.auditoria ?? '').toLowerCase() === String(auditoria ?? '').toLowerCase() &&
      rutaComparable(p.carpeta) === ruta,
  );
}

/**
 * Recuento de carpetas por estado.
 * @param {Array<ReturnType<typeof resumenDetalle>>} resumenes
 * @param {{ claveLog?: string|null, proyecto?: string, tareaActiva?: object|null }} [o]
 *   claveLog: solo cuentan las carpetas que contienen ese log ('todos'/null = todas).
 */
export function contarCobertura(resumenes, { claveLog = null, proyecto = '', tareaActiva = null } = {}) {
  const filtro = claveLog && claveLog !== 'todos' ? String(claveLog).toLowerCase() : null;
  const c = { completado: 0, procesando: 0, fallido: 0, pendiente: 0, total: 0 };
  for (const r of resumenes ?? []) {
    for (const carpeta of r.carpetas) {
      if (filtro && !carpeta.claves.includes(filtro)) continue;
      const estado = esAnalisisDe(tareaActiva, proyecto, r.auditoria, carpeta.ruta) ? 'procesando' : carpeta.estado;
      c[estado] += 1;
      c.total += 1;
    }
  }
  return c;
}

/** Porcentaje entero de carpetas con informe COMPLETA; null si no hay carpetas (nunca NaN). */
export function porcentajeCobertura(c) {
  if (!c || !(c.total > 0)) return null;
  return Math.round((c.completado / c.total) * 100);
}

/** '42 %' o '—' cuando no hay carpetas. */
export const textoPorcentaje = (pct) => (pct === null || pct === undefined ? '—' : `${pct} %`);

/**
 * Carga los resúmenes de cobertura de las auditorías finalizadas del período.
 * Reutiliza `cache` (Map `proyecto|auditoria` → resumen) y pide el resto con concurrencia limitada.
 * @returns {Promise<{ resumenes: object[], omitidas: Array<{ auditoria: string, code: string }>, consideradas: number }>}
 */
export async function cargarCobertura({
  proyecto,
  rango,
  signal,
  cache = new Map(),
  listar = listarAuditorias,
  detalle = obtenerDetalle,
  concurrencia = CONCURRENCIA_COBERTURA,
}) {
  const { auditorias = [] } = (await listar(proyecto, { signal })) ?? {};
  const consideradas = auditorias.filter((a) => a.estado !== 'EN_CURSO' && a.resumenDisponible && enPeriodo(a.fechaISO, rango));
  const omitidas = [];
  const resumenes = await mapaConcurrente(
    consideradas,
    concurrencia,
    async (a) => {
      const clave = claveCache(proyecto, a.nombre);
      if (cache.has(clave)) return cache.get(clave);
      try {
        const r = resumenDetalle(await detalle(proyecto, a.nombre, { signal }));
        cache.set(clave, r);
        return r;
      } catch (e) {
        if (esAbortado(e) || signal?.aborted) throw e;
        omitidas.push({ auditoria: a.nombre, code: e?.code ?? 'ERROR' });
        return null;
      }
    },
    { signal },
  );
  return { resumenes: resumenes.filter(Boolean), omitidas, consideradas: consideradas.length };
}

export const claveCache = (proyecto, auditoria) => `${String(proyecto).toLowerCase()}|${String(auditoria).toLowerCase()}`;
