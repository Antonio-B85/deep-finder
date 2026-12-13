// Borrador de la configuración editable (funciones puras). Mismas reglas que valida el Módulo 3
// (engine/src/api/servicios/configServicio.js + loadConfig); el servidor vuelve a validar siempre.

/** Únicas claves que se pueden enviar en PUT /api/config. */
export const CLAVES_EDITABLES = Object.freeze(['tamanoMaximoArchivoMB', 'lineasContextoPrevio', 'maxLineasBloque', 'extensionesValidas', 'patrones']);

/** Campos numéricos del motor con sus límites (iguales a los del Módulo 3). */
export const CAMPOS_MOTOR = Object.freeze([
  Object.freeze({
    clave: 'tamanoMaximoArchivoMB',
    etiqueta: 'Tamaño máximo de archivo (MB)',
    ayuda: 'Los logs más grandes se revisan hasta este límite. Mayor que 0 y como máximo 10240.',
    min: 0,
    minExclusivo: true,
    max: 10240,
    entero: false,
  }),
  Object.freeze({
    clave: 'lineasContextoPrevio',
    etiqueta: 'Líneas de contexto previo',
    ayuda: 'Líneas anteriores al error que se copian en cada bloque. Entero de 0 a 1000.',
    min: 0,
    max: 1000,
    entero: true,
  }),
  Object.freeze({
    clave: 'maxLineasBloque',
    etiqueta: 'Máximo de líneas por bloque',
    ayuda: 'Tope de líneas de cada bloque de error. Entero de 1 a 10000.',
    min: 1,
    max: 10000,
    entero: true,
  }),
]);

export const LIMITE_EXTENSIONES = 100;
export const LIMITE_PATRONES = 200;
const REGEX_EXTENSION = /^\.[a-z0-9_-]{1,16}$/;
const REGEX_FLAGS = /^[dimsuv]*$/;

let secuencia = 0;
const nuevaClave = () => `p${++secuencia}`;

/** Borrador editable a partir de `editable` del servidor (números como texto para no perder lo que se escribe). */
export function crearBorrador(editable) {
  const e = editable ?? {};
  return {
    tamanoMaximoArchivoMB: String(e.tamanoMaximoArchivoMB ?? ''),
    lineasContextoPrevio: String(e.lineasContextoPrevio ?? ''),
    maxLineasBloque: String(e.maxLineasBloque ?? ''),
    extensionesValidas: [...(e.extensionesValidas ?? [])],
    patrones: (e.patrones ?? []).map((p) => ({ clave: nuevaClave(), id: p.id ?? '', regex: p.regex ?? '', flags: p.flags ?? '', activo: p.activo !== false })),
  };
}

/** Patrón vacío para «Añadir patrón». */
export const patronNuevo = () => ({ clave: nuevaClave(), id: '', regex: '', flags: '', activo: true });

/** `log` / `.LOG ` → `.log` (misma normalización que el Módulo 3). */
export function normalizarExtension(texto) {
  const t = String(texto ?? '').trim();
  if (!t) return '';
  return (t.startsWith('.') ? t : `.${t}`).toLowerCase();
}

/** Error de una extensión nueva respecto a la lista actual (null si se puede añadir). */
export function errorExtension(texto, lista) {
  const e = normalizarExtension(texto);
  if (!e) return 'Escribe una extensión, por ejemplo .log';
  if (!REGEX_EXTENSION.test(e)) return `Extensión no válida: "${texto}" (solo letras, números, "_" o "-", máximo 16)`;
  if (lista.includes(e)) return `La extensión ${e} ya está en la lista`;
  if (lista.length >= LIMITE_EXTENSIONES) return `Máximo ${LIMITE_EXTENSIONES} extensiones`;
  return null;
}

const numeroDe = (texto) => (String(texto).trim() === '' ? NaN : Number(texto));

/** Valor numérico de un campo del motor, o el texto de error. */
export function validarNumero(campo, texto) {
  const n = numeroDe(texto);
  if (!Number.isFinite(n)) return { error: 'Escribe un número' };
  if (campo.entero && !Number.isInteger(n)) return { error: 'Debe ser un número entero' };
  if (campo.minExclusivo ? n <= campo.min : n < campo.min) return { error: campo.minExclusivo ? `Debe ser mayor que ${campo.min}` : `Debe ser como mínimo ${campo.min}` };
  if (n > campo.max) return { error: `No puede superar ${campo.max}` };
  return { valor: n };
}

