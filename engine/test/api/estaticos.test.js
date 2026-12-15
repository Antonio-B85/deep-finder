// Pruebas del Módulo 5: frontend/dist servido por la API, blindaje de /api y path traversal.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { crearTmp } from '../helpers.js';
import { crearAuditoriaFicticia, crearConfig, cruda, levantar } from './apiHelpers.js';

const SECRETO = 'SECRETO-FUERA-DE-DIST';
const CSP_REPORTE = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";

async function crearDist(base) {
  await fs.mkdir(path.join(base, 'assets'), { recursive: true });
  await fs.writeFile(path.join(base, 'index.html'), '<!doctype html><title>app</title>');
  await fs.writeFile(path.join(base, 'assets', 'index-abc.js'), 'console.log("ñ")');
  await fs.writeFile(path.join(base, 'assets', 'index-abc.css'), 'body{}');
  await fs.writeFile(path.join(base, 'assets', 'space-mono-_3x.woff2'), Buffer.from([0, 1, 2, 255]));
  await fs.writeFile(path.join(base, 'assets', 'index-abc.js.map'), '{}');
}

async function montar(t, { conDist = true } = {}) {
  const tmp = await crearTmp(t);
  const rutaFrontend = path.join(tmp, 'frontend', 'dist');
  if (conDist) await crearDist(rutaFrontend);
  await fs.writeFile(path.join(tmp, 'package.json'), JSON.stringify({ name: SECRETO }));
  const outputBase = path.join(tmp, 'Deep Finder');
  const s = await levantar(t, { outputBase, rutaConfig: await crearConfig(tmp), rutaFrontend });
  return { ...s, tmp, rutaFrontend, outputBase };
}

test('GET / y assets → 200 con su Content-Type, CSP propia y caché', async (t) => {
  const { base, puerto } = await montar(t);
  const tipos = {
    '/': 'text/html; charset=utf-8',
    '/index.html': 'text/html; charset=utf-8',
    '/?x=1': 'text/html; charset=utf-8',
    '/assets/index-abc.js': 'text/javascript; charset=utf-8',
    '/assets/index-abc.css': 'text/css; charset=utf-8',
    '/assets/space-mono-_3x.woff2': 'font/woff2',
  };
  for (const [ruta, tipo] of Object.entries(tipos)) {
    const r = await fetch(base + ruta);
    assert.equal(r.status, 200, ruta);
    assert.equal(r.headers.get('content-type'), tipo, ruta);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.match(r.headers.get('content-security-policy'), /default-src 'self'.*connect-src 'self'/);
    assert.match(r.headers.get('cache-control'), ruta.startsWith('/assets/') ? /immutable/ : /^no-cache$/);
    await r.arrayBuffer();
  }
  const fuente = await fetch(`${base}/assets/space-mono-_3x.woff2`);
  assert.deepEqual([...new Uint8Array(await fuente.arrayBuffer())], [0, 1, 2, 255]);

  const head = await cruda(puerto, '/assets/index-abc.js', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.texto, '');
  assert.equal(Number(head.headers['content-length']), Buffer.byteLength('console.log("ñ")'));
});

test('la interfaz también exige un Host local', async (t) => {
  const { puerto } = await montar(t);
  const r = await cruda(puerto, '/', { headers: { host: `evil.example:${puerto}` } });
  assert.equal(r.status, 403);
  assert.equal(r.json.error.code, 'HOST_NO_PERMITIDO');
});

for (const conDist of [true, false]) {
  test(`la API y los reportes no cambian ${conDist ? 'con' : 'sin'} frontend/dist`, async (t) => {
    const { api, puerto, outputBase } = await montar(t, { conDist });
    assert.equal((await api('/api/salud')).json.ok, true);
    assert.deepEqual((await api('/api/proyectos')).json, { proyectos: [] });
    for (const ruta of ['/api', '/api/inexistente', '/api/index.html', '/%61pi/inexistente', '/api/assets/index-abc.js']) {
      const r = await cruda(puerto, ruta);
      assert.equal(r.status, 404, ruta);
      assert.equal(r.headers['content-type'], 'application/json; charset=utf-8', ruta);
      assert.equal(r.json.error.code, 'RUTA_NO_EXISTE', ruta);
    }
    const r405 = await api('/api/salud', { method: 'DELETE' });
    assert.equal(r405.status, 405);
    assert.equal(r405.headers.get('allow'), 'GET, OPTIONS');
    const post = await api('/', { method: 'POST', body: {} });
    assert.equal(post.status, 404);
    assert.equal(post.json.error.code, 'RUTA_NO_EXISTE');

    const aud = 'Auditoria_100000_06122026_EXITOSA';
    const html = 'claude_response/MEJORA_RAIZ_100000_06122026_COMPLETA.html';
    await crearAuditoriaFicticia(outputBase, 'app', aud, { archivos: { [html]: '<p>informe</p>' } });
    const rep = await api(`/api/reportes/app/${aud}/${html}`);
    assert.equal(rep.status, 200);
    assert.equal(rep.texto, '<p>informe</p>');
    assert.equal(rep.headers.get('content-type'), 'text/html; charset=utf-8');
    assert.equal(rep.headers.get('content-security-policy'), CSP_REPORTE);
  });
}

test('path traversal y rutas no servibles → 400/403/404 en JSON, sin filtrar contenido', async (t) => {
  const { puerto, tmp, rutaFrontend } = await montar(t);
  const fuera = path.join(tmp, 'fuera');
  await fs.mkdir(fuera);
  await fs.writeFile(path.join(fuera, 'x.json'), SECRETO);
  await fs.symlink(fuera, path.join(rutaFrontend, 'enlace'), 'junction'); // no requiere privilegios en Windows
  const rutas = [
    '/../../package.json',
    '/assets/../../../package.json',
    '/%2e%2e/%2e%2e/package.json',
    '/..%2f..%2fpackage.json',
    '/..%5c..%5cpackage.json',
    '/..\\..\\package.json',
    '/%252e%252e/%252e%252e/package.json',
    `/${encodeURIComponent(path.join(tmp, 'package.json'))}`,
    '/C:/Windows/win.ini',
    '/index.html%00.js',
    '/index.html::$DATA',
    '/index.html.',
    '/%zz',
    '/enlace/x.json',
    '/assets',
    '/assets/index-abc.js.map',
    '/no-existe.js',
    '/ejecucion',
  ];
  for (const ruta of rutas) {
    const r = await cruda(puerto, ruta);
    assert.ok([400, 403, 404].includes(r.status), `${ruta} → ${r.status}`);
    assert.ok(r.json?.error?.code, ruta);
    assert.ok(!r.texto.includes(SECRETO), ruta);
  }
});

test('sin dist: GET / → 503 en español, /api/salud → 200; al compilar no hace falta reiniciar', async (t) => {
  const { base, api, rutaFrontend } = await montar(t, { conDist: false });
  const r = await fetch(`${base}/`);
  assert.equal(r.status, 503);
  assert.equal(r.headers.get('content-type'), 'text/html; charset=utf-8');
  const texto = await r.text();
  assert.match(texto, /Falta compilar la interfaz web/);
  assert.match(texto, /npm --prefix frontend run build/);
  assert.equal((await api('/assets/x.js')).status, 404);
  assert.equal((await api('/api/salud')).status, 200);
  await crearDist(rutaFrontend);
  assert.equal((await api('/')).status, 200);
});
