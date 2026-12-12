// 1. Salud y contrato de los endpoints que consumen Ejecución y Auditoría (servidor real del Módulo 3).
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { api, auditarPorApi, esperarSinTarea, esperarTarea, estadoE2E, modoClaude } from './apoyo.js';

test.describe.configure({ mode: 'serial' });

let auditoria;
let proyecto;

test.afterEach(async () => {
  await esperarSinTarea();
  await modoClaude('ok');
});

test('GET /api/salud', async () => {
  const { status, json } = await api('/api/salud');
  expect(status).toBe(200);
  expect(json).toMatchObject({ ok: true, version: expect.any(String), outputBase: estadoE2E().salida });
});

test('POST /api/tareas/auditoria → 202 → sondeo hasta completada (EXITOSA)', async () => {
  await esperarSinTarea();
  const { status, json } = await api('/api/tareas/auditoria', { method: 'POST', body: { rutaAplicativo: estadoE2E().app } });
  expect(status).toBe(202);
  expect(json.tarea).toMatchObject({ id: expect.any(String), tipo: 'auditoria', estado: 'ejecutando', fase: 'escaneando', transcurridoMs: expect.any(Number) });
  const t = await esperarTarea(json.tarea.id);
  expect(t.estado).toBe('completada');
  expect(t.resultado).toMatchObject({ estado: 'EXITOSA', proyecto: 'app-e2e', auditoria: expect.stringMatching(/^Auditoria_\d{6}_\d{8}_EXITOSA/), totales: expect.any(Object) });
  auditoria = t.resultado.auditoria;
  proyecto = t.resultado.proyecto;
});

test('ruta inexistente → 400 RUTA_INVALIDA', async () => {
  const { status, json } = await api('/api/tareas/auditoria', { method: 'POST', body: { rutaAplicativo: path.join(estadoE2E().tmp, 'no existe') } });
  expect(status).toBe(400);
  expect(json.error).toMatchObject({ code: 'RUTA_INVALIDA', mensaje: expect.any(String) });
});

test('proyectos, auditorías y detalle tienen las claves que usa la UI', async () => {
  const p = await api('/api/proyectos');
  expect(p.json.proyectos).toEqual(expect.arrayContaining([expect.objectContaining({ nombre: proyecto })]));

  const a = await api(`/api/proyectos/${encodeURIComponent(proyecto)}/auditorias`);
  const item = a.json.auditorias.find((x) => x.nombre === auditoria);
  expect(item).toMatchObject({ estado: 'EXITOSA', resumenDisponible: true, rutaAplicativo: estadoE2E().app, timestamp: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/) });

  const d = await api(`/api/proyectos/${encodeURIComponent(proyecto)}/auditorias/${encodeURIComponent(auditoria)}`);
  expect(d.status).toBe(200);
  expect(d.json.auditoria).toMatchObject({ proyecto, nombre: auditoria, timestamp: item.timestamp });
  const rutas = d.json.carpetas.map((c) => c.rutaRelativa).sort();
  // otras specs pueden añadir carpetas a la app compartida: se exigen al menos las del fixture inicial
  expect(rutas).toEqual(expect.arrayContaining(['', 'client\\src\\components', 'server\\routes']));
  expect(rutas).not.toContain('server'); // limpio.log no tiene errores: no aparece
  for (const c of d.json.carpetas) {
    expect(c).toMatchObject({ rutaNormalizada: expect.any(String), claude: { estado: 'pendiente', html: null }, totales: { archivos: expect.any(Number), erroresUnicos: expect.any(Number), ocurrencias: expect.any(Number) } });
    for (const f of c.archivos) {
      expect(f).toMatchObject({ origen: expect.any(String), log: expect.stringMatching(/_revision_(exitosa|incompleta)(_\d+)?\.log$/), erroresUnicos: expect.any(Number), errores: expect.any(Array) });
    }
  }
});

test('GET …/bloques?log=<origen> devuelve el detalle real del .log auditado', async () => {
  const r = await api(`/api/proyectos/${encodeURIComponent(proyecto)}/auditorias/${encodeURIComponent(auditoria)}/bloques?log=${encodeURIComponent('client\\src\\components\\app.log')}`);
  expect(r.status).toBe(200);
  expect(r.json.errores[0]).toMatchObject({ n: 1, patronId: 'ERROR', count: 2, lineasOcurrencia: [3, 5] });
  expect(r.json.errores[0].bloque.some((l) => l.disparadora && l.texto.includes('ERROR conexión rechazada a la base de datos'))).toBe(true);
});

test('análisis: 409 TAREA_EN_CURSO durante otro, TIMEOUT con Claude colgado', async () => {
  test.setTimeout(120_000);
  await modoClaude('colgado', 3);
  const cuerpo = { proyecto, auditoria, carpeta: 'server\\routes' };
  const r1 = await api('/api/tareas/analisis', { method: 'POST', body: cuerpo });
  expect(r1.status).toBe(202);
  expect(r1.json.tarea).toMatchObject({ tipo: 'analisis', fase: 'consultando_claude' });
  const r2 = await api('/api/tareas/analisis', { method: 'POST', body: { ...cuerpo, carpeta: '' } });
  expect(r2.status).toBe(409);
  expect(r2.json.error.code).toBe('TAREA_EN_CURSO');
  expect(r2.json.error.detalle.tareaActiva.id).toBe(r1.json.tarea.id);
  const t = await esperarTarea(r1.json.tarea.id);
  expect(t.estado).toBe('completada');
  expect(t.resultado).toMatchObject({ estado: 'INCOMPLETA', motivo: 'TIMEOUT' });
});

test('análisis de carpeta sin hallazgos → 422 CARPETA_SIN_HALLAZGOS', async () => {
  const r = await api('/api/tareas/analisis', { method: 'POST', body: { proyecto, auditoria, carpeta: 'server' } });
  expect(r.status).toBe(422);
  expect(r.json.error.code).toBe('CARPETA_SIN_HALLAZGOS');
});

test('fallo del CLI → INCOMPLETA con motivo; COMPLETA sirve el HTML con CSP', async () => {
  await modoClaude('codigo-2');
  const r = await api('/api/tareas/analisis', { method: 'POST', body: { proyecto, auditoria, carpeta: '' } });
  const t = await esperarTarea(r.json.tarea.id);
  expect(t.resultado).toMatchObject({ estado: 'INCOMPLETA', motivo: expect.stringMatching(/^CODIGO_SALIDA_2/) });

  await modoClaude('ok');
  const nueva = await auditarPorApi(estadoE2E().app);
  const r2 = await api('/api/tareas/analisis', { method: 'POST', body: { proyecto, auditoria: nueva.resultado.auditoria, carpeta: '' } });
  const t2 = await esperarTarea(r2.json.tarea.id);
  expect(t2.resultado.estado).toBe('COMPLETA');
  expect(t2.resultado.html.url).toMatch(/^\/api\/reportes\/.+\/claude_response\/MEJORA_RAIZ_\d{6}_\d{8}_COMPLETA(_\d+)?\.html$/);
  const html = await api(t2.resultado.html.url);
  expect(html.status).toBe(200);
  expect(html.headers.get('content-type')).toBe('text/html; charset=utf-8');
  expect(html.headers.get('content-security-policy')).toMatch(/default-src 'none'/);
  expect(html.texto).toContain('Imprimir / Guardar como PDF');
});
