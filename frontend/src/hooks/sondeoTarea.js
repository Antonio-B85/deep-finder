// Sondeo de una tarea del Módulo 3 (GET /api/tareas/:id) sin timeout de cliente:
// sigue mientras el backend diga `ejecutando`. Solo falla ante un error real de la API
// o tras `fallosPermitidos` fallos de conexión seguidos.
import { obtenerTarea } from '../api/lectura.js';
import { FALLOS_SONDEO_PERMITIDOS } from '../config.js';

/**
 * @param {object} o
 * @param {string} o.id id de la tarea
 * @param {number} o.intervaloMs pausa entre consultas
 * @param {(tarea: object) => void} [o.alActualizar] cada respuesta correcta
 * @param {(tarea: object) => void} [o.alTerminar] estado completada | fallida
 * @param {(error: Error) => void} [o.alFallar] error real de la API o sin conexión
 * @param {(id: string) => Promise<{tarea: object}>} [o.obtener] inyectable en pruebas
 * @param {number} [o.fallosPermitidos]
 * @returns {() => void} cancelar
 */
export function sondearTarea({
  id,
  intervaloMs,
  alActualizar,
  alTerminar,
  alFallar,
  obtener = obtenerTarea,
  fallosPermitidos = FALLOS_SONDEO_PERMITIDOS,
}) {
  let cancelado = false;
  let temporizador = null;
  let fallosSeguidos = 0;

  const programar = () => {
    if (!cancelado) temporizador = setTimeout(ciclo, intervaloMs);
  };

  async function ciclo() {
    if (cancelado) return;
    let tarea;
    try {
      ({ tarea } = await obtener(id));
    } catch (e) {
      if (cancelado) return;
      if (e?.code === 'SIN_CONEXION') {
        fallosSeguidos += 1;
        if (fallosSeguidos >= fallosPermitidos) alFallar?.(e);
        else programar();
        return;
      }
      alFallar?.(e);
      return;
    }
    if (cancelado) return;
    fallosSeguidos = 0;
    alActualizar?.(tarea);
    if (tarea?.estado && tarea.estado !== 'ejecutando') {
      alTerminar?.(tarea);
      return;
    }
    programar();
  }

  ciclo();
  return () => {
    cancelado = true;
    clearTimeout(temporizador);
  };
}
