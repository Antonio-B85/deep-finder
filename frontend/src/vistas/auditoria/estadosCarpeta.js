// Único mapa de estados de carpeta (Auditoría). Las etiquetas viven aquí; los colores, en tokens.css
// mediante la clase `estado--*` (variable --color-estado). Claves = `claude.estado` del Módulo 3.
export const ESTADOS_CARPETA = Object.freeze({
  pendiente: Object.freeze({ etiqueta: 'No procesado', clase: 'estado--pendiente' }),
  procesando: Object.freeze({ etiqueta: 'En proceso', clase: 'estado--procesando' }),
  completado: Object.freeze({ etiqueta: 'Completado', clase: 'estado--completado' }),
  fallido: Object.freeze({ etiqueta: 'Fallido', clase: 'estado--fallido' }),
});

/** Descriptor de un estado; uno desconocido se trata como "No procesado". */
export const estadoCarpeta = (estado) => ESTADOS_CARPETA[estado] ?? ESTADOS_CARPETA.pendiente;

/** Reglas de habilitación de los botones de una carpeta. */
export function accionesCarpeta(estado, { hayHtml = false, otraTareaActiva = false } = {}) {
  return {
    puedeProcesar: estado !== 'procesando' && !otraTareaActiva,
    puedeAbrir: estado === 'completado' && hayHtml,
  };
}
