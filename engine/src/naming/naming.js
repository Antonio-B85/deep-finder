// Reglas de nombres en disco (CLAUDE.md §3, §4 y §5).
import path from 'node:path';

const CARACTERES_PROHIBIDOS = /[<>:"/\\|?*\x00-\x1f]/g;
const NOMBRES_RESERVADOS = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/** Convierte cualquier texto en un nombre de archivo/carpeta válido en Windows. */
export function sanitizeName(nombre, reemplazo = '_') {
  let limpio = String(nombre ?? '').replace(CARACTERES_PROHIBIDOS, reemplazo);
  limpio = limpio.replace(/[. ]+$/, '');
  if (!limpio) return reemplazo;
  const raiz = limpio.split('.')[0];
  if (NOMBRES_RESERVADOS.test(raiz)) limpio = `${reemplazo}${limpio}`;
  return limpio;
}

const dos = (n) => String(n).padStart(2, '0');

/** Hora `HHmmss` (24 h). */
export function formatHora(fecha) {
  return `${dos(fecha.getHours())}${dos(fecha.getMinutes())}${dos(fecha.getSeconds())}`;
}

/** Fecha `DDMMAAAA`. */
export function formatFecha(fecha) {
  return `${dos(fecha.getDate())}${dos(fecha.getMonth() + 1)}${String(fecha.getFullYear()).padStart(4, '0')}`;
}

/** `Auditoria_<HORA>_<DDMMAAAA>_<ESTADO>` con ESTADO = EXITOSA | FALLIDA | EN_CURSO. */
export function nombreCarpetaAuditoria(hora, fecha, estado) {
  return `Auditoria_${hora}_${fecha}_${estado}`;
}

/** Nombre del archivo original sin su última extensión, saneado. */
export function baseNombreLog(nombreArchivo) {
  const ext = path.extname(nombreArchivo);
  const base = ext ? nombreArchivo.slice(0, -ext.length) : nombreArchivo;
  return sanitizeName(base || nombreArchivo);
}

/** `<nombre_log>_<HORA>_<DDMMAAAA>_revision_<exitosa|incompleta>.log` */
export function nombreLogSalida(nombreLog, hora, fecha, estadoRevision) {
  return `${nombreLog}_${hora}_${fecha}_revision_${estadoRevision}.log`;
}

/** Separa una ruta relativa (con `\` o `/`) en segmentos no vacíos. */
export function segmentosRuta(rutaRelativa) {
  return String(rutaRelativa ?? '')
    .split(/[\\/]+/)
    .filter((s) => s && s !== '.');
}

/** Ruta relativa de carpeta con cada segmento saneado (para replicar en la salida). */
export function rutaRelativaSegura(rutaRelativa) {
  return segmentosRuta(rutaRelativa).map((s) => sanitizeName(s)).join(path.sep);
}

/**
 * `MEJORA_<RUTA_EN_MAYUSCULAS_CON_GUIONES_BAJOS>_<HORA>_<DDMMAAAA>_<COMPLETA|INCOMPLETA>.html`
 * La ruta es solo la de la carpeta del log (sin nombre ni extensión del .log); raíz → RAIZ.
 */
export function nombreReporteMejora(rutaRelativaCarpeta, hora, fecha, completo) {
  const segmentos = segmentosRuta(rutaRelativaCarpeta).map((s) =>
    s.replace(CARACTERES_PROHIBIDOS, '_').toUpperCase(),
  );
  const ruta = segmentos.length ? segmentos.join('_') : 'RAIZ';
  return `MEJORA_${ruta}_${hora}_${fecha}_${completo ? 'COMPLETA' : 'INCOMPLETA'}.html`;
}
