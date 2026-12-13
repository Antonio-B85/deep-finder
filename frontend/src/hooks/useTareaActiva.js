// Tarea activa del servidor (GET /api/tareas/actual), sondeada mientras el componente está montado.
// Es la fuente de verdad de Dashboard y Configuración: no depende del estado de otras pestañas,
// que se desmontan al cambiar de vista.
import { useCallback, useEffect, useRef, useState } from 'react';
import { obtenerTareaActual } from '../api/lectura.js';
import { esAbortado } from '../utilidades/concurrencia.js';

/**
 * @param {number} intervaloMs
 * @returns {{ tarea: object|null, cargada: boolean, sinConexion: boolean, refrescar: () => void }}
 */
export function useTareaActiva(intervaloMs) {
  const [estado, setEstado] = useState({ tarea: null, cargada: false, sinConexion: false });
  const disparo = useRef(() => {});

  useEffect(() => {
    let vivo = true;
    let temporizador = null;
    let control = null;

    const consultar = async () => {
      clearTimeout(temporizador);
      control?.abort();
      control = new AbortController();
      const propio = control;
      try {
        const { tarea = null } = (await obtenerTareaActual({ signal: propio.signal })) ?? {};
        if (!vivo || propio.signal.aborted) return;
        setEstado((prev) =>
          prev.cargada && !prev.sinConexion && mismaTarea(prev.tarea, tarea) ? prev : { tarea, cargada: true, sinConexion: false },
        );
      } catch (e) {
        if (!vivo || esAbortado(e) || propio.signal.aborted) return;
        // Sin conexión se conserva la última tarea conocida (no se desbloquea a ciegas).
        setEstado((prev) => (prev.sinConexion ? prev : { ...prev, cargada: true, sinConexion: true }));
      }
      if (vivo) temporizador = setTimeout(consultar, intervaloMs);
    };

    disparo.current = consultar;
    consultar();
    return () => {
      vivo = false;
      clearTimeout(temporizador);
      control?.abort();
      disparo.current = () => {};
    };
  }, [intervaloMs]);

  const refrescar = useCallback(() => disparo.current(), []);
  return { ...estado, refrescar };
}

/** Misma tarea y mismo estado (evita renders en cada sondeo). */
function mismaTarea(a, b) {
  if (!a || !b) return a === b;
  return a.id === b.id && a.estado === b.estado && a.fase === b.fase;
}
