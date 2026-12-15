// Cliente HTTP mínimo para la API local del Módulo 3 (formato de error: { error: { code, mensaje, detalle } }).
import { API_BASE } from '../config.js';

export class ApiError extends Error {
  constructor({ status = 0, code = 'ERROR_DESCONOCIDO', mensaje = 'Error desconocido', detalle = null } = {}) {
    super(mensaje);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.mensaje = mensaje;
    this.detalle = detalle;
  }

  /** Fallo de red (servidor apagado, conexión rechazada…). */
  get esConexion() {
    return this.code === 'SIN_CONEXION';
  }

  /** Error interno del servidor (5xx). */
  get esServidor() {
    return this.status >= 500;
  }
}

/** Codifica cada segmento de una ruta de API. */
export const seg = (texto) => encodeURIComponent(String(texto));

/**
 * Petición JSON a la API. Lanza ApiError en cualquier fallo.
 * @param {string} ruta ruta que empieza por /api
 * @param {{ method?: string, body?: unknown, signal?: AbortSignal }} [o]
 */
export async function fetchJson(ruta, { method = 'GET', body, signal } = {}) {
  const init = { method, signal, headers: { Accept: 'application/json' } };
  if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(API_BASE + ruta, init);
  } catch (e) {
    if (e?.name === 'AbortError') throw e;
    throw new ApiError({
      code: 'SIN_CONEXION',
      mensaje: `No se pudo conectar con el servidor local (${API_BASE || window.location.origin}). Comprueba que Deep Finder está en marcha (bin\\deep-finder.cmd o "npm run servidor").`,
    });
  }
  const texto = await res.text();
  let json = null;
  if (texto) {
    try {
      json = JSON.parse(texto);
    } catch {
      json = null;
    }
  }
  if (!res.ok) {
    const e = json?.error;
    throw new ApiError({
      status: res.status,
      code: e?.code ?? `HTTP_${res.status}`,
      mensaje: e?.mensaje ?? `El servidor respondió ${res.status}`,
      detalle: e?.detalle ?? null,
    });
  }
  return json;
}
