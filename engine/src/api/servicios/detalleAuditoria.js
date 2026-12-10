// Detalle de una auditoría agrupado por carpeta relativa + estado de Claude (docs/plan-modulo-3.md §3.C).
import path from 'node:path';
import { leerAuditoria } from '../../analysis/leerAuditoria.js';
import { parseLogRevision } from '../../analysis/parseLogRevision.js';
import { rutaRelativaSegura, segmentosRuta } from '../../naming/naming.js';
import { ApiError, errorNoEncontrado } from '../errores.js';
import { identidadDeArchivo, normalizarRutaRelativa } from '../normalizacion/identidadLog.js';
import { instanteAuditoria } from '../normalizacion/tiempo.js';
import { estadoClaudeCarpeta } from './reportesClaude.js';
import { resolverAuditoria, rutaDentroDeAuditoria } from './rutasSeguras.js';

/** Compara rutas relativas sin importar separador ni mayúsculas (misma regla que el Módulo 2). */
export const mismaRuta = (a, b) =>
  segmentosRuta(a).join('/').toLowerCase() === segmentosRuta(b).join('/').toLowerCase();

/** Carpeta replicada en la auditoría (la que contiene los .log; misma regla que runAnalisis). */
export function carpetaReplicadaDe(c) {
  const log = c.archivos?.[0]?.log;
  if (log) {
    const dir = path.dirname(log);
    return dir === '.' ? '' : dir;
  }
  return rutaRelativaSegura(c.rutaRelativa);
}

export const urlReporte = (proyecto, auditoria, id) =>
  `/api/reportes/${encodeURIComponent(proyecto)}/${encodeURIComponent(auditoria)}/${id.split('/').map(encodeURIComponent).join('/')}`;

/** ¿La tarea activa es el análisis de esta carpeta? */
export function analisisEnCurso(tareaActiva, proyecto, auditoria, rutaRelativa) {
  const p = tareaActiva?.tipo === 'analisis' ? tareaActiva.parametros : null;
  return Boolean(
    p &&
      p.proyecto.toLowerCase() === proyecto.toLowerCase() &&
      p.auditoria.toLowerCase() === auditoria.toLowerCase() &&
      mismaRuta(p.carpeta, rutaRelativa),
  );
}

/** Lee la auditoría (lanza 409 si sigue en curso, 404 si no tiene resumen). */
export async function abrirAuditoria(outputBase, proyecto, auditoria) {
  const ruta = await resolverAuditoria(outputBase, proyecto, auditoria);
  return leerAuditoria(ruta);
}

export async function obtenerDetalle({ outputBase, proyecto, auditoria, tareaActiva, maxProfundidad }) {
  const a = await abrirAuditoria(outputBase, proyecto, auditoria);
  const { resumen, rutaAuditoria } = a;
  const instante = instanteAuditoria({ nombreCarpeta: a.nombreCarpeta, resumen });

  const carpetas = [];
  for (const c of resumen.carpetasConErrores) {
    const carpetaReplicada = carpetaReplicadaDe(c);
    const claude = await estadoClaudeCarpeta({
      rutaAuditoria,
      carpetaReplicada,
      rutaRelativa: c.rutaRelativa,
      procesando: analisisEnCurso(tareaActiva, proyecto, auditoria, c.rutaRelativa),
      maxProfundidad,
      urlDe: (id) => urlReporte(proyecto, auditoria, id),
    });
    const archivos = (c.archivos ?? []).map((x) => ({
      origen: x.origen ?? null,
      identidad: identidadDeArchivo(x).ruta,
      clave: identidadDeArchivo(x).clave,
      log: x.log ?? null,
      estadoRevision: x.estadoRevision ?? null,
      motivoIncompleta: x.motivoIncompleta ?? null,
      erroresUnicos: x.erroresUnicos ?? 0,
      ocurrencias: x.ocurrencias ?? 0,
      errores: (x.errores ?? []).map((e) => ({ patronId: e.patronId, count: e.count, lineasOcurrencia: e.lineasOcurrencia })),
    }));
    carpetas.push({
      rutaRelativa: c.rutaRelativa,
      rutaNormalizada: normalizarRutaRelativa(c.rutaRelativa),
      carpetaReplicada,
      claude,
      archivos,
      totales: {
        archivos: archivos.length,
        erroresUnicos: archivos.reduce((t, x) => t + x.erroresUnicos, 0),
        ocurrencias: archivos.reduce((t, x) => t + x.ocurrencias, 0),
      },
    });
  }
  carpetas.sort((x, y) => x.rutaNormalizada.localeCompare(y.rutaNormalizada));

  return {
    auditoria: {
      proyecto,
      nombre: a.nombreCarpeta,
      estado: a.estadoCarpeta,
      programa: resumen.programa ?? null,
      rutaAplicativo: resumen.rutaAplicativo ?? null,
      timestamp: instante?.timestamp ?? null,
      fechaISO: instante?.fecha ?? null,
      error: resumen.error ?? null,
      parametros: resumen.parametros ?? null,
      patronesActivos: resumen.patronesActivos ?? [],
      totales: resumen.totales ?? null,
      advertencias: resumen.advertencias ?? [],
      revisionesIncompletasSinErrores: resumen.revisionesIncompletasSinErrores ?? [],
    },
    carpetas,
  };
}

/** Bloques de error de un log replicado (por stream, vía el parser del Módulo 2). */
export async function obtenerBloques({ outputBase, proyecto, auditoria, log }) {
  if (typeof log !== 'string' || !log) throw new ApiError(400, 'PARAMETRO_REQUERIDO', 'Falta el parámetro "log"');
  const { resumen, rutaAuditoria } = await abrirAuditoria(outputBase, proyecto, auditoria);
  const archivo = resumen.carpetasConErrores.flatMap((c) => c.archivos ?? []).find((x) => mismaRuta(x.origen, log));
  if (!archivo?.log) throw errorNoEncontrado('LOG_NO_ENCONTRADO', `El log "${log}" no tiene errores en esta auditoría`);
  const parsed = await parseLogRevision(rutaDentroDeAuditoria(rutaAuditoria, archivo.log));
  return { origen: archivo.origen, log: archivo.log, cabecera: parsed.cabecera, errores: parsed.errores };
}
