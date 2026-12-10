// Respuestas JSON y traducción de errores a códigos HTTP (docs/plan-modulo-3.md §2).
import { ApiError } from '../errores.js';

export function enviarJson(res, status, cuerpo, cabeceras = {}) {
  const texto = cuerpo === undefined ? '' : JSON.stringify(cuerpo);
  res.writeHead(status, {
    ...(texto ? { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(texto) } : {}),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...cabeceras,
  });
  res.end(texto);
}

/** Errores conocidos de los Módulos 1/2 → código HTTP. */
const MAPA_CODIGOS = {
  CONFIG_INVALIDA: 400,
  AUDITORIA_EN_CURSO: 409,
  AUDITORIA_NO_EXISTE: 404,
  SIN_RESUMEN: 404,
  CARPETA_NO_ENCONTRADA: 422,
  LOG_NO_ENCONTRADO: 404,
  LOG_INVALIDO: 422,
};

/** Convierte cualquier error en `{ status, cuerpo }` con el formato único de la API. */
export function describirErrorHttp(e) {
  if (e instanceof ApiError) {
    return {
      status: e.status,
      cuerpo: { error: { code: e.code, mensaje: e.message, ...(e.detalle !== undefined ? { detalle: e.detalle } : {}) } },
    };
  }
  const status = MAPA_CODIGOS[e?.code];
  if (status) return { status, cuerpo: { error: { code: e.code, mensaje: e.message } } };
  return { status: 500, cuerpo: { error: { code: 'ERROR_INTERNO', mensaje: 'Error interno del servidor' } } };
}

export function enviarError(res, e, cabeceras = {}) {
  const { status, cuerpo } = describirErrorHttp(e);
  if (status === 500) console.error('[deep-finder api]', e);
  if (res.headersSent) {
    res.destroy();
    return;
  }
  enviarJson(res, status, cuerpo, cabeceras);
}
