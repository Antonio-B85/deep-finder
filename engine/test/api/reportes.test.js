// Pruebas del Módulo 3: búsqueda/selección de informes en claude_response y servicio seguro del HTML.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { estadoClaudeCarpeta, rutaEsperadaEnNombre } from '../../src/api/servicios/reportesClaude.js';
import { crearTmp } from '../helpers.js';
import { crearAuditoriaFicticia, crearConfig, cruda, levantar, resumenFicticio } from './apiHelpers.js';

const AUD = 'Auditoria_090000_04032026_EXITOSA';
const HTML = '<!DOCTYPE html><html><body>informe</body></html>';

/** Auditoría con la carpeta `config` y los HTML indicados en `config/claude_response/...`. */
async function auditoriaConHtml(t, htmls = {}) {
  const tmp = await crearTmp(t);
  const outputBase = path.join(tmp, 'Deep Finder');
  const resumen = resumenFicticio({
    hora: '090000',
    fecha: '04032026',
    archivos: [{ origen: 'config\\app.log', errores: [{ patronId: 'ERROR', count: 1 }] }],
  });
  const archivos = {};
  for (const [rel, contenido] of Object.entries(htmls)) archivos[`config/claude_response/${rel}`] = contenido ?? HTML;
  const rutaAuditoria = await crearAuditoriaFicticia(outputBase, 'app', AUD, { resumen, archivos });
  return { tmp, outputBase, rutaAuditoria };
}

const estado = (rutaAuditoria, extra = {}) =>
  estadoClaudeCarpeta({ rutaAuditoria, carpetaReplicada: 'config', rutaRelativa: 'config', maxProfundidad: 5, ...extra });

test('la <RUTA> esperada es la misma que genera el Módulo 2', () => {
  assert.equal(rutaEsperadaEnNombre('client\\src\\lib'), 'CLIENT_SRC_LIB');
  assert.equal(rutaEsperadaEnNombre(''), 'RAIZ');
  assert.equal(rutaEsperadaEnNombre('config/'), 'CONFIG');
});

test('selección: INCOMPLETA previo + COMPLETA posterior → completado (y al revés → fallido)', async (t) => {
  const a = await auditoriaConHtml(t, {
    'MEJORA_CONFIG_100000_04032026_INCOMPLETA.html': null,
    'MEJORA_CONFIG_120000_04032026_COMPLETA.html': null,
  });
  const r = await estado(a.rutaAuditoria);
  assert.equal(r.estado, 'completado');
  assert.equal(r.html.nombre, 'MEJORA_CONFIG_120000_04032026_COMPLETA.html');
  assert.equal(r.html.id, 'config/claude_response/MEJORA_CONFIG_120000_04032026_COMPLETA.html');
  assert.deepEqual(r.historial.map((h) => h.hora), ['120000', '100000']);

  const b = await auditoriaConHtml(t, {
    'MEJORA_CONFIG_100000_04032026_COMPLETA.html': null,
    'MEJORA_CONFIG_120000_04032026_INCOMPLETA.html': null,
  });
  assert.equal((await estado(b.rutaAuditoria)).estado, 'fallido');

  // FALLIDA se tolera como fallido; la fecha del nombre pesa más que la hora (día siguiente gana).
  const c = await auditoriaConHtml(t, {
    'MEJORA_CONFIG_235959_04032026_COMPLETA.html': null,
    'MEJORA_CONFIG_000001_05032026_FALLIDA.html': null,
  });
  const rc = await estado(c.rutaAuditoria);
  assert.equal(rc.estado, 'fallido');
  assert.equal(rc.html.estadoArchivo, 'FALLIDA');
});

