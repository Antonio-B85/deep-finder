// Ejecutor silencioso de Claude CLI en segundo plano (sin ventana de consola, con timeout).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { resolverComando } from './resolverComando.js';

/** Tiempo de cortesía tras matar el proceso por timeout antes de dar la ejecución por cerrada. */
const GRACIA_CIERRE_MS = 5000;
/** Máximo de stderr que se copia a las advertencias. */
const MAX_STDERR_ADVERTENCIA = 2000;

export const MOTIVOS = Object.freeze({
  CLI_NO_ENCONTRADO: 'CLI_NO_ENCONTRADO',
  ERROR_SPAWN: 'ERROR_SPAWN',
  TIMEOUT: 'TIMEOUT',
  ERROR_CLI: 'ERROR_CLI',
  RESPUESTA_VACIA: 'RESPUESTA_VACIA',
  SALIDA_RECORTADA: 'SALIDA_RECORTADA',
  ARGUMENTO_NO_SOPORTADO: 'ARGUMENTO_NO_SOPORTADO',
});

/** Opciones de spawn comunes: sin shell, sin consola visible, sin desacoplar, todo por pipes. */
export const OPCIONES_SPAWN = Object.freeze({
  shell: false,
  windowsHide: true,
  detached: false,
  stdio: ['pipe', 'pipe', 'pipe'],
});

/** Argumentos finales para Claude CLI según la configuración. */
export function construirArgumentos(cfg) {
  const previos = cfg.argumentosPrevios.map((a) =>
    !a.startsWith('-') && fs.existsSync(path.resolve(a)) ? path.resolve(a) : a,
  );
  return [
    ...previos,
    ...cfg.argumentos,
    ...cfg.argumentosSinHerramientas,
    ...(cfg.modelo ? ['--model', cfg.modelo] : []),
  ];
}

/**
 * Comando real a lanzar. En Windows un .cmd/.bat (instalación npm) se ejecuta con `cmd.exe /d /s /c`,
 * porque Node no permite lanzarlo con `shell: false`. Cada argumento va entre comillas.
 */
export function prepararInvocacion(resuelto, args, plataforma = process.platform) {
  if (plataforma !== 'win32' || resuelto.tipo !== 'cmd') {
    return { archivo: resuelto.ruta, args, opciones: {} };
  }
  const invalido = args.find((a) => /["%!\r\n]/.test(a));
  if (invalido !== undefined) {
    throw Object.assign(new Error(`Argumento no soportado al lanzar un .cmd: ${invalido}`), {
      code: MOTIVOS.ARGUMENTO_NO_SOPORTADO,
    });
  }
  const linea = [resuelto.ruta, ...args].map((a) => `"${a}"`).join(' ');
  return {
    archivo: process.env.ComSpec || 'cmd.exe',
    args: ['/d', '/s', '/c', `"${linea}"`],
    opciones: { windowsVerbatimArguments: true },
  };
}

/** Termina el proceso y su árbol (el shim .cmd lanza node como hijo). */
export function terminarArbol(child, { plataforma = process.platform, spawnFn = spawn } = {}) {
  if (plataforma === 'win32' && child.pid) {
    try {
      const k = spawnFn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
        shell: false,
        windowsHide: true,
        stdio: 'ignore',
      });
      k.on?.('error', () => child.kill?.('SIGKILL'));
      return;
    } catch {
      // se intenta abajo con kill()
    }
  }
  try {
    child.kill('SIGKILL');
  } catch {
    // el proceso ya terminó
  }
}

/** Interpreta la salida de `claude -p --output-format json`. */
export function interpretarSalida(stdout) {
  const texto = stdout.trim();
  if (!texto) return { json: null, resultado: '' };
  let datos;
  try {
    datos = JSON.parse(texto);
  } catch {
    return { json: null, resultado: texto };
  }
  if (Array.isArray(datos)) datos = datos.findLast((d) => d?.type === 'result') ?? datos.at(-1);
  if (!datos || typeof datos !== 'object') return { json: null, resultado: texto };
  return { json: datos, resultado: typeof datos.result === 'string' ? datos.result : '' };
}

function metadatosDe(json) {
  if (!json) return {};
  const m = {
    subtipo: json.subtype,
    sesion: json.session_id,
    turnos: json.num_turns,
    duracionApiMs: json.duration_api_ms,
    costeUsd: json.total_cost_usd ?? json.cost_usd,
    modelo: json.model ?? (json.modelUsage ? Object.keys(json.modelUsage).join(', ') : undefined),
  };
  return Object.fromEntries(Object.entries(m).filter(([, v]) => v !== undefined && v !== null && v !== ''));
}

/**
 * Ejecuta Claude CLI con el prompt por stdin. Nunca lanza.
 * @returns {Promise<{ estado: 'COMPLETA'|'INCOMPLETA', texto, motivo, advertencias, duracionMs, codigoSalida, metadatos }>}
 */
