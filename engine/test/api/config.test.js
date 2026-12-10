// Pruebas del Módulo 3: configuración editable desde la UI (docs/plan-modulo-3.md §3.A).
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { loadConfig } from '../../src/config/loadConfig.js';
import { crearTmp, existe } from '../helpers.js';
import { crearConfig, diferida, levantar } from './apiHelpers.js';

async function montar(t, deps = {}) {
  const tmp = await crearTmp(t);
  const rutaConfig = await crearConfig(tmp);
  const app = await levantar(t, { outputBase: path.join(tmp, 'Deep Finder'), rutaConfig, ...deps });
  return { ...app, tmp, rutaConfig };
}

const leerJson = async (ruta) => JSON.parse(await fs.readFile(ruta, 'utf8'));
const hash = async (ruta) => crypto.createHash('sha256').update(await fs.readFile(ruta)).digest('hex');

test('GET /config separa editable y solo lectura', async (t) => {
  const { api } = await montar(t);
  const r = await api('/api/config');
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.json.editable).sort(), [
    'extensionesValidas', 'lineasContextoPrevio', 'maxLineasBloque', 'patrones', 'tamanoMaximoArchivoMB',
  ]);
  assert.deepEqual(r.json.editable.extensionesValidas, ['.log', '.txt']);
  assert.equal(r.json.editable.patrones.length, 10, 'sin patrones en el archivo se muestran los por defecto');
  assert.equal(r.json.soloLectura.claude.comando, 'C:\\ruta\\interna\\claude-wsl.cmd');
});

test('PUT parcial actualiza solo lo pedido y conserva claude y servidor intactos', async (t) => {
  const { api, rutaConfig, tmp } = await montar(t);
  const antes = await leerJson(rutaConfig);
  const r = await api('/api/config', {
    method: 'PUT',
    body: {
      maxLineasBloque: 80,
      lineasContextoPrevio: 3,
      patrones: [{ id: 'ERROR', regex: '\\bERROR\\b' }, { id: 'Boom', regex: 'boom', flags: 'i', activo: false }],
    },
  });
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.editable.maxLineasBloque, 80);

  const despues = await leerJson(rutaConfig);
  assert.deepEqual(despues.claude, antes.claude);
  assert.deepEqual(despues.servidor, antes.servidor);
  assert.deepEqual(despues.extensionesValidas, antes.extensionesValidas);
  assert.deepEqual(despues.motor, { tamanoMaximoArchivoMB: 50, lineasContextoPrevio: 3, maxLineasBloque: 80 });
  assert.equal(despues.patrones.length, 2);
  assert.equal(await existe(`${rutaConfig}.tmp`), false, 'sin archivo temporal residual');
  assert.deepEqual(await fs.readdir(tmp), ['deep-finder.config.json']);

  // El motor lee la configuración nueva.
  const cfg = await loadConfig(rutaConfig);
  assert.equal(cfg.motor.maxLineasBloque, 80);
  assert.deepEqual(cfg.patronesCompilados.map((p) => p.id), ['ERROR']);
});

