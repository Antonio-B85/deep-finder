// Lectura y actualización de config/deep-finder.config.json desde la UI (docs/plan-modulo-3.md §3.A).
// Solo se tocan las claves editables; `claude`, `servidor` y el resto se conservan tal cual.
import fs from 'node:fs/promises';
import { ConfigError, RUTA_CONFIG_POR_DEFECTO, normalizarConfig } from '../../config/loadConfig.js';
import { ApiError } from '../errores.js';

/** Claves editables (planas, igual que `GET /config → editable`) y dónde viven en el JSON. */
const CLAVES_MOTOR = ['tamanoMaximoArchivoMB', 'lineasContextoPrevio', 'maxLineasBloque'];
const CLAVES_EDITABLES = [...CLAVES_MOTOR, 'extensionesValidas', 'patrones'];
const CAMPOS_PATRON = ['id', 'regex', 'flags', 'activo'];

/** Topes de cordura de la UI (además de la validación del motor). */
const LIMITES = Object.freeze({
  tamanoMaximoArchivoMB: 10240,
  lineasContextoPrevio: 1000,
  maxLineasBloque: 10000,
  patrones: 200,
  extensiones: 100,
});
const REGEX_EXTENSION = /^\.[a-z0-9_-]{1,16}$/;

export const SERVIDOR_POR_DEFECTO = Object.freeze({
  puerto: 4790,
  origenesPermitidos: ['http://localhost:5173', 'http://127.0.0.1:5173'],
  maxProfundidadClaudeResponse: 5,
  maxBytesCuerpo: 1048576,
  maxTareasHistorial: 50,
});

const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const invalida = (mensaje) => new ApiError(400, 'CONFIG_INVALIDA', mensaje);

