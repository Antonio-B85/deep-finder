// Formatos de presentación (puros, sin Date para no depender de la zona horaria).

const dos = (n) => String(n).padStart(2, '0');

/** 'AAAA-MM-DDTHH:mm:ss' (hora local normalizada por el Módulo 3) → 'DD/MM/AAAA HH:mm:ss'. */
export function fechaHora(timestamp) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/.exec(String(timestamp ?? ''));
  if (!m) return 'Sin fecha';
  const [, a, mes, d, h, mi, s] = m;
  return `${d}/${mes}/${a} ${h}:${mi}:${s}`;
}

/** Milisegundos → 'mm:ss' (o 'h:mm:ss' a partir de una hora). */
export function mmss(ms) {
  const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h ? `${h}:${dos(m)}:${dos(s)}` : `${dos(m)}:${dos(s)}`;
}

/** Milisegundos → '4,2 s'. */
export function segundos(ms) {
  return `${((Number(ms) || 0) / 1000).toFixed(1).replace('.', ',')} s`;
}

/** Hora local de reloj 'HH:mm:ss' de un Date. */
export function horaReloj(fecha = new Date()) {
  return `${dos(fecha.getHours())}:${dos(fecha.getMinutes())}:${dos(fecha.getSeconds())}`;
}

/** Ruta relativa de carpeta para mostrar ('' → '(raíz)'). */
export const rutaVisible = (ruta) => (ruta ? String(ruta) : '(raíz)');

/** Último segmento de una ruta con `\` o `/`. */
export function nombreArchivo(ruta) {
  const partes = String(ruta ?? '').split(/[\\/]+/).filter(Boolean);
  return partes.at(-1) ?? '';
}

/** Número con separador de miles español. */
export const numero = (n) => (Number(n) || 0).toLocaleString('es-ES');

/** Lista de líneas '12, 40, 88…' (con elipsis si hay más ocurrencias). */
export function listaLineas(lineas = [], hayMas = false) {
  const texto = lineas.join(', ');
  return hayMas ? `${texto}…` : texto;
}