test('PUT inválido → 400 y el archivo queda intacto', async (t) => {
  const { api, rutaConfig } = await montar(t);
  const original = await hash(rutaConfig);
  const casos = [
    [{ patrones: [{ id: 'X', regex: '(' }] }, 'CONFIG_INVALIDA'],
    [{ maxLineasBloque: 0 }, 'CONFIG_INVALIDA'],
    [{ tamanoMaximoArchivoMB: 'mucho' }, 'CONFIG_INVALIDA'],
    [{ maxLineasBloque: 999999 }, 'CONFIG_INVALIDA'],
    [{ extensionesValidas: ['.log', 'mal ext'] }, 'CONFIG_INVALIDA'],
    [{ extensionesValidas: [] }, 'LISTA_VACIA'],
    [{ patrones: [] }, 'LISTA_VACIA'],
    [{ patrones: [{ id: 'A', regex: 'a', extra: 1 }] }, 'CONFIG_INVALIDA'],
    [{ claude: { comando: 'otro' } }, 'CLAVE_NO_EDITABLE'],
    [{ servidor: { puerto: 1 } }, 'CLAVE_NO_EDITABLE'],
    [{ carpetasExcluidas: [] }, 'CLAVE_NO_EDITABLE'],
    [{}, 'CONFIG_INVALIDA'],
    [[1, 2], 'CONFIG_INVALIDA'],
  ];
  for (const [body, code] of casos) {
    const r = await api('/api/config', { method: 'PUT', body });
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.equal(r.json.error.code, code, JSON.stringify(body));
  }
  const dup = await api('/api/config', { method: 'PUT', body: { extensionesValidas: ['.log', 'LOG'] } });
  assert.equal(dup.status, 409);
  assert.equal(dup.json.error.code, 'EXTENSION_DUPLICADA');
  const patDup = await api('/api/config', { method: 'PUT', body: { patrones: [{ id: 'A', regex: 'a' }, { id: 'a', regex: 'b' }] } });
  assert.equal(patDup.status, 409);
  assert.equal(await hash(rutaConfig), original);
});

test('extensiones: agregar, duplicada, eliminar, inexistente y última', async (t) => {
  const { api, rutaConfig } = await montar(t);
  const add = await api('/api/config/extensiones', { method: 'POST', body: { extension: 'CSV' } });
  assert.equal(add.status, 201);
  assert.deepEqual(add.json.extensionesValidas, ['.log', '.txt', '.csv']);

  const dup = await api('/api/config/extensiones', { method: 'POST', body: { extension: '.csv' } });
  assert.equal(dup.status, 409);
  assert.equal(dup.json.error.code, 'EXTENSION_DUPLICADA');

  const mala = await api('/api/config/extensiones', { method: 'POST', body: { extension: '../x' } });
  assert.equal(mala.status, 400);

  assert.equal((await api('/api/config/extensiones/.txt', { method: 'DELETE' })).status, 200);
  assert.equal((await api('/api/config/extensiones/csv', { method: 'DELETE' })).status, 200);
  const no = await api('/api/config/extensiones/.out', { method: 'DELETE' });
  assert.equal(no.status, 404);
  const ultima = await api('/api/config/extensiones/.log', { method: 'DELETE' });
  assert.equal(ultima.status, 400);
  assert.equal(ultima.json.error.code, 'LISTA_VACIA');
  assert.deepEqual((await leerJson(rutaConfig)).extensionesValidas, ['.log']);
});

test('cambios de configuración → 409 TAREA_EN_CURSO mientras hay una tarea activa', async (t) => {
  const lenta = diferida();
  const { api, tmp, esperarTarea } = await montar(t, {
    runAuditFn: async () => {
      await lenta.promesa;
      return { estado: 'EXITOSA', programa: 'app', rutaSalida: null, totales: {} };
    },
  });
  const app = path.join(tmp, 'app');
  await fs.mkdir(app);
  const tarea = await api('/api/tareas/auditoria', { method: 'POST', body: { rutaAplicativo: app } });
  assert.equal(tarea.status, 202);

  const put = await api('/api/config', { method: 'PUT', body: { maxLineasBloque: 10 } });
  assert.equal(put.status, 409);
  assert.equal(put.json.error.code, 'TAREA_EN_CURSO');
  assert.equal(put.json.error.detalle.tareaActiva.id, tarea.json.tarea.id);
  assert.equal((await api('/api/config/extensiones', { method: 'POST', body: { extension: '.x' } })).status, 409);

  lenta.resolver();
  assert.equal((await esperarTarea(tarea.json.tarea.id)).estado, 'completada');
  assert.equal((await api('/api/config', { method: 'PUT', body: { maxLineasBloque: 10 } })).status, 200);
});
