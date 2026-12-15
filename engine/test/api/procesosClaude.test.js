// Pruebas del Módulo 5: el rastreo de procesos no altera ejecutarClaude (siempre con el Claude falso).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { crearRastreadorClaude } from '../../src/api/procesosClaude.js';
import { ejecutarClaude } from '../../src/claude/ejecutorClaude.js';
import { normalizarConfig } from '../../src/config/loadConfig.js';

const FAKE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../fixtures/fake-claude.mjs');

const configDe = (modo) =>
  normalizarConfig({
    claude: { comando: process.execPath, argumentosPrevios: [FAKE, '--modo', modo], timeoutSegundos: modo === 'colgado' ? 1 : 30 },
  }).claude;

/** Todo el resultado salvo la duración, que varía entre ejecuciones. */
const comparable = ({ duracionMs, ...resto }) => resto;

for (const modo of ['ok', 'error', 'codigo-2', 'vacio', 'no-json', 'salida-enorme', 'colgado']) {
  test(`rastreo transparente en modo ${modo}: mismo resultado y registro vacío al terminar`, async () => {
    const rastreador = crearRastreadorClaude();
    const entrada = { prompt: 'hola', config: configDe(modo) };
    const directo = await ejecutarClaude(entrada);
    const promesa = rastreador.ejecutor(entrada);
    const rastreado = await promesa;
    assert.deepEqual(comparable(rastreado), comparable(directo));
    assert.equal(rastreador.activos.size, 0);
  });
}

test('spawn recibe los mismos argumentos y opciones; taskkill no se registra', async () => {
  const llamadas = { directo: [], rastreado: [] };
  const registrados = [];
  const espia = (destino) => (archivo, args, opciones) => {
    llamadas[destino].push({ archivo, args: args.filter((a) => !/^\d+$/.test(a)), opciones: { ...opciones, cwd: undefined } });
    return spawn(archivo, args, opciones);
  };
  const entrada = { prompt: 'x', config: configDe('colgado') };
  await ejecutarClaude({ ...entrada, spawnFn: espia('directo') });

  const rastreador = crearRastreadorClaude({ spawnFn: espia('rastreado') });
  const agregar = rastreador.activos.add.bind(rastreador.activos);
  rastreador.activos.add = (hijo) => {
    registrados.push(hijo.spawnfile);
    return agregar(hijo);
  };
  await rastreador.ejecutor(entrada);
  assert.deepEqual(llamadas.rastreado, llamadas.directo);
  assert.deepEqual(registrados, [process.execPath]);
});

test('comando inexistente: mismo motivo y nada registrado', async () => {
  const rastreador = crearRastreadorClaude();
  const r = await rastreador.ejecutor({ prompt: 'x', config: { ...configDe('ok'), comando: 'C:\\no\\existe.cmd' } });
  assert.equal(r.estado, 'INCOMPLETA');
  assert.equal(r.motivo, 'CLI_NO_ENCONTRADO');
  assert.equal(rastreador.activos.size, 0);
});
