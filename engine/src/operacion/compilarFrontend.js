// Compilación condicional de frontend/dist al abrir Deep Finder (docs/plan-modulo-5.md §3).
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { prepararInvocacion } from '../claude/ejecutorClaude.js';
import { resolverComando } from '../claude/resolverComando.js';

export const COMANDO_INSTALAR = 'npm --prefix frontend ci';
export const COMANDO_COMPILAR = 'npm --prefix frontend run build';

export class ErrorCompilacion extends Error {
  constructor(mensaje) {
    super(mensaje);
    this.name = 'ErrorCompilacion';
    this.code = 'FRONTEND_NO_COMPILADO';
  }
}

const rutaIndice = (raiz) => path.join(raiz, 'frontend', 'dist', 'index.html');

/** Fecha de modificación en ms, o null si no existe. */
async function fechaDe(ruta) {
  try {
    return (await fs.stat(ruta)).mtimeMs;
  } catch {
    return null;
  }
}

/** ¿Algún archivo de `dir` (recursivo) es más reciente que `referencia`? */
async function hayMasReciente(dir, referencia) {
  let entradas;
  try {
    entradas = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return false;
  }
  for (const e of entradas) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory() ? await hayMasReciente(abs, referencia) : (await fechaDe(abs)) > referencia) return true;
  }
  return false;
}

/** @returns {Promise<'falta' | 'desactualizado' | 'al_dia'>} */
export async function estadoBuild(raiz) {
  const indice = await fechaDe(rutaIndice(raiz));
  if (indice === null) return 'falta';
  const frontend = path.join(raiz, 'frontend');
  if ((await fechaDe(path.join(frontend, 'index.html'))) > indice) return 'desactualizado';
  return (await hayMasReciente(path.join(frontend, 'src'), indice)) ? 'desactualizado' : 'al_dia';
}

/** Comprueba index.html y los archivos locales que referencia. Devuelve el problema o null si es válido. */
export async function validarBuild(raiz) {
  let html;
  try {
    html = await fs.readFile(rutaIndice(raiz), 'utf8');
  } catch {
    return 'no existe frontend/dist/index.html';
  }
  const refs = [...html.matchAll(/(?:src|href)="(\/[^"?#]+)/g)].map((m) => m[1]);
  if (!refs.some((r) => r.endsWith('.js'))) return 'frontend/dist/index.html está vacío o incompleto';
  for (const ref of refs) {
    if (!(await fechaDe(path.join(raiz, 'frontend', 'dist', ...ref.split('/'))))) return `falta frontend/dist${ref}`;
  }
  return null;
}

/** Ejecuta `npm --prefix frontend run build` mostrando su salida. Devuelve el código de salida. */
export async function ejecutarBuild(raiz) {
  const npm = resolverComando('npm');
  if (!npm) throw new ErrorCompilacion('No se encontró npm en el PATH.');
  const { archivo, args, opciones } = prepararInvocacion(npm, ['--prefix', 'frontend', 'run', 'build']);
  const env = { ...process.env };
  delete env.VITE_API_BASE; // el build debe usar el mismo origen que el servidor
  return new Promise((resolve, reject) => {
    const hijo = spawn(archivo, args, { ...opciones, cwd: raiz, env, stdio: ['ignore', 'inherit', 'inherit'], shell: false });
    hijo.once('error', reject);
    hijo.once('close', (codigo) => resolve(codigo ?? 1));
  });
}

/**
 * Deja frontend/dist listo para servir, compilando solo si falta o está desactualizado.
 * @returns {Promise<{ compilado: boolean }>}
 * @throws {ErrorCompilacion} si no queda un build válido
 */
export async function asegurarFrontend({ raiz, compilar = ejecutarBuild, log = console.log }) {
  const estado = await estadoBuild(raiz);

  if (estado === 'al_dia') {
    const problema = await validarBuild(raiz);
    if (problema) throw new ErrorCompilacion(`El build de la interfaz está dañado: ${problema}. Ejecuta: ${COMANDO_COMPILAR}`);
    return { compilado: false };
  }

  const motivo = estado === 'falta' ? 'No hay un build de la interfaz' : 'El código de la interfaz es más reciente que su build';
  if ((await fechaDe(path.join(raiz, 'frontend', 'node_modules'))) === null) {
    throw new ErrorCompilacion(`${motivo} y faltan sus dependencias. Ejecuta (requiere internet): ${COMANDO_INSTALAR}`);
  }

  log(`${motivo}: compilando…`);
  const antes = await fechaDe(rutaIndice(raiz));
  let fallo;
  try {
    const codigo = await compilar(raiz);
    if (codigo !== 0) fallo = `la compilación terminó con código ${codigo}`;
    else if ((await fechaDe(rutaIndice(raiz))) === antes) fallo = 'la compilación no generó un nuevo frontend/dist/index.html';
    else fallo = await validarBuild(raiz);
  } catch (e) {
    fallo = e.message;
  }
  if (fallo) {
    // Un index.html escrito por un intento fallido parecería al día en la siguiente apertura.
    if ((await fechaDe(rutaIndice(raiz))) !== antes) await fs.rm(rutaIndice(raiz), { force: true });
    throw new ErrorCompilacion(`No se pudo compilar la interfaz: ${fallo}. Corrige el error y repite: ${COMANDO_COMPILAR}`);
  }
  return { compilado: true };
}
