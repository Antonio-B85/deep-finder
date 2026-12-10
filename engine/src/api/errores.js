// Error de la API con código HTTP y código estable para el frontend (docs/plan-modulo-3.md §2).

export class ApiError extends Error {
  /**
   * @param {number} status código HTTP
   * @param {string} code código estable (p. ej. `TAREA_EN_CURSO`)
   * @param {string} mensaje texto legible
   * @param {object} [detalle] datos extra para el cliente
   */
  constructor(status, code, mensaje, detalle) {
    super(mensaje);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.detalle = detalle;
  }
}

export const errorRutaInvalida = (mensaje, detalle) => new ApiError(400, 'RUTA_INVALIDA', mensaje, detalle);
export const errorNoEncontrado = (code, mensaje, detalle) => new ApiError(404, code, mensaje, detalle);
