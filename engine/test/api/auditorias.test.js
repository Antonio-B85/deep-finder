// Pruebas de integración del Módulo 3 con los Módulos 1 y 2 reales (docs/plan-modulo-3.md §3.C).
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { runAnalisis } from '../../src/analysis/runAnalisis.js';
import { AHORA, auditar, crearArbol, crearTmp, hashArbol, listarArbol } from '../helpers.js';
import { crearConfig, diferida, levantar } from './apiHelpers.js';

const AUDITORIA = 'Auditoria_143005_07122026_EXITOSA';

const ejecutorFijo = (estado) => async () => ({
  estado,
  texto: estado === 'COMPLETA' ? '## Resumen ejecutivo\n- ok' : '',
  motivo: estado === 'COMPLETA' ? null : 'TIMEOUT',
  advertencias: [],
  duracionMs: 1,
  metadatos: {},
});

async function preparar(t) {
  const tmp = await crearTmp(t);
  const app = path.join(tmp, 'miApp');
  await crearArbol(app, {
    'raiz.log': 'FATAL no arranca\n',
    'config/app.log': 'INFO a\nERROR Database connection failed\n    at Db.connect\n',
    'client/src/lib/lib.log': 'WARN algo\nERROR fallo en lib\nERROR fallo en lib\n',
    'limpio/ok.log': 'INFO todo bien\n',
  });
  const { resultado, outputBase } = await auditar(tmp, app);
  assert.equal(resultado.estado, 'EXITOSA');
  return { tmp, app, outputBase, rutaConfig: await crearConfig(tmp), rutaAuditoria: resultado.rutaSalida };
}

test('proyectos y auditorías: listado con fecha normalizada, totales y en curso interrumpida', async (t) => {
  const { outputBase, rutaConfig } = await preparar(t);
  await fs.mkdir(path.join(outputBase, 'miApp', 'Auditoria_090000_01122026_EN_CURSO'));
  await fs.mkdir(path.join(outputBase, 'miApp', 'otra-carpeta'));
  const { api } = await levantar(t, { outputBase, rutaConfig });

  const p = await api('/api/proyectos');
  assert.equal(p.status, 200);
  assert.deepEqual(p.json.proyectos, [
    { nombre: 'miApp', auditorias: 2, ultima: { nombre: AUDITORIA, timestamp: '2026-12-07T14:30:05', estado: 'EXITOSA' } },
  ]);

  const a = await api('/api/proyectos/miApp/auditorias');
  assert.deepEqual(a.json.auditorias.map((x) => x.nombre), [AUDITORIA, 'Auditoria_090000_01122026_EN_CURSO']);
  const [exitosa, enCurso] = a.json.auditorias;
  assert.equal(exitosa.fechaISO, '2026-12-07');
  assert.equal(exitosa.fuenteFecha, 'resumen_fechaHora');
  assert.equal(exitosa.totales.archivosConErrores, 3);
  assert.equal(enCurso.interrumpida, true);
  assert.equal(enCurso.enEjecucion, false);
  assert.equal(enCurso.fuenteFecha, 'nombre_carpeta');

  assert.equal((await api('/api/proyectos/noExiste/auditorias')).status, 404);
});

test('detalle agrupado por carpeta (raíz y anidadas) con identidad normalizada y estado pendiente', async (t) => {
  const { outputBase, rutaConfig } = await preparar(t);
  const { api } = await levantar(t, { outputBase, rutaConfig });
  const r = await api(`/api/proyectos/miApp/auditorias/${AUDITORIA}`);
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.auditoria.estado, 'EXITOSA');
  assert.deepEqual(r.json.carpetas.map((c) => c.rutaNormalizada), ['', 'client/src/lib', 'config']);

  const lib = r.json.carpetas.find((c) => c.rutaNormalizada === 'client/src/lib');
  assert.equal(lib.carpetaReplicada, path.join('client', 'src', 'lib'));
  assert.equal(lib.claude.estado, 'pendiente');
  assert.equal(lib.claude.html, null);
  assert.equal(lib.archivos[0].identidad, 'client/src/lib/lib.log');
  assert.equal(lib.archivos[0].ocurrencias, 2);
  assert.deepEqual(lib.totales, { archivos: 1, erroresUnicos: 1, ocurrencias: 2 });

  const bloques = await api(`/api/proyectos/miApp/auditorias/${AUDITORIA}/bloques?log=${encodeURIComponent('config\\app.log')}`);
  assert.equal(bloques.status, 200, bloques.texto);
  assert.equal(bloques.json.errores[0].patronId, 'ERROR');
  assert.ok(bloques.json.errores[0].bloque.some((l) => l.disparadora));
  assert.equal((await api(`/api/proyectos/miApp/auditorias/${AUDITORIA}/bloques?log=limpio/ok.log`)).status, 404);
  assert.equal((await api(`/api/proyectos/miApp/auditorias/${AUDITORIA}/bloques`)).status, 400);
});