test('selección: sufijo _2 gana, luego mtime, y el resultado es estable', async (t) => {
  const a = await auditoriaConHtml(t, {
    'MEJORA_CONFIG_120000_04032026_COMPLETA.html': null,
    'MEJORA_CONFIG_120000_04032026_INCOMPLETA_2.html': null,
  });
  // Mismo mtime para que decida el sufijo.
  const dir = path.join(a.rutaAuditoria, 'config', 'claude_response');
  const fijo = new Date(2026, 2, 4, 12, 0, 0);
  for (const f of await fs.readdir(dir)) await fs.utimes(path.join(dir, f), fijo, fijo);
  assert.equal((await estado(a.rutaAuditoria)).html.nombre, 'MEJORA_CONFIG_120000_04032026_INCOMPLETA_2.html');

  // Misma fecha/hora en dos subcarpetas, sin sufijo: decide el mtime.
  const b = await auditoriaConHtml(t, {
    'corrida_1/MEJORA_CONFIG_120000_04032026_COMPLETA.html': null,
    'corrida_2/MEJORA_CONFIG_120000_04032026_INCOMPLETA.html': null,
  });
  const base = path.join(b.rutaAuditoria, 'config', 'claude_response');
  await fs.utimes(path.join(base, 'corrida_1', 'MEJORA_CONFIG_120000_04032026_COMPLETA.html'), new Date(2026, 2, 5), new Date(2026, 2, 5));
  await fs.utimes(path.join(base, 'corrida_2', 'MEJORA_CONFIG_120000_04032026_INCOMPLETA.html'), new Date(2026, 2, 4), new Date(2026, 2, 4));
  const r1 = await estado(b.rutaAuditoria);
  assert.equal(r1.html.id, 'config/claude_response/corrida_1/MEJORA_CONFIG_120000_04032026_COMPLETA.html');
  assert.equal(r1.estado, 'completado');
  const r2 = await estado(b.rutaAuditoria);
  assert.deepEqual(r2.historial.map((h) => h.id), r1.historial.map((h) => h.id), 'misma respuesta en cada llamada');
});

test('subcarpetas: búsqueda recursiva, límite de profundidad, otra carpeta y HTML no reconocidos', async (t) => {
  const a = await auditoriaConHtml(t, {
    'corrida_1/MEJORA_CONFIG_100000_04032026_COMPLETA.html': null,
    'corrida_2/sub/MEJORA_CONFIG_110000_04032026_INCOMPLETA.html': null,
    'a/b/c/d/e/f/MEJORA_CONFIG_230000_04032026_COMPLETA.html': null,
    'MEJORA_OTRA_CARPETA_235900_04032026_COMPLETA.html': null,
    'notas.html': null,
  });
  const r = await estado(a.rutaAuditoria);
  assert.equal(r.estado, 'fallido');
  assert.equal(r.html.id, 'config/claude_response/corrida_2/sub/MEJORA_CONFIG_110000_04032026_INCOMPLETA.html');
  assert.ok(!r.historial.some((h) => h.id.includes('a/b/c')), 'más profundo que el máximo se ignora');
  const otra = r.historial.find((h) => h.nombre.startsWith('MEJORA_OTRA'));
  assert.equal(otra.coincideCarpeta, false);
  assert.deepEqual(r.advertencias, [{ code: 'HTML_NO_RECONOCIDO', id: 'config/claude_response/notas.html' }]);

  assert.equal((await estado(a.rutaAuditoria, { maxProfundidad: 0 })).estado, 'pendiente');
  const vacia = await auditoriaConHtml(t, {});
  assert.deepEqual(await estado(vacia.rutaAuditoria), { estado: 'pendiente', html: null, historial: [], advertencias: [] });
  assert.equal((await estado(vacia.rutaAuditoria, { procesando: true })).estado, 'procesando');
});

