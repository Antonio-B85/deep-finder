// Lógica del lanzador manual (docs/plan-modulo-5.md §3): diagnóstico, compilación condicional, servidor y navegador.
import path from 'node:path';
import { arrancarServidor, instalarCierre, leerOpcionesServidor } from '../api/arranque.js';
import { abrirNavegador } from './abrirNavegador.js';
import { asegurarFrontend } from './compilarFrontend.js';
import { comprobarWsl, diagnosticarBase, formatear, RAIZ_REPO } from './diagnostico.js';

const USO = 'Uso: bin\\deep-finder.cmd [--salida <carpeta base>] [--config <json>] [--puerto <n>] [--sin-navegador]';
const ESPERA_SALUD_MS = 2000;

/** Opciones de la línea de comandos, o null si hay alguna desconocida o incompleta. */
export function leerArgumentos(argv) {
  const o = { navegador: true };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--sin-navegador') {
      o.navegador = false;
      continue;
    }
    const valor = argv[++i];
    if (valor === undefined) return null;
    if (argv[i - 1] === '--salida') o.outputBase = valor;
    else if (argv[i - 1] === '--config') o.rutaConfig = valor;
    else if (argv[i - 1] === '--puerto' && /^\d{1,5}$/.test(valor)) o.puerto = Number(valor);
    else return null;
  }
  return o;
}

/** @returns {Promise<{ estado: 'libre' | 'deep_finder' | 'otro', salud?: object }>} quién responde en el puerto */
export async function consultarPuerto(puerto) {
  try {
    const r = await fetch(`http://127.0.0.1:${puerto}/api/salud`, { signal: AbortSignal.timeout(ESPERA_SALUD_MS) });
    const salud = await r.json();
    const esPropio = salud?.ok === true && typeof salud.version === 'string' && typeof salud.outputBase === 'string';
    return esPropio ? { estado: 'deep_finder', salud } : { estado: 'otro' };
  } catch (e) {
    return { estado: e.cause?.code === 'ECONNREFUSED' ? 'libre' : 'otro' };
  }
}

/**
 * @returns {Promise<{ codigo: number } | { servidor, rastreador, puerto, wsl: Promise<void> }>}
 *   `codigo` si el lanzador ya terminó; el servidor si queda en marcha.
 */
export async function lanzar(argv, d = {}) {
  const { raiz = RAIZ_REPO, proceso = process, log = console.log, errores = console.error } = d;
  const abrir = d.abrir ?? abrirNavegador;
  const args = leerArgumentos(argv);
  if (!args) {
    errores(USO);
    return { codigo: 2 };
  }

  const mostrarNavegador = async (url) => {
    if (args.navegador && !(await abrir(url))) log(`No se pudo abrir el navegador. Abre esta dirección: ${url}`);
  };

  try {
    const { puerto } = await leerOpcionesServidor(args);
    const previo = puerto === 0 ? { estado: 'libre' } : await consultarPuerto(puerto);
    if (previo.estado === 'deep_finder') {
      log(`Deep Finder ya está abierto en http://127.0.0.1:${puerto} (salida: ${previo.salud.outputBase})`);
      await mostrarNavegador(`http://127.0.0.1:${puerto}`);
      return { codigo: 0 };
    }
    if (previo.estado === 'otro') {
      errores(`El puerto ${puerto} lo está usando otro programa. Ciérralo o elige otro puerto: bin\\deep-finder.cmd --puerto ${puerto + 10}`);
      return { codigo: 1 };
    }

    const { resultados, claude } = await diagnosticarBase({ raiz, rutaConfig: args.rutaConfig, outputBase: args.outputBase });
    for (const r of resultados) log(formatear(r));
    if (resultados.some((r) => r.nivel === 'error')) return { codigo: 1 };

    await asegurarFrontend({ raiz, compilar: d.compilar, log });

    const arranque = await arrancarServidor({ ...args, rutaFrontend: path.join(raiz, 'frontend', 'dist') });
    const url = `http://127.0.0.1:${arranque.puerto}`;
    instalarCierre({ servidor: arranque.servidor, rastreador: arranque.rastreador, proceso });
    if ((await consultarPuerto(arranque.puerto)).estado !== 'deep_finder') {
      arranque.servidor.closeAllConnections();
      arranque.servidor.close();
      errores(`El servidor arrancó pero no responde en ${url}/api/salud`);
      return { codigo: 1 };
    }
    log(`\nDeep Finder en ${url}\nPara cerrarlo, pulsa Ctrl+C en esta ventana.\n`);
    await mostrarNavegador(url);

    // En segundo plano: WSL puede tardar varios segundos en despertar y no impide consultar auditorías.
    const wsl = claude
      ? (d.comprobarWsl ?? comprobarWsl)(claude).then(
          (r) => r && log(formatear(r)),
          (e) => log(`No se pudo comprobar WSL: ${e.message}`),
        )
      : Promise.resolve();
    return { ...arranque, wsl };
  } catch (e) {
    errores(e.message);
    return { codigo: 1 };
  }
}
