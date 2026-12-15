// Arranque y cierre del servidor local, compartidos por `npm run servidor` y el lanzador (docs/plan-modulo-5.md §2).
import { RUTA_CONFIG_POR_DEFECTO } from '../config/loadConfig.js';
import { crearRastreadorClaude, esperarComoMaximo } from './procesosClaude.js';
import { leerConfigServidor } from './servicios/configServicio.js';
import { crearServidor } from './servidor.js';

/** Margen para que el Módulo 2 termine de escribir el informe INCOMPLETA tras matar a Claude. */
const ESPERA_INFORME_MS = 1000;

/** Fallo de arranque con un mensaje listo para mostrar. */
export class ErrorArranque extends Error {
  constructor(code, mensaje) {
    super(mensaje);
    this.name = 'ErrorArranque';
    this.code = code;
  }
}

/** Sección `servidor` de la configuración, con el puerto elegido por argumento si lo hay. */
export async function leerOpcionesServidor({ rutaConfig = RUTA_CONFIG_POR_DEFECTO, puerto } = {}) {
  try {
    const cfg = await leerConfigServidor(rutaConfig);
    return { ...cfg, puerto: Number.isInteger(puerto) ? puerto : cfg.puerto };
  } catch (e) {
    throw new ErrorArranque('CONFIG_INVALIDA', `Configuración inválida: ${e.message}`);
  }
}

/**
 * Crea el servidor y escucha solo en 127.0.0.1.
 * @returns {Promise<{ servidor: import('node:http').Server, rastreador: object, puerto: number }>}
 * @throws {ErrorArranque}
 */
export async function arrancarServidor({ outputBase, rutaConfig = RUTA_CONFIG_POR_DEFECTO, puerto, rutaFrontend } = {}) {
  const opciones = await leerOpcionesServidor({ rutaConfig, puerto });
  const rastreador = crearRastreadorClaude();
  const servidor = crearServidor({ outputBase, rutaConfig, rutaFrontend, servidor: opciones, ejecutorClaude: rastreador.ejecutor });
  try {
    await new Promise((resolve, reject) => {
      servidor.once('error', reject);
      servidor.listen(opciones.puerto, '127.0.0.1', () => {
        servidor.off('error', reject);
        resolve();
      });
    });
  } catch (e) {
    throw e.code === 'EADDRINUSE'
      ? new ErrorArranque('EADDRINUSE', `El puerto ${opciones.puerto} ya está en uso.`)
      : new ErrorArranque(e.code ?? 'ERROR_SERVIDOR', `Error del servidor: ${e.message}`);
  }
  return { servidor, rastreador, puerto: servidor.address().port };
}

/**
 * Cierre controlado:
 * - primer SIGINT o SIGTERM: espera a la tarea activa sin tocar a sus procesos y cierra el servidor;
 * - SIGINT con el cierre ya iniciado, o SIGHUP (ventana cerrada): termina los procesos de Claude pendientes y sale.
 */
export function instalarCierre({ servidor, rastreador, proceso = process, salir = (c) => process.exit(c), log = console.log }) {
  const { gestor } = servidor.deepFinder;
  let cerrando = false;
  let forzando = false;

  const ordenado = async () => {
    if (cerrando || forzando) return;
    cerrando = true;
    if (gestor.activa) log('Esperando a que termine la tarea en curso (Ctrl+C otra vez para forzar)…');
    while (gestor.activa) await gestor.esperarActiva();
    if (forzando) return;
    await new Promise((resolve) => {
      servidor.close(resolve);
      servidor.closeAllConnections?.();
    });
    if (!forzando) salir(0);
  };

  const forzado = async (codigo) => {
    if (forzando) return;
    forzando = true;
    if (gestor.activa) log('Cierre forzado: una auditoría interrumpida queda como Auditoria_..._EN_CURSO.');
    if (rastreador.activos.size) {
      await rastreador.terminarPendientes();
      await esperarComoMaximo(gestor.esperarActiva(), ESPERA_INFORME_MS);
    }
    salir(codigo);
  };

  proceso.on('SIGINT', () => (cerrando ? forzado(130) : ordenado()));
  proceso.on('SIGTERM', ordenado);
  proceso.on('SIGHUP', () => forzado(129));
}
