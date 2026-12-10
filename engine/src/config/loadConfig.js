// Única puerta de acceso a la configuración local (config/deep-finder.config.json).
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RUTA_CONFIG_POR_DEFECTO = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../config/deep-finder.config.json',
);

/** Valores por defecto: deben coincidir con config/deep-finder.config.json. */
export const CONFIG_POR_DEFECTO = Object.freeze({
  patrones: [
    { id: 'ERROR', regex: '\\bERROR\\b', flags: '', activo: true },
    { id: 'ERR', regex: '\\bERR\\b', flags: '', activo: true },
    { id: 'FATAL', regex: '\\bFATAL\\b', flags: '', activo: true },
    { id: 'CRITICAL', regex: '\\bCRITICAL\\b', flags: '', activo: true },
    { id: 'PANIC', regex: '\\bPANIC\\b|\\bpanic:', flags: '', activo: true },
    { id: 'Exception', regex: '\\b\\w*Exception\\b', flags: '', activo: true },
    { id: 'Traceback', regex: '^Traceback \\(most recent call last\\)', flags: '', activo: true },
    { id: 'Segmentation fault', regex: 'Segmentation fault', flags: 'i', activo: true },
    { id: 'OutOfMemoryError', regex: 'OutOfMemoryError', flags: '', activo: true },
    {
      id: 'HTTP 5xx',
      regex: '\\bHTTP/\\d(?:\\.\\d)?"?\\s+5\\d{2}\\b|\\b(?:status|statusCode)"?\\s*[:=]\\s*"?5\\d{2}\\b',
      flags: 'i',
      activo: true,
    },
  ],
  motor: {
    tamanoMaximoArchivoMB: 50,
    lineasContextoPrevio: 5,
    maxLineasBloque: 50,
  },
  carpetasExcluidas: ['node_modules', '.git', 'dist', 'build'],
  extensionesValidas: ['.log', '.txt', '.out', '.err', '.trace', '.jsonl'],
  aceptarLogsRotados: true,
  claude: {
    comando: 'claude',
    argumentosPrevios: [],
    argumentos: ['-p', '--output-format', 'json', '--max-turns', '1'],
    argumentosSinHerramientas: [
      '--disallowedTools',
      'Bash,Edit,Write,MultiEdit,NotebookEdit,Read,Grep,Glob,WebFetch,WebSearch,Task',
    ],
    modelo: null,
    timeoutSegundos: 300,
    maxCaracteresPrompt: 60000,
    maxCaracteresLinea: 400,
    maxBloquesPorReporte: 40,
    maxBytesSalida: 2097152,
    concurrencia: 1,
  },
});

const ENTEROS_CLAUDE = [
  'timeoutSegundos',
  'maxCaracteresPrompt',
  'maxCaracteresLinea',
  'maxBloquesPorReporte',
  'maxBytesSalida',
  'concurrencia',
];

function validarListaArgumentos(nombre, valor) {
  if (!Array.isArray(valor) || valor.some((v) => typeof v !== 'string')) {
    throw new ConfigError(`claude.${nombre} debe ser una lista de textos`);
  }
  return [...valor];
}

/** Sección `claude` (Módulo 2): ejecutor de Claude CLI y límites del prompt. */
function normalizarClaude(crudo) {
  if (crudo !== undefined && !esObjeto(crudo)) throw new ConfigError('"claude" debe ser un objeto');
  const c = { ...CONFIG_POR_DEFECTO.claude, ...(crudo ?? {}) };
  if (typeof c.comando !== 'string' || !c.comando.trim()) throw new ConfigError('claude.comando es obligatorio');
  if (c.modelo !== null && (typeof c.modelo !== 'string' || !c.modelo.trim())) {
    throw new ConfigError('claude.modelo debe ser un texto o null');
  }
  for (const nombre of ENTEROS_CLAUDE) {
    if (!Number.isInteger(c[nombre]) || c[nombre] < 1) {
      throw new ConfigError(`claude.${nombre} debe ser un entero >= 1 (recibido: ${c[nombre]})`);
    }
  }
  return {
    comando: c.comando,
    argumentosPrevios: validarListaArgumentos('argumentosPrevios', c.argumentosPrevios),
    argumentos: validarListaArgumentos('argumentos', c.argumentos),
    argumentosSinHerramientas: validarListaArgumentos('argumentosSinHerramientas', c.argumentosSinHerramientas),
    modelo: c.modelo,
    ...Object.fromEntries(ENTEROS_CLAUDE.map((n) => [n, c[n]])),
  };
}

export class ConfigError extends Error {
  constructor(mensaje) {
    super(mensaje);
    this.name = 'ConfigError';
    this.code = 'CONFIG_INVALIDA';
  }
}