test('servicio del HTML: 200 con CSP y nosniff, también en subcarpetas', async (t) => {
  const a = await auditoriaConHtml(t, {
    'MEJORA_CONFIG_120000_04032026_COMPLETA.html': null,
    'corrida_2/MEJORA_CONFIG_130000_04032026_COMPLETA.html': null,
  });
  const { api } = await levantar(t, { outputBase: a.outputBase, rutaConfig: await crearConfig(a.tmp) });
  const d = await api(`/api/proyectos/app/auditorias/${AUD}`);
  const url = d.json.carpetas[0].claude.html.url;
  assert.equal(url, `/api/reportes/app/${AUD}/config/claude_response/corrida_2/MEJORA_CONFIG_130000_04032026_COMPLETA.html`);
  const r = await api(url);
  assert.equal(r.status, 200);
  assert.equal(r.texto, HTML);
  assert.match(r.headers.get('content-type'), /^text\/html; charset=utf-8/);
  assert.match(r.headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
});

test('servicio del HTML: path traversal y archivos fuera de claude_response → 400/404', async (t) => {
  const a = await auditoriaConHtml(t, { 'MEJORA_CONFIG_120000_04032026_COMPLETA.html': null });
  // Un HTML con nombre válido fuera de claude_response y un secreto fuera de la base.
  await fs.writeFile(path.join(a.rutaAuditoria, 'config', 'MEJORA_CONFIG_120000_04032026_COMPLETA.html'), 'fuera');
  await fs.writeFile(path.join(a.tmp, 'secreto.html'), 'secreto');
  await fs.writeFile(path.join(a.rutaAuditoria, 'config', 'claude_response', 'datos.txt'), 'x');
  const { puerto } = await levantar(t, { outputBase: a.outputBase, rutaConfig: await crearConfig(a.tmp) });
  const pref = `/api/reportes/app/${AUD}`;

  const casos = [
    [`${pref}/config/claude_response/../../../../secreto.html`, [400]],
    [`${pref}/config/claude_response/%2e%2e/%2e%2e/%2e%2e/%2e%2e/secreto.html`, [400]],
    [`${pref}/config/claude_response/..%5c..%5c..%5c..%5csecreto.html`, [400]],
    [`${pref}/C%3A%5CWindows%5Cwin.ini`, [400]],
    [`${pref}/%2Fetc%2Fpasswd`, [400]],
    [`${pref}/config/claude_response/MEJORA%00.html`, [400]],
    [`${pref}/config/MEJORA_CONFIG_120000_04032026_COMPLETA.html`, [404]],
    [`${pref}/config/claude_response/datos.txt`, [404]],
    [`${pref}/config/claude_response/MEJORA_CONFIG_000000_04032026_COMPLETA.html`, [404]],
    [`/api/reportes/app/..%5c..%5c/config/claude_response/x.html`, [400]],
    [`/api/reportes/..%2F..%2F/${AUD}/config/claude_response/x.html`, [400]],
    [`/api/reportes/app/%E0%A4%A/x`, [400]],
  ];
  for (const [ruta, esperados] of casos) {
    const r = await cruda(puerto, ruta);
    assert.ok(esperados.includes(r.status), `${ruta} → ${r.status} ${r.texto}`);
    assert.doesNotMatch(r.texto, /secreto|fuera/);
  }
  const bueno = await cruda(puerto, `${pref}/config/claude_response/MEJORA_CONFIG_120000_04032026_COMPLETA.html`);
  assert.equal(bueno.status, 200);
});

test('servicio del HTML: junction/symlink dentro de claude_response que apunta fuera → 404', async (t) => {
  const a = await auditoriaConHtml(t, { 'MEJORA_CONFIG_120000_04032026_COMPLETA.html': null });
  const fuera = path.join(a.tmp, 'fuera');
  await fs.mkdir(fuera);
  await fs.writeFile(path.join(fuera, 'MEJORA_CONFIG_230000_04032026_COMPLETA.html'), 'secreto');
  try {
    await fs.symlink(fuera, path.join(a.rutaAuditoria, 'config', 'claude_response', 'enlace'), 'junction');
  } catch (e) {
    t.skip(`El sistema no permite crear el enlace: ${e.code}`);
    return;
  }
  const { puerto } = await levantar(t, { outputBase: a.outputBase, rutaConfig: await crearConfig(a.tmp) });
  const r = await cruda(puerto, `/api/reportes/app/${AUD}/config/claude_response/enlace/MEJORA_CONFIG_230000_04032026_COMPLETA.html`);
  assert.equal(r.status, 404);
  assert.doesNotMatch(r.texto, /secreto/);
  // Y la búsqueda no sigue el enlace.
  const est = await estado(a.rutaAuditoria);
  assert.equal(est.html.nombre, 'MEJORA_CONFIG_120000_04032026_COMPLETA.html');
  assert.equal(est.historial.length, 1);
});
