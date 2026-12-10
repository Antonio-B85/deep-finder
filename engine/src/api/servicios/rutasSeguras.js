// Resolución de rutas recibidas por URL dentro de la carpeta base de salida (anti path traversal).
import fs from 'node:fs/promises';
import path from 'node:path';
import { CARPETA_RESPUESTAS } from '../../analysis/runAnalisis.js';
import { ApiError, errorNoEncontrado, errorRutaInvalida } from '../errores.js';
import { REGEX_AUDITORIA } from '../normalizacion/tiempo.js';

/** Regex de los informes del Módulo 2 (se tolera FALLIDA además de COMPLETA|INCOMPLETA). */
export const REGEX_MEJORA = /^MEJORA_(.+)_(\d{6})_(\d{8})_(COMPLETA|INCOMPLETA|FALLIDA)(?:_(\d+))?\.html$/;

const insensible = process.platform === 'win32';
const comparable = (r) => (insensible ? r.toLowerCase() : r);

/** ¿`objetivo` está estrictamente dentro de `base`? (sin distinguir mayúsculas en Windows) */
export function dentroDe(base, objetivo) {
  const b = comparable(path.resolve(base));
  const o = comparable(path.resolve(objetivo));
  return o.startsWith(b.endsWith(path.sep) ? b : b + path.sep);
}

/** Un solo segmento de nombre seguro (proyecto, auditoría). */
export function validarSegmento(nombre, que) {
  if (typeof nombre !== 'string' || !nombre || nombre.length > 255 || nombre === '.' || nombre === '..' || /[\\/:\0]/.test(nombre)) {
    throw errorRutaInvalida(`${que} no válido: ${JSON.stringify(nombre)}`);
  }
  return nombre;
}

async function realpathSeguro(ruta) {
  try {
    return await fs.realpath(ruta);
  } catch {
    return null;
  }
}

async function esCarpeta(ruta) {
  try {
    return (await fs.stat(ruta)).isDirectory();
  } catch {
    return false;
  }
}

/** Carpeta de un proyecto, comprobada contra la base real. */
export async function resolverProyecto(outputBase, proyecto) {
  validarSegmento(proyecto, 'Proyecto');
  const ruta = path.join(outputBase, proyecto);
  const real = await realpathSeguro(ruta);
  const base = await realpathSeguro(outputBase);
  if (!real || !base || !dentroDe(base, real) || !(await esCarpeta(real))) {
    throw errorNoEncontrado('PROYECTO_NO_EXISTE', `No existe el proyecto: ${proyecto}`);
  }
  return ruta;
}

/** Carpeta `Auditoria_...` de un proyecto. */
export async function resolverAuditoria(outputBase, proyecto, auditoria) {
  const rutaProyecto = await resolverProyecto(outputBase, proyecto);
  validarSegmento(auditoria, 'Auditoría');
  if (!REGEX_AUDITORIA.test(auditoria)) throw errorRutaInvalida(`Nombre de auditoría no válido: ${auditoria}`);
  const ruta = path.join(rutaProyecto, auditoria);
  const real = await realpathSeguro(ruta);
  const realProyecto = await realpathSeguro(rutaProyecto);
  if (!real || !dentroDe(realProyecto, real) || !(await esCarpeta(real))) {
    throw errorNoEncontrado('AUDITORIA_NO_EXISTE', `No existe la auditoría: ${proyecto}/${auditoria}`);
  }
  return ruta;
}

/**
 * Valida el identificador de un HTML (ruta relativa a la auditoría) y devuelve su ruta absoluta.
 * Debe quedar dentro de un `claude_response/` de esa auditoría, también tras resolver enlaces.
 */
export async function resolverHtmlReporte(rutaAuditoria, idHtml) {
  const id = String(idHtml ?? '');
  if (!id || id.includes('\0') || id.includes(':') || path.isAbsolute(id) || /^[\\/]/.test(id)) {
    throw errorRutaInvalida('Identificador de informe no válido');
  }
  const segmentos = id.split(/[\\/]+/).filter(Boolean);
  if (segmentos.some((s) => s === '..' || s === '.')) throw errorRutaInvalida('Identificador de informe no válido');

  const iClaude = segmentos.findIndex((s) => s.toLowerCase() === CARPETA_RESPUESTAS);
  const nombre = segmentos.at(-1);
  if (iClaude < 0 || iClaude === segmentos.length - 1 || !REGEX_MEJORA.test(nombre)) {
    throw errorNoEncontrado('REPORTE_NO_ENCONTRADO', 'El identificador no corresponde a un informe de claude_response');
  }

  const baseClaude = path.resolve(rutaAuditoria, ...segmentos.slice(0, iClaude + 1));
  const objetivo = path.resolve(rutaAuditoria, ...segmentos);
  if (!dentroDe(rutaAuditoria, baseClaude) || !dentroDe(baseClaude, objetivo)) {
    throw errorRutaInvalida('El informe queda fuera de claude_response');
  }

  const [realAuditoria, realBase, realObjetivo] = await Promise.all([
    realpathSeguro(rutaAuditoria),
    realpathSeguro(baseClaude),
    realpathSeguro(objetivo),
  ]);
  if (!realAuditoria || !realBase || !realObjetivo || !dentroDe(realAuditoria, realBase) || !dentroDe(realBase, realObjetivo)) {
    throw errorNoEncontrado('REPORTE_NO_ENCONTRADO', 'No existe el informe solicitado');
  }
  let st;
  try {
    st = await fs.lstat(realObjetivo);
  } catch {
    st = null;
  }
  if (!st?.isFile()) throw errorNoEncontrado('REPORTE_NO_ENCONTRADO', 'No existe el informe solicitado');
  return realObjetivo;
}

/** Ruta de un archivo relativo a la auditoría (p. ej. `archivo.log` del resumen), sin salir de ella. */
export function rutaDentroDeAuditoria(rutaAuditoria, relativa) {
  const objetivo = path.resolve(rutaAuditoria, String(relativa ?? ''));
  if (!dentroDe(rutaAuditoria, objetivo)) throw new ApiError(400, 'RUTA_INVALIDA', 'Ruta fuera de la auditoría');
  return objetivo;
}
