// Orquestador del Módulo 1: recorre, extrae y escribe una auditoría completa.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { loadConfig, normalizarConfig } from '../config/loadConfig.js';
import { escanearArchivo } from '../extractor/scanFile.js';
import { formatFecha, formatHora, sanitizeName } from '../naming/naming.js';
import { EscritorAuditoria } from '../output/auditWriter.js';
import { esBinario, esExtensionValida } from '../scanner/fileFilter.js';
import { recorrer } from '../scanner/walker.js';

/** `<SystemDrive>\Deep Finder` (fallback `C:`). */
export function outputBasePorDefecto() {
  const unidad = process.env.SystemDrive || 'C:';
  return path.join(`${unidad}${path.sep}`, 'Deep Finder');
}

const dos = (n) => String(n).padStart(2, '0');
const fechaLegible = (d) =>
  `${dos(d.getDate())}/${dos(d.getMonth() + 1)}/${d.getFullYear()} ${dos(d.getHours())}:${dos(d.getMinutes())}:${dos(d.getSeconds())}`;

function describirError(e) {
  return { mensaje: e?.message ?? String(e), codigo: e?.code ?? null };
}

/**
 * Ejecuta una auditoría.
 * @param {object} opciones
 * @param {string} opciones.rutaAplicativo carpeta a auditar
 * @param {object} [opciones.config] configuración (parcial) ya leída; si falta se lee `rutaConfig`
 * @param {string} [opciones.rutaConfig] ruta del JSON de configuración
 * @param {string} [opciones.outputBase] carpeta base de salida (por defecto `<SystemDrive>\Deep Finder`)
 * @param {Date|() => Date} [opciones.now] reloj inyectable
 * @param {Function} [opciones.crearStream] fábrica de streams de lectura (pruebas)
 */