test('ciclo de estados Claude: pendiente → procesando → completado; re-análisis fallido → fallido', async (t) => {
  const { outputBase, rutaConfig, app, rutaAuditoria } = await preparar(t);
  const hashApp = await hashArbol(app);
  const archivosAntes = await listarArbol(rutaAuditoria);

  const lenta = diferida();
  let estadoSiguiente = 'COMPLETA';
  let minuto = 0;
  const { api, esperarTarea } = await levantar(t, {
    outputBase,
    rutaConfig,
    now: () => new Date(2026, 11, 7, 15, minuto++, 0),
    ejecutorClaude: async (o) => {
      await lenta.promesa;
      return ejecutorFijo(estadoSiguiente)(o);
    },
  });
  const detalleConfig = async () =>
    (await api(`/api/proyectos/miApp/auditorias/${AUDITORIA}`)).json.carpetas.find((c) => c.rutaNormalizada === 'config').claude;

  assert.equal((await detalleConfig()).estado, 'pendiente');
  const t1 = await api('/api/tareas/analisis', { method: 'POST', body: { proyecto: 'miApp', auditoria: AUDITORIA, carpeta: 'config' } });
  assert.equal(t1.status, 202, t1.texto);
  assert.equal((await detalleConfig()).estado, 'procesando');

  const dup = await api('/api/tareas/analisis', { method: 'POST', body: { proyecto: 'miApp', auditoria: AUDITORIA, carpeta: 'config' } });
  assert.equal(dup.status, 409);
  assert.equal(dup.json.error.code, 'TAREA_EN_CURSO');

  lenta.resolver();
  const fin = await esperarTarea(t1.json.tarea.id);
  assert.equal(fin.resultado.estado, 'COMPLETA');
  let claude = await detalleConfig();
  assert.equal(claude.estado, 'completado');
  assert.equal(claude.html.nombre, 'MEJORA_CONFIG_150000_07122026_COMPLETA.html');

  const html = await api(claude.html.url);
  assert.equal(html.status, 200);
  assert.match(html.texto, /Imprimir \/ Guardar como PDF/);

  // Re-análisis posterior que falla: el más reciente manda.
  estadoSiguiente = 'INCOMPLETA';
  const t2 = await api('/api/tareas/analisis', { method: 'POST', body: { proyecto: 'miApp', auditoria: AUDITORIA, carpeta: 'config' } });
  await esperarTarea(t2.json.tarea.id);
  claude = await detalleConfig();
  assert.equal(claude.estado, 'fallido');
  assert.equal(claude.html.nombre, 'MEJORA_CONFIG_150100_07122026_INCOMPLETA.html');
  assert.equal(claude.historial.length, 2);

  // Solo lectura: la app auditada no cambia y en la auditoría solo aparece claude_response\.
  assert.equal(await hashArbol(app), hashApp);
  const nuevos = (await listarArbol(rutaAuditoria)).filter((x) => !archivosAntes.includes(x));
  assert.ok(nuevos.every((x) => x.startsWith('config/claude_response')), nuevos.join(', '));
});

test('las lecturas no modifican la auditoría ni la carpeta auditada', async (t) => {
  const { outputBase, rutaConfig, app } = await preparar(t);
  // Un análisis previo hecho por el Módulo 2 directamente (CLI) también se detecta.
  await runAnalisis({ rutaAuditoria: path.join(outputBase, 'miApp', AUDITORIA), carpeta: '', config: { claude: { comando: 'x' } }, now: AHORA, ejecutor: ejecutorFijo('COMPLETA') });
  const antes = [await hashArbol(outputBase), await hashArbol(app)];
  const { api } = await levantar(t, { outputBase, rutaConfig });
  await api('/api/proyectos');
  await api('/api/proyectos/miApp/auditorias');
  const d = await api(`/api/proyectos/miApp/auditorias/${AUDITORIA}`);
  assert.equal(d.json.carpetas.find((c) => c.rutaNormalizada === '').claude.estado, 'completado');
  assert.equal(d.json.carpetas.find((c) => c.rutaNormalizada === '').claude.html.nombre, 'MEJORA_RAIZ_143005_07122026_COMPLETA.html');
  await api('/api/proyectos/miApp/dashboard');
  await api('/api/proyectos/miApp/dashboard/catalogo');
  assert.deepEqual([await hashArbol(outputBase), await hashArbol(app)], antes);
});

test('auditoría en curso → detalle 409 AUDITORIA_EN_CURSO; sin resumen → 404', async (t) => {
  const { outputBase, rutaConfig } = await preparar(t);
  await fs.mkdir(path.join(outputBase, 'miApp', 'Auditoria_090000_01122026_EN_CURSO'));
  await fs.mkdir(path.join(outputBase, 'miApp', 'Auditoria_090000_02122026_FALLIDA'));
  const { api } = await levantar(t, { outputBase, rutaConfig });
  const enCurso = await api('/api/proyectos/miApp/auditorias/Auditoria_090000_01122026_EN_CURSO');
  assert.equal(enCurso.status, 409);
  assert.equal(enCurso.json.error.code, 'AUDITORIA_EN_CURSO');
  const sinResumen = await api('/api/proyectos/miApp/auditorias/Auditoria_090000_02122026_FALLIDA');
  assert.equal(sinResumen.status, 404);
  assert.equal(sinResumen.json.error.code, 'SIN_RESUMEN');
  assert.equal((await api('/api/proyectos/miApp/auditorias/no-es-auditoria')).status, 400);
});