async function leerCrudo(ruta) {
  let texto;
  try {
    texto = await fs.readFile(ruta, 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return {};
    throw e;
  }
  try {
    const crudo = JSON.parse(texto.replace(/^﻿/, ''));
    if (!esObjeto(crudo)) throw new Error('no es un objeto');
    return crudo;
  } catch (e) {
    throw new ApiError(500, 'CONFIG_ILEGIBLE', `El archivo de configuración no es JSON válido: ${e.message}`);
  }
}

/** Sección `servidor` con valores por defecto y validación. */
export async function leerConfigServidor(rutaConfig = RUTA_CONFIG_POR_DEFECTO) {
  const crudo = await leerCrudo(rutaConfig);
  const s = { ...SERVIDOR_POR_DEFECTO, ...(esObjeto(crudo.servidor) ? crudo.servidor : {}) };
  const enteros = ['puerto', 'maxProfundidadClaudeResponse', 'maxBytesCuerpo', 'maxTareasHistorial'];
  for (const k of enteros) {
    if (!Number.isInteger(s[k]) || s[k] < (k === 'maxProfundidadClaudeResponse' ? 0 : 1)) {
      throw new ConfigError(`servidor.${k} debe ser un entero válido (recibido: ${s[k]})`);
    }
  }
  if (s.puerto > 65535) throw new ConfigError('servidor.puerto debe ser <= 65535');
  if (!Array.isArray(s.origenesPermitidos) || s.origenesPermitidos.some((o) => typeof o !== 'string')) {
    throw new ConfigError('servidor.origenesPermitidos debe ser una lista de textos');
  }
  return { ...s, origenesPermitidos: [...s.origenesPermitidos] };
}

function vista(cfg) {
  return {
    editable: {
      tamanoMaximoArchivoMB: cfg.motor.tamanoMaximoArchivoMB,
      lineasContextoPrevio: cfg.motor.lineasContextoPrevio,
      maxLineasBloque: cfg.motor.maxLineasBloque,
      extensionesValidas: [...cfg.extensionesValidas],
      patrones: cfg.patrones.map((p) => ({ ...p })),
    },
    soloLectura: {
      carpetasExcluidas: [...cfg.carpetasExcluidas],
      aceptarLogsRotados: cfg.aceptarLogsRotados,
      claude: { comando: cfg.claude.comando, modelo: cfg.claude.modelo, timeoutSegundos: cfg.claude.timeoutSegundos },
    },
  };
}

/** Normaliza una extensión (`log` → `.log`, minúsculas) o lanza 400. */
export function normalizarExtension(ext) {
  if (typeof ext !== 'string') throw invalida('La extensión debe ser un texto');
  const e = (ext.trim().startsWith('.') ? ext.trim() : `.${ext.trim()}`).toLowerCase();
  if (!REGEX_EXTENSION.test(e)) throw invalida(`Extensión no válida: "${ext}" (solo letras, números, "_" o "-", máx. 16)`);
  return e;
}

function validarParcial(parcial) {
  if (!esObjeto(parcial)) throw invalida('El cuerpo debe ser un objeto JSON');
  const ajenas = Object.keys(parcial).filter((k) => !CLAVES_EDITABLES.includes(k));
  if (ajenas.length) {
    throw new ApiError(400, 'CLAVE_NO_EDITABLE', `Claves no editables desde la interfaz: ${ajenas.join(', ')}`, {
      claves: ajenas,
      editables: CLAVES_EDITABLES,
    });
  }
  if (!Object.keys(parcial).length) throw invalida('No se envió ninguna clave a actualizar');

  for (const k of CLAVES_MOTOR) {
    if (k in parcial && typeof parcial[k] === 'number' && parcial[k] > LIMITES[k]) {
      throw invalida(`${k} no puede superar ${LIMITES[k]}`);
    }
  }

  const salida = {};
  if ('extensionesValidas' in parcial) {
    if (!Array.isArray(parcial.extensionesValidas)) throw invalida('extensionesValidas debe ser una lista');
    const lista = parcial.extensionesValidas.map(normalizarExtension);
    if (!lista.length) throw new ApiError(400, 'LISTA_VACIA', 'Debe quedar al menos una extensión');
    if (lista.length > LIMITES.extensiones) throw invalida(`Máximo ${LIMITES.extensiones} extensiones`);
    const repetida = lista.find((e, i) => lista.indexOf(e) !== i);
    if (repetida) throw new ApiError(409, 'EXTENSION_DUPLICADA', `Extensión repetida: ${repetida}`);
    salida.extensionesValidas = lista;
  }
  if ('patrones' in parcial) {
    if (!Array.isArray(parcial.patrones)) throw invalida('patrones debe ser una lista');
    if (!parcial.patrones.length) throw new ApiError(400, 'LISTA_VACIA', 'Debe quedar al menos un patrón');
    if (parcial.patrones.length > LIMITES.patrones) throw invalida(`Máximo ${LIMITES.patrones} patrones`);
    salida.patrones = parcial.patrones.map((p, i) => {
      if (!esObjeto(p)) throw invalida(`patrones[${i}] debe ser un objeto`);
      const extra = Object.keys(p).filter((k) => !CAMPOS_PATRON.includes(k));
      if (extra.length) throw invalida(`patrones[${i}]: campos no permitidos: ${extra.join(', ')}`);
      if (p.flags !== undefined && (typeof p.flags !== 'string' || !/^[dimsuv]*$/.test(p.flags))) {
        throw invalida(`patrones[${i}].flags solo admite d, i, m, s, u, v`);
      }
      if (p.activo !== undefined && typeof p.activo !== 'boolean') throw invalida(`patrones[${i}].activo debe ser booleano`);
      return { id: typeof p.id === 'string' ? p.id.trim() : p.id, regex: p.regex, flags: p.flags ?? '', activo: p.activo ?? true };
    });
    const ids = salida.patrones.map((p) => String(p.id).toLowerCase());
    const repetido = salida.patrones.find((p, i) => ids.indexOf(String(p.id).toLowerCase()) !== i);
    if (repetido) throw new ApiError(409, 'PATRON_DUPLICADO', `Id de patrón repetido: ${repetido.id}`);
  }
  for (const k of CLAVES_MOTOR) if (k in parcial) salida[k] = parcial[k];
  return salida;
}

export class ServicioConfig {
  #cola = Promise.resolve();

  /**
   * @param {object} o
   * @param {string} [o.rutaConfig]
   * @param {() => object|null} [o.tareaActiva] devuelve la tarea en curso (bloquea escrituras)
   */
  constructor({ rutaConfig = RUTA_CONFIG_POR_DEFECTO, tareaActiva = () => null } = {}) {
    this.rutaConfig = rutaConfig;
    this.tareaActiva = tareaActiva;
  }

  async obtener() {
    const crudo = await leerCrudo(this.rutaConfig);
    try {
      return vista(normalizarConfig(crudo));
    } catch (e) {
      if (e instanceof ConfigError) throw new ApiError(500, 'CONFIG_ILEGIBLE', `La configuración en disco no es válida: ${e.message}`);
      throw e;
    }
  }

  /** Aplica un cambio parcial de claves editables. */
  actualizar(parcial) {
    const cambios = validarParcial(parcial);
    return this.#escribir((crudo) => {
      if (cambios.extensionesValidas) crudo.extensionesValidas = cambios.extensionesValidas;
      if (cambios.patrones) crudo.patrones = cambios.patrones;
      const motorCambios = CLAVES_MOTOR.filter((k) => k in cambios);
      if (motorCambios.length) {
        crudo.motor = esObjeto(crudo.motor) ? { ...crudo.motor } : {};
        for (const k of motorCambios) crudo.motor[k] = cambios[k];
      }
    });
  }

  agregarExtension(ext) {
    const e = normalizarExtension(ext);
    return this.#escribir((crudo, actual) => {
      if (actual.extensionesValidas.includes(e)) throw new ApiError(409, 'EXTENSION_DUPLICADA', `La extensión ${e} ya existe`);
      if (actual.extensionesValidas.length >= LIMITES.extensiones) throw invalida(`Máximo ${LIMITES.extensiones} extensiones`);
      crudo.extensionesValidas = [...actual.extensionesValidas, e];
    });
  }

  eliminarExtension(ext) {
    const e = normalizarExtension(ext);
    return this.#escribir((crudo, actual) => {
      if (!actual.extensionesValidas.includes(e)) throw new ApiError(404, 'EXTENSION_NO_EXISTE', `La extensión ${e} no está configurada`);
      if (actual.extensionesValidas.length === 1) throw new ApiError(400, 'LISTA_VACIA', 'Debe quedar al menos una extensión');
      crudo.extensionesValidas = actual.extensionesValidas.filter((x) => x !== e);
    });
  }

  /** Lee el crudo, aplica `mutar`, valida el resultado completo y escribe de forma atómica (serializado). */
  #escribir(mutar) {
    const tarea = this.tareaActiva();
    if (tarea) {
      return Promise.reject(
        new ApiError(409, 'TAREA_EN_CURSO', 'No se puede cambiar la configuración mientras hay una tarea en curso', { tareaActiva: tarea }),
      );
    }
    const trabajo = this.#cola.then(async () => {
      const crudo = await leerCrudo(this.rutaConfig);
      const actual = vista(normalizarConfig(crudo)).editable;
      mutar(crudo, actual);
      let cfg;
      try {
        cfg = normalizarConfig(crudo);
      } catch (e) {
        if (e instanceof ConfigError) throw invalida(e.message);
        throw e;
      }
      const tmp = `${this.rutaConfig}.tmp`;
      await fs.writeFile(tmp, `${JSON.stringify(crudo, null, 4)}\n`, 'utf8');
      try {
        await fs.rename(tmp, this.rutaConfig);
      } catch (e) {
        await fs.rm(tmp, { force: true }).catch(() => {});
        throw e;
      }
      return vista(cfg);
    });
    this.#cola = trabajo.catch(() => {});
    return trabajo;
  }
}