export async function runAudit({ rutaAplicativo, config, rutaConfig, outputBase, now, crearStream = fs.createReadStream } = {}) {
  const instante = typeof now === 'function' ? now() : now instanceof Date ? now : new Date();
  const hora = formatHora(instante);
  const fecha = formatFecha(instante);
  const rutaAbsoluta = path.resolve(String(rutaAplicativo ?? ''));
  const programa = sanitizeName(path.basename(rutaAbsoluta) || 'programa');
  const base = path.resolve(outputBase ?? outputBasePorDefecto());

  const resultado = {
    estado: null,
    programa,
    rutaAplicativo: rutaAbsoluta,
    rutaSalida: null,
    hora,
    fecha,
    archivos: [],
    revisionesIncompletasSinErrores: [],
    totales: {
      archivosEncontrados: 0,
      archivosRevisados: 0,
      archivosConErrores: 0,
      revisionesIncompletas: 0,
      omitidosPorExtension: 0,
      omitidosBinarios: 0,
      erroresUnicos: 0,
      ocurrencias: 0,
    },
    advertencias: [],
    error: null,
  };

  const escritor = new EscritorAuditoria({ outputBase: base, nombrePrograma: programa, hora, fecha });
  try {
    await escritor.iniciar();
  } catch (e) {
    // Sin carpeta de salida no hay nada que renombrar.
    resultado.estado = 'FALLIDA';
    resultado.error = { ...describirError(e), etapa: 'crear_salida' };
    return resultado;
  }

  let cfg = null;
  try {
    cfg = config ? normalizarConfig(config) : await loadConfig(rutaConfig);
    const st = await fsp.stat(rutaAbsoluta);
    if (!st.isDirectory()) throw Object.assign(new Error(`No es una carpeta: ${rutaAbsoluta}`), { code: 'ENOTDIR' });

    const cabecera = {
      programa,
      fechaLegible: fechaLegible(instante),
      patronesActivos: cfg.patronesCompilados.map((p) => p.id),
      parametros: cfg.motor,
    };

    const archivos = recorrer(rutaAbsoluta, {
      carpetasExcluidas: cfg.carpetasExcluidas,
      excluirRutas: [base],
      onAdvertencia: (a) => resultado.advertencias.push(a),
    });

    for await (const archivo of archivos) {
      resultado.totales.archivosEncontrados++;
      if (!esExtensionValida(archivo.nombre, cfg)) {
        resultado.totales.omitidosPorExtension++;
        continue;
      }
      let binario;
      try {
        binario = await esBinario(archivo.rutaAbsoluta);
      } catch (e) {
        resultado.advertencias.push({ tipo: 'archivo_inaccesible', ruta: archivo.rutaRelativa, ...describirError(e) });
        continue;
      }
      if (binario) {
        resultado.totales.omitidosBinarios++;
        continue;
      }

      const revision = await escanearArchivo(archivo.rutaAbsoluta, archivo.tamano, cfg, { crearStream });
      resultado.totales.archivosRevisados++;
      if (revision.estado === 'incompleta') resultado.totales.revisionesIncompletas++;

      if (revision.errores.length === 0) {
        if (revision.estado === 'incompleta') {
          resultado.revisionesIncompletasSinErrores.push({
            origen: archivo.rutaRelativa,
            motivo: revision.motivoIncompleta,
          });
        }
        continue;
      }

      const log = await escritor.escribirLog({ archivo, resultado: revision, cabecera });
      const ocurrencias = revision.errores.reduce((t, e) => t + e.count, 0);
      resultado.totales.archivosConErrores++;
      resultado.totales.erroresUnicos += revision.errores.length;
      resultado.totales.ocurrencias += ocurrencias;
      resultado.archivos.push({
        origen: archivo.rutaRelativa,
        carpetaRelativa: path.dirname(archivo.rutaRelativa) === '.' ? '' : path.dirname(archivo.rutaRelativa),
        log,
        estadoRevision: revision.estado,
        motivoIncompleta: revision.motivoIncompleta,
        erroresUnicos: revision.errores.length,
        ocurrencias,
        errores: revision.errores.map((e) => ({
          patronId: e.patronId,
          count: e.count,
          lineasOcurrencia: e.lineasOcurrencia,
        })),
      });
    }
    resultado.estado = 'EXITOSA';
  } catch (e) {
    resultado.estado = 'FALLIDA';
    resultado.error = describirError(e);
  }

  try {
    await escritor.escribirResumen(construirResumen(resultado, cfg, instante));
  } catch (e) {
    resultado.estado = 'FALLIDA';
    resultado.error ??= { ...describirError(e), etapa: 'escribir_resumen' };
  }

  try {
    resultado.rutaSalida = await escritor.finalizar(resultado.estado);
  } catch (e) {
    resultado.estado = 'FALLIDA';
    resultado.error ??= { ...describirError(e), etapa: 'renombrar_salida' };
    resultado.rutaSalida = escritor.dirTrabajo;
  }
  return resultado;
}

function construirResumen(resultado, cfg, instante) {
  const carpetas = new Map();
  for (const a of resultado.archivos) {
    if (!carpetas.has(a.carpetaRelativa)) carpetas.set(a.carpetaRelativa, []);
    carpetas.get(a.carpetaRelativa).push({
      origen: a.origen,
      log: a.log,
      estadoRevision: a.estadoRevision,
      motivoIncompleta: a.motivoIncompleta,
      erroresUnicos: a.erroresUnicos,
      ocurrencias: a.ocurrencias,
      errores: a.errores,
    });
  }
  return {
    programa: resultado.programa,
    rutaAplicativo: resultado.rutaAplicativo,
    fechaHora: instante.toISOString(),
    hora: resultado.hora,
    fecha: resultado.fecha,
    estado: resultado.estado,
    error: resultado.error,
    parametros: cfg?.motor ?? null,
    patronesActivos: cfg?.patronesCompilados.map((p) => p.id) ?? [],
    totales: resultado.totales,
    carpetasConErrores: [...carpetas].map(([rutaRelativa, archivos]) => ({ rutaRelativa, archivos })),
    revisionesIncompletasSinErrores: resultado.revisionesIncompletasSinErrores,
    advertencias: resultado.advertencias,
  };
}