/** Error de compilación de una regex con sus flags (g e y se ignoran, como en el motor), o null. */
export function errorRegex(regex, flags) {
  if (!String(regex ?? '')) return 'La expresión es obligatoria';
  if (!REGEX_FLAGS.test(String(flags ?? ''))) return 'Flags no válidos: solo d, i, m, s, u, v';
  try {
    new RegExp(regex, String(flags ?? '').replace(/[gy]/g, ''));
    return null;
  } catch (e) {
    return `Expresión no válida: ${e.message}`;
  }
}

/**
 * Errores del borrador por campo.
 * @returns {{ general: string[], motor: Record<string,string>, extensiones: string|null, patrones: Record<string, { id?: string, regex?: string, flags?: string }> }}
 */
export function validarBorrador(b) {
  const errores = { general: [], motor: {}, extensiones: null, patrones: {} };
  for (const campo of CAMPOS_MOTOR) {
    const r = validarNumero(campo, b[campo.clave]);
    if (r.error) errores.motor[campo.clave] = r.error;
  }
  if (!b.extensionesValidas.length) errores.extensiones = 'Debe quedar al menos una extensión';

  if (!b.patrones.length) errores.general.push('Debe quedar al menos un patrón');
  else if (!b.patrones.some((p) => p.activo)) errores.general.push('Debe quedar al menos un patrón activo');
  if (b.patrones.length > LIMITE_PATRONES) errores.general.push(`Máximo ${LIMITE_PATRONES} patrones`);

  const ids = b.patrones.map((p) => p.id.trim().toLowerCase());
  b.patrones.forEach((p, i) => {
    const e = {};
    if (!p.id.trim()) e.id = 'El identificador es obligatorio';
    else if (ids.indexOf(ids[i]) !== i) e.id = `Identificador repetido: ${p.id.trim()}`;
    if (!REGEX_FLAGS.test(p.flags)) e.flags = 'Solo d, i, m, s, u, v';
    const r = errorRegex(p.regex, REGEX_FLAGS.test(p.flags) ? p.flags : '');
    if (r) e.regex = r;
    if (Object.keys(e).length) errores.patrones[p.clave] = e;
  });
  return errores;
}

export const hayErrores = (e) =>
  e.general.length > 0 || Object.keys(e.motor).length > 0 || Boolean(e.extensiones) || Object.keys(e.patrones).length > 0;

const patronPlano = (p) => ({ id: p.id.trim(), regex: p.regex, flags: p.flags, activo: p.activo });

/**
 * Parcial para PUT /api/config: SOLO las claves editables que cambiaron respecto a `original`
 * (nunca `soloLectura`). Supone un borrador ya validado.
 */
export function diferencias(original, b) {
  const o = original ?? {};
  const parcial = {};
  for (const campo of CAMPOS_MOTOR) {
    const n = numeroDe(b[campo.clave]);
    if (Number.isFinite(n) && n !== o[campo.clave]) parcial[campo.clave] = n;
  }
  if (JSON.stringify(b.extensionesValidas) !== JSON.stringify(o.extensionesValidas ?? [])) parcial.extensionesValidas = [...b.extensionesValidas];
  const patrones = b.patrones.map(patronPlano);
  const originales = (o.patrones ?? []).map((p) => ({ id: p.id, regex: p.regex, flags: p.flags ?? '', activo: p.activo !== false }));
  if (JSON.stringify(patrones) !== JSON.stringify(originales)) parcial.patrones = patrones;
  return parcial;
}

/** Nombres legibles de las claves cambiadas (para «Cambios sin guardar»). */
export const ETIQUETAS_CLAVES = Object.freeze({
  tamanoMaximoArchivoMB: 'tamaño máximo',
  lineasContextoPrevio: 'líneas de contexto',
  maxLineasBloque: 'líneas por bloque',
  extensionesValidas: 'extensiones',
  patrones: 'patrones',
});

/**
 * Parámetros de solo lectura que se muestran (lista blanca): cualquier otra clave de `soloLectura`
 * (p. ej. la sección interna de Claude) no se muestra nunca.
 */
export function soloLecturaVisible(soloLectura) {
  const s = soloLectura ?? {};
  return {
    carpetasExcluidas: Array.isArray(s.carpetasExcluidas) ? [...s.carpetasExcluidas] : [],
    aceptarLogsRotados: typeof s.aceptarLogsRotados === 'boolean' ? s.aceptarLogsRotados : null,
  };
}
