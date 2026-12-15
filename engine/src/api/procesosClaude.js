// Registro de los procesos de Claude CLI en curso, para no dejarlos huérfanos en un cierre forzado
// (docs/plan-modulo-5.md §2). Solo observa: argumentos, salida, timeout y resultado son los del Módulo 2.
import { spawn } from 'node:child_process';
import { ejecutarClaude, terminarArbol } from '../claude/ejecutorClaude.js';

/** Espera máxima a que los procesos terminen tras matarlos. */
const ESPERA_TERMINAR_MS = 2000;

/** Espera a `promesa` como máximo `ms`, sin dejar temporizadores vivos. */
export async function esperarComoMaximo(promesa, ms) {
  let temporizador;
  await Promise.race([promesa, new Promise((r) => (temporizador = setTimeout(r, ms)))]);
  clearTimeout(temporizador);
}

/**
 * @returns {{ ejecutor: Function, activos: Set<import('node:child_process').ChildProcess>, terminarPendientes: () => Promise<void> }}
 *   `ejecutor` sustituye a `ejecutarClaude` con el mismo contrato.
 */
export function crearRastreadorClaude({ ejecutar = ejecutarClaude, spawnFn = spawn, terminar = terminarArbol } = {}) {
  const activos = new Set();

  const ejecutor = (opciones) => {
    const lanzar = opciones.spawnFn ?? spawnFn;
    let registrado = false;
    return ejecutar({
      ...opciones,
      spawnFn: (...args) => {
        const hijo = lanzar(...args);
        // El primero es Claude; tras un timeout el Módulo 2 usa el mismo spawnFn para taskkill, que no se rastrea.
        if (!registrado) {
          registrado = true;
          activos.add(hijo);
          hijo.once('close', () => activos.delete(hijo));
          hijo.once('error', () => {
            if (hijo.pid === undefined) activos.delete(hijo); // no llegó a arrancar
          });
        }
        return hijo;
      },
    });
  };

  const terminarPendientes = async () => {
    const cierres = [...activos].map((hijo) => {
      const cerrado = new Promise((r) => hijo.once('close', r));
      terminar(hijo);
      return cerrado;
    });
    if (cierres.length) await esperarComoMaximo(Promise.all(cierres), ESPERA_TERMINAR_MS);
  };

  return { ejecutor, activos, terminarPendientes };
}
