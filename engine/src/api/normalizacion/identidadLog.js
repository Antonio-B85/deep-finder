// Normalización de identidad de un log (docs/plan-modulo-3.md §4): ruta relativa + nombre base.
// La clave combina carpeta y nombre, así `client/x/app.log` y `server/y/app.log` nunca se mezclan,
// y el mismo log en distintas auditorías comparte clave.
import path from 'node:path';
import { segmentosRuta } from '../../naming/naming.js';
import { errorRutaInvalida } from '../errores.js';

/** `<base>_<HORA>_<DDMMAAAA>_revision_<estado>[_n].log` (nombre que escribe el Módulo 1). */
export const REGEX_LOG_REPLICADO = /^(.+)_(\d{6})_(\d{8})_revision_(exitosa|incompleta)(?:_(\d+))?\.log$/i;

/** Ruta relativa con `/`, sin segmentos vacíos ni `.`; rechaza `..`. Raíz → `''`. */
export function normalizarRutaRelativa(ruta) {
  const segmentos = segmentosRuta(ruta);
  if (segmentos.some((s) => s === '..')) throw errorRutaInvalida(`Ruta relativa no permitida: ${ruta}`);
  return segmentos.join('/');
}

function construir(carpeta, nombre, extra) {
  const ruta = carpeta ? `${carpeta}/${nombre}` : nombre;
  return { clave: ruta.toLowerCase(), ruta, carpeta, nombre, ...extra };
}

/** Identidad a partir de `archivo.origen` del resumen (ruta original con extensión). */
export function identidadDesdeOrigen(origen) {
  const ruta = normalizarRutaRelativa(origen);
  if (!ruta) throw errorRutaInvalida('Ruta de origen vacía');
  const segmentos = ruta.split('/');
  const nombre = segmentos.pop();
  return construir(segmentos.join('/'), nombre, { inferida: false });
}

/**
 * Respaldo cuando el resumen no trae `origen`: se limpia el nombre del .log replicado.
 * La extensión original no se conoce: se asume `.log` y se marca `inferida`.
 */
export function identidadDesdeLogReplicado(rutaLog) {
  const ruta = normalizarRutaRelativa(rutaLog);
  if (!ruta) throw errorRutaInvalida('Ruta de log vacía');
  const segmentos = ruta.split('/');
  const archivo = segmentos.pop();
  const m = REGEX_LOG_REPLICADO.exec(archivo);
  const nombre = m ? `${m[1]}.log` : archivo;
  return construir(segmentos.join('/'), nombre, { inferida: true });
}

/** Identidad de una entrada de `carpetasConErrores[].archivos[]`, con referencia al original. */
export function identidadDeArchivo(archivo) {
  const id = archivo?.origen ? identidadDesdeOrigen(archivo.origen) : identidadDesdeLogReplicado(archivo?.log ?? '');
  return { ...id, origen: archivo?.origen ?? null, logReplicado: archivo?.log ?? null };
}

/** Ruta relativa en formato del sistema (para unir con `path.join`). */
export const aRutaSistema = (rutaNormalizada) => rutaNormalizada.split('/').join(path.sep);
