// Hook React sobre sondearTarea: arranca cuando hay `id` y se detiene al desmontar o cambiar de tarea.
import { useEffect, useRef } from 'react';
import { sondearTarea } from './sondeoTarea.js';

export function useSondeoTarea(id, intervaloMs, { alActualizar, alTerminar, alFallar } = {}) {
  const callbacks = useRef({ alActualizar, alTerminar, alFallar });
  callbacks.current = { alActualizar, alTerminar, alFallar };

  useEffect(() => {
    if (!id) return undefined;
    return sondearTarea({
      id,
      intervaloMs,
      alActualizar: (t) => callbacks.current.alActualizar?.(t),
      alTerminar: (t) => callbacks.current.alTerminar?.(t),
      alFallar: (e) => callbacks.current.alFallar?.(e),
    });
  }, [id, intervaloMs]);
}
