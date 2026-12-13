// Ejecución con concurrencia limitada y cancelable (AbortSignal).

/** Error con la forma de un aborto de fetch (`name === 'AbortError'`). */
export function errorAbortado() {
  const e = new Error('Operación cancelada');
  e.name = 'AbortError';
  return e;
}

export const esAbortado = (e) => e?.name === 'AbortError';

/**
 * Ejecuta `fn(item, indice)` sobre `items` con como mucho `limite` llamadas a la vez, conservando el orden.
 * Si `signal` se aborta no se despachan más elementos y la promesa se rechaza con AbortError.
 */
export async function mapaConcurrente(items, limite, fn, { signal } = {}) {
  if (signal?.aborted) throw errorAbortado();
  const salida = new Array(items.length);
  let siguiente = 0;
  const trabajador = async () => {
    while (siguiente < items.length) {
      if (signal?.aborted) throw errorAbortado();
      const k = siguiente++;
      salida[k] = await fn(items[k], k);
    }
  };
  const n = Math.max(1, Math.min(limite, items.length));
  await Promise.all(Array.from({ length: items.length ? n : 0 }, trabajador));
  if (signal?.aborted) throw errorAbortado();
  return salida;
}
