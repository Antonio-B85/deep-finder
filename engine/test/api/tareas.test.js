// Pruebas del Módulo 3: tareas, bloqueo global y captura de errores (docs/plan-modulo-3.md §3.B).
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { AHORA, auditar, crearArbol, crearTmp } from '../helpers.js';
import { crearConfig, diferida, levantar } from './apiHelpers.js';

async function montar(t, deps = {}) {
  const tmp = await crearTmp(t);
  const rutaConfig = await crearConfig(tmp);
  const outputBase = path.join(tmp, 'Deep Finder');
  const app = path.join(tmp, 'miApp');
  await crearArbol(app, { 'config/app.log': 'ERROR fallo\n', 'raiz.log': 'FATAL no arranca\n' });
  const servidor = await levantar(t, { outputBase, rutaConfig, now: AHORA, ...deps });
  return { ...servidor, tmp, outputBase, app, rutaConfig };
}

/** Ejecutor de Claude falso con un resultado fijo. */
const ejecutor = (estado, motivo = null) => async () => ({
  estado,
  texto: estado === 'COMPLETA' ? '## Resumen ejecutivo\n- ok' : '',
  motivo,
  detalle: motivo ? `detalle ${motivo}` : undefined,
  advertencias: [],
  duracionMs: 1,
  metadatos: {},
});

test('auditoría real: 202, estado ejecutando → completada con resumen del motor', async (t) => {
  const { api, esperarTarea, app } = await montar(t);
  const r = await api('/api/tareas/auditoria', { method: 'POST', body: { rutaAplicativo: app } });
  assert.equal(r.status, 202);
  assert.equal(r.json.tarea.estado, 'ejecutando');
  assert.equal(r.json.tarea.tipo, 'auditoria');
  assert.equal(r.json.tarea.parametros.proyecto, 'miApp');

  const fin = await esperarTarea(r.json.tarea.id);
  assert.equal(fin.estado, 'completada');
  assert.equal(fin.resultado.estado, 'EXITOSA');
  assert.equal(fin.resultado.proyecto, 'miApp');
  assert.equal(fin.resultado.auditoria, 'Auditoria_143005_07122026_EXITOSA');
  assert.equal(fin.resultado.totales.archivosConErrores, 2);
  assert.equal((await api('/api/tareas/actual')).json.tarea, null);
  assert.equal((await api('/api/tareas')).json.tareas.length, 1);
});

test('bloqueo: segunda tarea mientras hay otra → 409 TAREA_EN_CURSO con la tarea activa', async (t) => {
  const lenta = diferida();
  const { api, esperarTarea, app } = await montar(t, {
    runAuditFn: async () => {
      await lenta.promesa;
      return { estado: 'EXITOSA', programa: 'miApp', rutaSalida: null, totales: {} };
    },
  });
  const a = await api('/api/tareas/auditoria', { method: 'POST', body: { rutaAplicativo: app } });
  assert.equal(a.status, 202);

  const actual = await api('/api/tareas/actual');
  assert.equal(actual.json.tarea.id, a.json.tarea.id);
  assert.equal(actual.json.tarea.fase, 'escaneando');

  const b = await api('/api/tareas/auditoria', { method: 'POST', body: { rutaAplicativo: app } });
  assert.equal(b.status, 409);
  assert.equal(b.json.error.code, 'TAREA_EN_CURSO');
  assert.equal(b.json.error.detalle.tareaActiva.id, a.json.tarea.id);

  const c = await api('/api/tareas/analisis', { method: 'POST', body: { proyecto: 'miApp', auditoria: 'Auditoria_143005_07122026_EXITOSA', carpeta: '' } });
  assert.equal(c.status, 409);

  lenta.resolver();
  assert.equal((await esperarTarea(a.json.tarea.id)).estado, 'completada');
});

test('una excepción del motor deja la tarea fallida con su código', async (t) => {
  const { api, esperarTarea, app } = await montar(t, {
    runAuditFn: async () => {
      throw Object.assign(new Error('disco lleno'), { code: 'ENOSPC' });
    },
  });
  const r = await api('/api/tareas/auditoria', { method: 'POST', body: { rutaAplicativo: app } });
  const fin = await esperarTarea(r.json.tarea.id);
  assert.equal(fin.estado, 'fallida');
  assert.deepEqual(fin.error, { code: 'ENOSPC', mensaje: 'disco lleno' });
  assert.equal((await api(`/api/tareas/no-existe`)).status, 404);
});