function esObjeto(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function validarPatron(p, i) {
  if (!esObjeto(p)) throw new ConfigError(`patrones[${i}] debe ser un objeto`);
  if (typeof p.id !== 'string' || !p.id.trim()) throw new ConfigError(`patrones[${i}].id es obligatorio`);
  if (typeof p.regex !== 'string' || !p.regex) {
    throw new ConfigError(`Patrón "${p.id}": "regex" es obligatorio`);
  }
  // g/y hacen que RegExp.test() tenga estado entre líneas: se descartan.
  const flags = String(p.flags ?? '').replace(/[gy]/g, '');
  let re;
  try {
    re = new RegExp(p.regex, flags);
  } catch (e) {
    throw new ConfigError(`Patrón "${p.id}": regex inválida (${e.message})`);
  }
  return { patron: { id: p.id, regex: p.regex, flags, activo: p.activo !== false }, re };
}

function validarEntero(nombre, valor, minimo) {
  if (!Number.isInteger(valor) || valor < minimo) {
    throw new ConfigError(`motor.${nombre} debe ser un entero >= ${minimo} (recibido: ${valor})`);
  }
}

function validarListaTexto(nombre, valor) {
  if (!Array.isArray(valor) || valor.some((v) => typeof v !== 'string' || !v)) {
    throw new ConfigError(`${nombre} debe ser una lista de textos`);
  }
}

/**
 * Combina un objeto (parcial) con los valores por defecto, lo valida y compila los patrones.
 * Devuelve `{ patrones, motor, carpetasExcluidas, extensionesValidas, aceptarLogsRotados, patronesCompilados }`.
 */
export function normalizarConfig(crudo = {}) {
  if (!esObjeto(crudo)) throw new ConfigError('La configuración debe ser un objeto JSON');

  const patronesCrudos = crudo.patrones ?? CONFIG_POR_DEFECTO.patrones;
  if (!Array.isArray(patronesCrudos)) throw new ConfigError('"patrones" debe ser una lista');
  const validados = patronesCrudos.map(validarPatron);

  if (crudo.motor !== undefined && !esObjeto(crudo.motor)) throw new ConfigError('"motor" debe ser un objeto');
  const motor = { ...CONFIG_POR_DEFECTO.motor, ...(crudo.motor ?? {}) };
  if (typeof motor.tamanoMaximoArchivoMB !== 'number' || !(motor.tamanoMaximoArchivoMB > 0)) {
    throw new ConfigError(`motor.tamanoMaximoArchivoMB debe ser un número > 0 (recibido: ${motor.tamanoMaximoArchivoMB})`);
  }
  validarEntero('lineasContextoPrevio', motor.lineasContextoPrevio, 0);
  validarEntero('maxLineasBloque', motor.maxLineasBloque, 1);

  const carpetasExcluidas = crudo.carpetasExcluidas ?? CONFIG_POR_DEFECTO.carpetasExcluidas;
  validarListaTexto('carpetasExcluidas', carpetasExcluidas);
  const extensionesValidas = crudo.extensionesValidas ?? CONFIG_POR_DEFECTO.extensionesValidas;
  validarListaTexto('extensionesValidas', extensionesValidas);

  return {
    patrones: validados.map((v) => v.patron),
    motor: {
      tamanoMaximoArchivoMB: motor.tamanoMaximoArchivoMB,
      lineasContextoPrevio: motor.lineasContextoPrevio,
      maxLineasBloque: motor.maxLineasBloque,
    },
    carpetasExcluidas: [...carpetasExcluidas],
    extensionesValidas: extensionesValidas.map((e) => (e.startsWith('.') ? e : `.${e}`).toLowerCase()),
    aceptarLogsRotados: crudo.aceptarLogsRotados ?? CONFIG_POR_DEFECTO.aceptarLogsRotados,
    claude: normalizarClaude(crudo.claude),
    patronesCompilados: validados.filter((v) => v.patron.activo).map((v) => ({ id: v.patron.id, re: v.re })),
  };
}

/** Lee la configuración del disco; si el archivo no existe usa los valores por defecto. */
export async function loadConfig(ruta = RUTA_CONFIG_POR_DEFECTO) {
  let texto;
  try {
    texto = await fs.readFile(ruta, 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return normalizarConfig({});
    throw e;
  }
  let crudo;
  try {
    crudo = JSON.parse(texto.replace(/^﻿/, ''));
  } catch (e) {
    throw new ConfigError(`JSON inválido en ${ruta}: ${e.message}`);
  }
  return normalizarConfig(crudo);
}
