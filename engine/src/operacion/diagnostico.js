// Autodiagnóstico del entorno y portabilidad entre PCs (docs/plan-modulo-5.md §4). Solo informa: no modifica nada.
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { leerOpcionesServidor } from '../api/arranque.js';
import { outputBasePorDefecto } from '../audit/runAudit.js';
import { resolverComando } from '../claude/resolverComando.js';
import { RUTA_CONFIG_POR_DEFECTO, loadConfig } from '../config/loadConfig.js';
import { COMANDO_COMPILAR, COMANDO_INSTALAR, estadoBuild, validarBuild } from './compilarFrontend.js';

export const RAIZ_REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
export const NODE_MINIMO = 20;
const ESPERA_WSL_MS = 15_000;
const WRAPPER_RELATIVO = path.join('scripts', 'claude-wsl.cmd');

const ok = (id, detalle) => ({ id, nivel: 'ok', detalle, sugerencia: null });
const aviso = (id, detalle, sugerencia = null) => ({ id, nivel: 'aviso', detalle, sugerencia });
const error = (id, detalle, sugerencia = null) => ({ id, nivel: 'error', detalle, sugerencia });

const existe = (ruta) => fs.access(ruta).then(() => true, () => false);

export function comprobarNode(version = process.versions.node) {
  return Number.parseInt(version, 10) >= NODE_MINIMO
    ? ok('Node.js', `versión ${version}`)
    : error('Node.js', `versión ${version}; se necesita la ${NODE_MINIMO} o superior`, 'Instala una versión LTS reciente de Node.js.');
}

/** @returns {Promise<{ resultado: object, claude: object|null }>} `claude` es la sección ya validada, si lo es */
export async function comprobarConfig(rutaConfig) {
  const id = 'Configuración';
  try {
    await leerOpcionesServidor({ rutaConfig });
  } catch (e) {
    return { resultado: error(id, e.message, `Corrige ${rutaConfig}`), claude: null };
  }
  try {
    const { claude } = await loadConfig(rutaConfig);
    return {
      resultado: (await existe(rutaConfig)) ? ok(id, rutaConfig) : aviso(id, `No existe ${rutaConfig}: se usan los valores por defecto`),
      claude,
    };
  } catch (e) {
    return { resultado: aviso(id, `${e.message}. No se podrá auditar ni analizar`, `Corrige ${rutaConfig}`), claude: null };
  }
}

export async function comprobarSalida(outputBase) {
  const id = 'Carpeta de auditorías';
  try {
    if (!(await fs.stat(outputBase)).isDirectory()) return aviso(id, `${outputBase} no es una carpeta`, 'Cámbiale el nombre o usa --salida.');
    await fs.readdir(outputBase);
    await fs.access(outputBase, fs.constants.W_OK);
    return ok(id, outputBase);
  } catch (e) {
    return e.code === 'ENOENT'
      ? aviso(id, `${outputBase} aún no existe: se creará con la primera auditoría`)
      : aviso(id, `No se puede acceder a ${outputBase} (${e.code})`, 'Revisa los permisos o usa --salida.');
  }
}

export async function comprobarFrontend(raiz) {
  const id = 'Interfaz web';
  const estado = await estadoBuild(raiz);
  const sugerencia = (await existe(path.join(raiz, 'frontend', 'node_modules'))) ? COMANDO_COMPILAR : `${COMANDO_INSTALAR}  y después  ${COMANDO_COMPILAR}`;
  if (estado === 'falta') return aviso(id, 'Falta compilar frontend/dist', sugerencia);
  const problema = await validarBuild(raiz);
  if (problema) return aviso(id, `Build dañado: ${problema}`, sugerencia);
  return estado === 'desactualizado' ? aviso(id, 'El código es más reciente que el build', sugerencia) : ok(id, 'frontend/dist al día');
}

export async function comprobarClaude(claude, raiz) {
  const id = 'Claude CLI';
  const resuelto = resolverComando(claude.comando);
  if (resuelto) return ok(id, resuelto.ruta);
  const hayWrapper = await existe(path.join(raiz, WRAPPER_RELATIVO));
  return aviso(
    id,
    `No se encuentra claude.comando: ${claude.comando}. Se pueden consultar las auditorías, pero no procesarlas con Claude`,
    hayWrapper
      ? `En config\\deep-finder.config.json pon "comando": ${JSON.stringify(WRAPPER_RELATIVO)}`
      : 'Instala Claude Code o corrige claude.comando en config\\deep-finder.config.json',
  );
}

/** Lanza `wsl.exe` sin ventana. Nunca rechaza. */
function ejecutarWsl(args) {
  return new Promise((resolve) => {
    const hijo = spawn('wsl.exe', args, { shell: false, windowsHide: true, stdio: 'ignore', timeout: ESPERA_WSL_MS });
    hijo.once('error', (e) => resolve({ codigo: null, error: e.code }));
    hijo.once('close', (codigo, senal) => resolve({ codigo, agotado: Boolean(senal) }));
  });
}

/**
 * Si el comando es un .cmd que usa WSL, comprueba que la ruta de Claude exista allí. No lanza Claude.
 * @returns {Promise<object|null>} null si no aplica
 */
export async function comprobarWsl(claude, { wsl = ejecutarWsl } = {}) {
  const id = 'Claude en WSL';
  const resuelto = resolverComando(claude.comando);
  if (resuelto?.tipo !== 'cmd') return null;
  const m = /^\s*@?wsl(?:\.exe)?\s+(.*?)(?:-e|--exec)\s+("[^"]+"|\S+)/im.exec(await fs.readFile(resuelto.ruta, 'utf8'));
  if (!m) return null;
  const ruta = m[2].replaceAll('"', '');
  const distro = /(?:-d|--distribution)\s+(\S+)/.exec(m[1])?.[1];

  const r = await wsl([...(distro ? ['-d', distro] : []), '-e', 'test', '-x', ruta]);
  if (r.codigo === 0) return ok(id, ruta);
  if (r.error === 'ENOENT') return aviso(id, 'WSL no está instalado en este equipo', 'Instálalo con: wsl --install');
  if (r.agotado) return aviso(id, `WSL no respondió en ${ESPERA_WSL_MS / 1000} s`, 'Comprueba que funciona con: wsl.exe -e true');
  if (r.codigo === 1) {
    return aviso(
      id,
      `${ruta} no existe en WSL (¿otro usuario u otro PC?)`,
      `Averigua la ruta con:  wsl.exe -e bash -lc "command -v claude"  y ponla en ${resuelto.ruta}`,
    );
  }
  return aviso(id, `WSL devolvió el código ${r.codigo ?? r.error}`, 'Comprueba tus distribuciones con: wsl.exe -l -v');
}

/** Comprobaciones rápidas (sin WSL, que puede tardar en despertar). */
export async function diagnosticarBase({ raiz = RAIZ_REPO, rutaConfig = RUTA_CONFIG_POR_DEFECTO, outputBase = outputBasePorDefecto(), versionNode } = {}) {
  const { resultado, claude } = await comprobarConfig(rutaConfig);
  const resultados = [comprobarNode(versionNode), resultado, await comprobarSalida(outputBase)];
  if (claude) resultados.push(await comprobarClaude(claude, raiz));
  return { resultados, claude };
}

const ETIQUETAS = { ok: '[OK]   ', aviso: '[AVISO]', error: '[ERROR]' };

export function formatear({ id, nivel, detalle, sugerencia }) {
  return `${ETIQUETAS[nivel]} ${id}: ${detalle}${sugerencia ? `\n          → ${sugerencia}` : ''}`;
}
