// Pruebas del Módulo 3: Host, CORS, cuerpo JSON y códigos HTTP comunes.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { crearTmp } from '../helpers.js';
import { crearConfig, cruda, levantar } from './apiHelpers.js';

async function montar(t, servidor = {}) {
  const tmp = await crearTmp(t);
  const rutaConfig = await crearConfig(tmp);
  return levantar(t, {
    outputBase: path.join(tmp, 'Deep Finder'),
    rutaConfig,
    servidor: { origenesPermitidos: ['http://localhost:5173', 'http://127.0.0.1:5173'], maxBytesCuerpo: 200, ...servidor },
  });
}

test('salud responde y lista proyectos vacía sin carpeta de salida', async (t) => {
  const { api } = await montar(t);
  const r = await api('/api/salud');
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
  assert.deepEqual((await api('/api/proyectos')).json, { proyectos: [] });
});

test('Host ajeno → 403 HOST_NO_PERMITIDO (anti DNS-rebinding); localhost con el puerto → 200', async (t) => {
  const { puerto } = await montar(t);
  const malo = await cruda(puerto, '/api/salud', { headers: { host: `evil.example:${puerto}` } });
  assert.equal(malo.status, 403);
  assert.equal(malo.json.error.code, 'HOST_NO_PERMITIDO');
  const otroPuerto = await cruda(puerto, '/api/salud', { headers: { host: 'localhost:1' } });
  assert.equal(otroPuerto.status, 403);
  const bueno = await cruda(puerto, '/api/salud', { headers: { host: `localhost:${puerto}` } });
  assert.equal(bueno.status, 200);
});

test('CORS: origen permitido recibe cabeceras exactas; origen ajeno → 403', async (t) => {
  const { api } = await montar(t);
  const ok = await api('/api/salud', { headers: { origin: 'http://localhost:5173' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('access-control-allow-origin'), 'http://localhost:5173');
  assert.equal(ok.headers.get('vary'), 'Origin');

  const ajeno = await api('/api/salud', { headers: { origin: 'http://evil.example' } });
  assert.equal(ajeno.status, 403);
  assert.equal(ajeno.json.error.code, 'ORIGEN_NO_PERMITIDO');
  assert.equal(ajeno.headers.get('access-control-allow-origin'), null);
});

test('preflight OPTIONS → 204 con métodos y cabeceras permitidos', async (t) => {
  const { api } = await montar(t);
  const r = await api('/api/config', {
    method: 'OPTIONS',
    headers: { origin: 'http://127.0.0.1:5173', 'access-control-request-method': 'PUT' },
  });
  assert.equal(r.status, 204);
  assert.equal(r.headers.get('access-control-allow-origin'), 'http://127.0.0.1:5173');
  assert.match(r.headers.get('access-control-allow-methods'), /PUT/);
  assert.match(r.headers.get('access-control-allow-headers'), /Content-Type/);
});

test('cuerpo: 415 sin JSON, 400 JSON inválido, 413 demasiado grande', async (t) => {
  const { api } = await montar(t);
  const sinTipo = await api('/api/tareas/auditoria', { method: 'POST', body: '{}', headers: { 'content-type': 'text/plain' } });
  assert.equal(sinTipo.status, 415);
  assert.equal(sinTipo.json.error.code, 'TIPO_NO_SOPORTADO');

  const roto = await api('/api/tareas/auditoria', { method: 'POST', body: '{no json' });
  assert.equal(roto.status, 400);
  assert.equal(roto.json.error.code, 'JSON_INVALIDO');

  const grande = await api('/api/tareas/auditoria', { method: 'POST', body: { rutaAplicativo: 'x'.repeat(500) } });
  assert.equal(grande.status, 413);
  assert.equal(grande.json.error.code, 'CUERPO_DEMASIADO_GRANDE');
});

test('ruta desconocida → 404; método no permitido → 405 con Allow', async (t) => {
  const { api } = await montar(t);
  const r404 = await api('/api/no-existe');
  assert.equal(r404.status, 404);
  assert.equal(r404.json.error.code, 'RUTA_NO_EXISTE');
  const r405 = await api('/api/config', { method: 'DELETE' });
  assert.equal(r405.status, 405);
  assert.equal(r405.json.error.code, 'METODO_NO_PERMITIDO');
  assert.match(r405.headers.get('allow'), /GET/);
  assert.match(r405.headers.get('allow'), /PUT/);
});
