import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { once } from 'node:events';
import { test } from 'node:test';
import { normalizarConfig } from '../src/config/loadConfig.js';
import { escanearArchivo } from '../src/extractor/scanFile.js';
import { crearTmp } from './helpers.js';

const TAMANO_OBJETIVO = 200 * 1024 * 1024;
const LIMITE_HEAP = 100 * 1024 * 1024;

async function generarLogGrande(ruta) {
  const lineas = [];
  for (let i = 0; i < 10000; i++) {
    lineas.push(
      i % 1000 === 0
        ? `2026-12-07 10:00:${String(i % 60).padStart(2, '0')} ERROR Timeout id=${i} after ${i}ms`
        : `2026-12-07 10:00:00 INFO request id=${i} processed in ${i % 97}ms by worker-${i % 8}`,
    );
  }
  const bloque = `${lineas.join('\n')}\n`;
  const salida = fs.createWriteStream(ruta);
  let escritos = 0;
  while (escritos < TAMANO_OBJETIVO) {
    if (!salida.write(bloque)) await once(salida, 'drain');
    escritos += Buffer.byteLength(bloque);
  }
  salida.end();
  await once(salida, 'finish');
  return escritos;
}

test('T17 memoria acotada al leer un log de ~200 MB por stream', { timeout: 300_000 }, async (t) => {
  const tmp = await crearTmp(t);
  const ruta = path.join(tmp, 'enorme.log');
  const tamano = await generarLogGrande(ruta);
  const config = normalizarConfig({ motor: { tamanoMaximoArchivoMB: 500 } });

  let pico = 0;
  const muestreo = setInterval(() => {
    pico = Math.max(pico, process.memoryUsage().heapUsed);
  }, 20);
  let resultado;
  try {
    resultado = await escanearArchivo(ruta, tamano, config);
  } finally {
    clearInterval(muestreo);
  }
  pico = Math.max(pico, process.memoryUsage().heapUsed);

  assert.equal(resultado.estado, 'exitosa');
  assert.ok(resultado.lineasLeidas > 2_000_000, `líneas leídas: ${resultado.lineasLeidas}`);
  assert.equal(resultado.errores.length, 1, 'los Timeout se agrupan en un único error');
  assert.equal(resultado.errores[0].count, resultado.lineasLeidas / 1000);
  t.diagnostic(`archivo: ${(tamano / 1048576).toFixed(0)} MB, pico de heap: ${(pico / 1048576).toFixed(1)} MB`);
  assert.ok(pico < LIMITE_HEAP, `pico de heap ${(pico / 1048576).toFixed(1)} MB >= 100 MB`);
});