test('validación de la ruta del aplicativo → 400 RUTA_INVALIDA', async (t) => {
  const { api, tmp, outputBase } = await montar(t);
  await fs.writeFile(path.join(tmp, 'archivo.txt'), 'x');
  await fs.mkdir(path.join(outputBase, 'algo'), { recursive: true });
  for (const rutaAplicativo of [undefined, '', 'relativa\\carpeta', path.join(tmp, 'no-existe'), path.join(tmp, 'archivo.txt'), outputBase, path.join(outputBase, 'algo')]) {
    const r = await api('/api/tareas/auditoria', { method: 'POST', body: { rutaAplicativo } });
    assert.equal(r.status, 400, String(rutaAplicativo));
    assert.equal(r.json.error.code, 'RUTA_INVALIDA');
  }
});

test('análisis: CLI no disponible y timeout se reportan como INCOMPLETA con su motivo', async (t) => {
  for (const motivo of ['CLI_NO_ENCONTRADO', 'TIMEOUT']) {
    const tmp = await crearTmp(t);
    const app = path.join(tmp, 'miApp');
    await crearArbol(app, { 'config/app.log': 'ERROR fallo\n' });
    const { outputBase } = await auditar(tmp, app);
    const { api, esperarTarea } = await levantar(t, {
      outputBase,
      rutaConfig: await crearConfig(tmp),
      ejecutorClaude: ejecutor('INCOMPLETA', motivo),
      now: AHORA,
    });
    const r = await api('/api/tareas/analisis', {
      method: 'POST',
      body: { proyecto: 'miApp', auditoria: 'Auditoria_143005_07122026_EXITOSA', carpeta: 'config' },
    });
    assert.equal(r.status, 202, r.texto);
    assert.equal(r.json.tarea.fase, 'consultando_claude');
    const fin = await esperarTarea(r.json.tarea.id);
    assert.equal(fin.estado, 'completada');
    assert.equal(fin.resultado.estado, 'INCOMPLETA');
    assert.equal(fin.resultado.motivo, motivo);
    assert.match(fin.resultado.html.id, /^config\/claude_response\/MEJORA_CONFIG_143005_07122026_INCOMPLETA\.html$/);
    assert.match(fin.resultado.html.url, /^\/api\/reportes\/miApp\/Auditoria_143005_07122026_EXITOSA\/config\/claude_response\//);
  }
});

test('análisis: validaciones previas (404, 409 en curso, 422 sin hallazgos, 400)', async (t) => {
  const tmp = await crearTmp(t);
  const app = path.join(tmp, 'miApp');
  await crearArbol(app, { 'config/app.log': 'ERROR fallo\n' });
  const { outputBase } = await auditar(tmp, app);
  await fs.mkdir(path.join(outputBase, 'miApp', 'Auditoria_150000_07122026_EN_CURSO'));
  const { api } = await levantar(t, { outputBase, rutaConfig: await crearConfig(tmp), ejecutorClaude: ejecutor('COMPLETA') });
  const pedir = (body) => api('/api/tareas/analisis', { method: 'POST', body });
  const auditoria = 'Auditoria_143005_07122026_EXITOSA';

  let r = await pedir({ proyecto: 'otro', auditoria, carpeta: 'config' });
  assert.equal(r.status, 404);
  assert.equal(r.json.error.code, 'PROYECTO_NO_EXISTE');
  r = await pedir({ proyecto: 'miApp', auditoria: 'Auditoria_000000_01012026_EXITOSA', carpeta: 'config' });
  assert.equal(r.status, 404);
  assert.equal(r.json.error.code, 'AUDITORIA_NO_EXISTE');
  r = await pedir({ proyecto: 'miApp', auditoria: 'Auditoria_150000_07122026_EN_CURSO', carpeta: 'config' });
  assert.equal(r.status, 409);
  assert.equal(r.json.error.code, 'AUDITORIA_EN_CURSO');
  r = await pedir({ proyecto: 'miApp', auditoria, carpeta: 'no/hay' });
  assert.equal(r.status, 422);
  assert.equal(r.json.error.code, 'CARPETA_SIN_HALLAZGOS');
  r = await pedir({ proyecto: '..', auditoria, carpeta: 'config' });
  assert.equal(r.status, 400);
  r = await pedir({ proyecto: 'miApp', auditoria, carpeta: '..\\..' });
  assert.equal(r.status, 400);
});
