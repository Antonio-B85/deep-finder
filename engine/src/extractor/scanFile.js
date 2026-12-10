// Lectura por stream línea a línea de un archivo y extracción de sus errores.
import fs from 'node:fs';
import readline from 'node:readline';
import { ExtractorBloques } from './blockExtractor.js';
import { AgrupadorErrores } from './normalizer.js';

const BYTES_POR_MB = 1024 * 1024;

/**
 * Escanea `ruta` sin cargarla entera en memoria.
 * Devuelve `{ estado: 'exitosa'|'incompleta', motivoIncompleta, lineasLeidas, bytesInspeccionados, errores }`.
 * `crearStream` es inyectable para pruebas (por defecto `fs.createReadStream`).
 */
export async function escanearArchivo(ruta, tamano, config, { crearStream = fs.createReadStream } = {}) {
  const limiteBytes = Math.max(1, Math.floor(config.motor.tamanoMaximoArchivoMB * BYTES_POR_MB));
  const truncadoPorTamano = tamano > limiteBytes;

  const agrupador = new AgrupadorErrores();
  const extractor = new ExtractorBloques({
    patrones: config.patronesCompilados,
    lineasContextoPrevio: config.motor.lineasContextoPrevio,
    maxLineasBloque: config.motor.maxLineasBloque,
    onBloque: (bloque) => agrupador.agregar(bloque),
  });

  let errorLectura = null;
  let lineasLeidas = 0;
  let stream;
  try {
    stream = crearStream(ruta, truncadoPorTamano ? { start: 0, end: limiteBytes - 1 } : {});
    const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
    // readline no siempre propaga los errores del stream: se cierra a mano.
    stream.on('error', (e) => {
      errorLectura ??= e;
      rl.close();
    });
    for await (const linea of rl) {
      lineasLeidas++;
      // Quita el BOM UTF-8 de la primera línea.
      extractor.procesarLinea(lineasLeidas === 1 ? linea.replace(/^﻿/, '') : linea, lineasLeidas);
    }
  } catch (e) {
    errorLectura ??= e;
  } finally {
    stream?.destroy();
  }
  extractor.finalizar();

  let motivoIncompleta = null;
  if (errorLectura) motivoIncompleta = `error de lectura: ${errorLectura.code ?? errorLectura.message}`;
  else if (truncadoPorTamano) {
    motivoIncompleta = `archivo de ${tamano} bytes supera el máximo de ${config.motor.tamanoMaximoArchivoMB} MB; se inspeccionaron los primeros ${limiteBytes} bytes`;
  }

  return {
    estado: motivoIncompleta ? 'incompleta' : 'exitosa',
    motivoIncompleta,
    lineasLeidas,
    bytesInspeccionados: truncadoPorTamano ? limiteBytes : tamano,
    errores: agrupador.resultados(),
  };
}
