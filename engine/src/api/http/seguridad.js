// Host, Origin/CORS y lectura acotada del cuerpo JSON (docs/plan-modulo-3.md §2).
import { ApiError } from '../errores.js';

const METODOS_CORS = 'GET, POST, PUT, DELETE, OPTIONS';

/** Rechaza Host ajenos (anti DNS-rebinding): solo `localhost`/`127.0.0.1` con el puerto real. */
export function comprobarHost(req, puerto) {
  const host = String(req.headers.host ?? '').toLowerCase();
  const permitidos = [`localhost:${puerto}`, `127.0.0.1:${puerto}`];
  if (!permitidos.includes(host)) {
    throw new ApiError(403, 'HOST_NO_PERMITIDO', `Host no permitido: ${host || '(vacío)'}`);
  }
}

/**
 * Aplica la política CORS. Devuelve las cabeceras a añadir a la respuesta.
 * Sin `Origin` (curl, navegación directa) → se permite sin cabeceras CORS.
 * Los orígenes del propio servidor se aceptan siempre.
 */
export function cabecerasCors(req, origenesPermitidos, puerto) {
  const origen = req.headers.origin;
  if (origen === undefined) return {};
  const propios = [`http://localhost:${puerto}`, `http://127.0.0.1:${puerto}`];
  if (!origenesPermitidos.includes(origen) && !propios.includes(origen)) {
    throw new ApiError(403, 'ORIGEN_NO_PERMITIDO', `Origen no permitido: ${origen}`);
  }
  return {
    'Access-Control-Allow-Origin': origen,
    Vary: 'Origin',
    'Access-Control-Allow-Methods': METODOS_CORS,
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '600',
  };
}

/** Lee el cuerpo como JSON exigiendo `Content-Type: application/json` y un tamaño máximo. */
export async function leerCuerpoJson(req, maxBytes) {
  const tipo = String(req.headers['content-type'] ?? '').toLowerCase();
  if (!/^application\/json\s*(;|$)/.test(tipo)) {
    throw new ApiError(415, 'TIPO_NO_SOPORTADO', 'El cuerpo debe enviarse como application/json');
  }
  const declarado = Number(req.headers['content-length']);
  if (Number.isFinite(declarado) && declarado > maxBytes) {
    throw new ApiError(413, 'CUERPO_DEMASIADO_GRANDE', `El cuerpo supera ${maxBytes} bytes`);
  }
  const partes = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) throw new ApiError(413, 'CUERPO_DEMASIADO_GRANDE', `El cuerpo supera ${maxBytes} bytes`);
    partes.push(chunk);
  }
  const texto = Buffer.concat(partes).toString('utf8').replace(/^﻿/, '');
  if (!texto.trim()) return {};
  try {
    return JSON.parse(texto);
  } catch (e) {
    throw new ApiError(400, 'JSON_INVALIDO', `JSON inválido: ${e.message}`);
  }
}