export async function ejecutarClaude({
  prompt,
  config,
  spawnFn = spawn,
  resolverFn = resolverComando,
  plataforma = process.platform,
  reloj = Date.now,
}) {
  const inicio = reloj();
  const advertencias = [];
  const fin = (estado, extra) => ({
    estado,
    texto: '',
    motivo: null,
    advertencias,
    duracionMs: reloj() - inicio,
    codigoSalida: null,
    metadatos: {},
    ...extra,
  });

  const resuelto = resolverFn(config.comando, { plataforma });
  if (!resuelto) {
    return fin('INCOMPLETA', {
      motivo: MOTIVOS.CLI_NO_ENCONTRADO,
      detalle: `No se encontró "${config.comando}" en el PATH. Instala Claude Code CLI o ajusta claude.comando.`,
    });
  }

  let invocacion;
  try {
    invocacion = prepararInvocacion(resuelto, construirArgumentos(config), plataforma);
  } catch (e) {
    return fin('INCOMPLETA', { motivo: e.code ?? MOTIVOS.ERROR_SPAWN, detalle: e.message });
  }

  let cwd;
  try {
    cwd = await fsp.mkdtemp(path.join(os.tmpdir(), 'deep-finder-claude-'));
  } catch (e) {
    return fin('INCOMPLETA', { motivo: MOTIVOS.ERROR_SPAWN, detalle: `No se pudo crear la carpeta temporal: ${e.message}` });
  }

  try {
    const r = await lanzar({ invocacion, prompt, config, cwd, spawnFn, plataforma });
    return fin(r.estado, r);
  } finally {
    await fsp.rm(cwd, { recursive: true, force: true }).catch(() => {});
  }

  function lanzar({ invocacion, prompt, config, cwd, spawnFn, plataforma }) {
    return new Promise((resolve) => {
      const stdout = [];
      const stderr = [];
      let bytes = 0;
      let recortada = false;
      let timeout = false;
      let terminado = false;
      let temporizador;
      let gracia;
      let child;

      const acumular = (destino) => (chunk) => {
        if (bytes >= config.maxBytesSalida) {
          recortada = true;
          return;
        }
        const resto = config.maxBytesSalida - bytes;
        const parte = chunk.length > resto ? chunk.subarray(0, resto) : chunk;
        if (parte.length < chunk.length) recortada = true;
        bytes += parte.length;
        destino.push(parte);
      };

      const cerrar = (resultado) => {
        if (terminado) return;
        terminado = true;
        clearTimeout(temporizador);
        clearTimeout(gracia);
        resolve(resultado);
      };

      const evaluar = (codigo, senal) => {
        const out = Buffer.concat(stdout).toString('utf8');
        const err = Buffer.concat(stderr).toString('utf8').trim();
        if (err) advertencias.push({ tipo: 'STDERR', detalle: err.slice(0, MAX_STDERR_ADVERTENCIA) });
        const { json, resultado } = interpretarSalida(out);
        const base = { codigoSalida: codigo, senal: senal ?? null, metadatos: metadatosDe(json), texto: resultado };

        if (timeout) {
          return cerrar({
            ...base,
            estado: 'INCOMPLETA',
            motivo: MOTIVOS.TIMEOUT,
            detalle: `Sin respuesta completa en ${config.timeoutSegundos} s`,
            texto: resultado || out.trim(),
          });
        }
        if (recortada) {
          advertencias.push({ tipo: MOTIVOS.SALIDA_RECORTADA, detalle: `La salida superó ${config.maxBytesSalida} bytes` });
          return cerrar({ ...base, estado: 'INCOMPLETA', motivo: MOTIVOS.SALIDA_RECORTADA, texto: resultado || out.trim() });
        }
        if (codigo !== 0) {
          return cerrar({ ...base, estado: 'INCOMPLETA', motivo: `CODIGO_SALIDA_${codigo ?? senal}`, detalle: err.slice(0, MAX_STDERR_ADVERTENCIA) });
        }
        if (json?.is_error === true) {
          return cerrar({ ...base, estado: 'INCOMPLETA', motivo: MOTIVOS.ERROR_CLI, detalle: json.subtype ?? resultado });
        }
        if (!resultado.trim()) return cerrar({ ...base, estado: 'INCOMPLETA', motivo: MOTIVOS.RESPUESTA_VACIA });
        if (!json) advertencias.push({ tipo: 'SALIDA_NO_JSON', detalle: 'La respuesta no era JSON; se usa como texto.' });
        return cerrar({ ...base, estado: 'COMPLETA', motivo: null });
      };

      try {
        child = spawnFn(invocacion.archivo, invocacion.args, { ...OPCIONES_SPAWN, ...invocacion.opciones, cwd });
      } catch (e) {
        return cerrar({ estado: 'INCOMPLETA', motivo: MOTIVOS.ERROR_SPAWN, detalle: e.message });
      }

      child.on('error', (e) => {
        cerrar({
          estado: 'INCOMPLETA',
          motivo: e.code === 'ENOENT' ? MOTIVOS.CLI_NO_ENCONTRADO : MOTIVOS.ERROR_SPAWN,
          detalle: e.message,
        });
      });
      child.stdout?.on('data', acumular(stdout));
      child.stderr?.on('data', acumular(stderr));
      child.on('close', evaluar);

      temporizador = setTimeout(() => {
        timeout = true;
        terminarArbol(child, { plataforma, spawnFn });
        gracia = setTimeout(() => evaluar(null, 'TIMEOUT'), GRACIA_CIERRE_MS);
      }, config.timeoutSegundos * 1000);

      child.stdin?.on('error', () => {}); // EPIPE si el proceso termina antes de leer todo
      child.stdin?.end(prompt, 'utf8');
    });
  }
}
