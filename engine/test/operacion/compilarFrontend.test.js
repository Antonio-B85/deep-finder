// Pruebas del Módulo 5: compilación condicional de frontend/dist (con un compilador inyectado).
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { asegurarFrontend, estadoBuild } from '../../src/operacion/compilarFrontend.js';
import { crearTmp } from '../helpers.js';

const HTML = '<script type="module" crossorigin src="/assets/a.js"></script><link rel="stylesheet" href="/assets/a.css">';
const ANTES = new Date('2026-01-01T10:00:00');
const DESPUES = new Date('2026-01-01T11:00:00');

async function escribir(ruta, contenido, fecha) {
  await fs.mkdir(path.dirname(ruta), { recursive: true });
  await fs.writeFile(ruta, contenido);
  if (fecha) await fs.utimes(ruta, fecha, fecha);
}

/** Proyecto con fuentes antiguas, dependencias instaladas y (opcionalmente) un build más reciente. */
async function proyecto(t, { build = true } = {}) {
  const raiz = await crearTmp(t);
  const f = (...p) => path.join(raiz, 'frontend', ...p);
  await fs.mkdir(f('node_modules'), { recursive: true });
  await escribir(f('index.html'), '<html>', ANTES);
  await escribir(f('src', 'main.jsx'), 'x', ANTES);
  await escribir(f('src', 'vistas', 'honda', 'v.jsx'), 'x', ANTES);
  const generar = async (fecha) => {
    await escribir(f('dist', 'assets', 'a.js'), 'x');
    await escribir(f('dist', 'assets', 'a.css'), 'x');
    await escribir(f('dist', 'index.html'), HTML, fecha);
  };
  if (build) await generar(new Date('2026-01-01T10:30:00'));
  const llamadas = [];
  const compilar = async (r) => {
    llamadas.push(r);
    await generar();
    return 0;
  };
  return { raiz, f, llamadas, compilar, generar, log: () => {} };
}

test('sin dist/index.html compila una vez; la segunda apertura no recompila', async (t) => {
  const p = await proyecto(t, { build: false });
  assert.equal(await estadoBuild(p.raiz), 'falta');
  assert.deepEqual(await asegurarFrontend(p), { compilado: true });
  assert.deepEqual(await asegurarFrontend(p), { compilado: false });
  assert.deepEqual(p.llamadas, [p.raiz]);
});

test('build al día: no compila', async (t) => {
  const p = await proyecto(t);
  assert.deepEqual(await asegurarFrontend(p), { compilado: false });
  assert.equal(p.llamadas.length, 0);
});

for (const [nombre, ruta] of [
  ['un archivo anidado de src', ['src', 'vistas', 'honda', 'v.jsx']],
  ['frontend/index.html', ['index.html']],
]) {
  test(`${nombre} más reciente que el build: recompila`, async (t) => {
    const p = await proyecto(t);
    await fs.utimes(p.f(...ruta), DESPUES, DESPUES);
    assert.equal(await estadoBuild(p.raiz), 'desactualizado');
    assert.deepEqual(await asegurarFrontend(p), { compilado: true });
    assert.equal(p.llamadas.length, 1);
  });
}

test('fallos de compilación: error claro y la siguiente apertura vuelve a intentarlo', async (t) => {
  const casos = {
    'código 1 sin escribir nada': async () => 1,
    'código 1 tras escribir index.html': async (p) => {
      await p.generar();
      return 1;
    },
    'código 0 sin generar index.html': async () => 0,
    'código 0 con un asset ausente': async (p) => {
      await p.generar();
      await fs.rm(p.f('dist', 'assets', 'a.css'));
      return 0;
    },
    'código 0 con index.html vacío': async (p) => {
      await escribir(p.f('dist', 'index.html'), '');
      return 0;
    },
    'excepción al lanzar': async () => {
      throw new Error('spawn falló');
    },
  };
  for (const [nombre, compilar] of Object.entries(casos)) {
    for (const build of [true, false]) {
      const p = await proyecto(t, { build });
      if (build) await fs.utimes(p.f('src', 'main.jsx'), DESPUES, DESPUES);
      await assert.rejects(asegurarFrontend({ ...p, compilar: () => compilar(p) }), { code: 'FRONTEND_NO_COMPILADO', message: /No se pudo compilar.*npm --prefix frontend run build/ }, nombre);
      assert.notEqual(await estadoBuild(p.raiz), 'al_dia', nombre);
      assert.deepEqual(await asegurarFrontend(p), { compilado: true }, nombre);
    }
  }
});

test('build al día pero dañado: error sin recompilar', async (t) => {
  const p = await proyecto(t);
  await fs.rm(p.f('dist', 'assets', 'a.js'));
  await assert.rejects(asegurarFrontend(p), { message: /dañado: falta frontend\/dist\/assets\/a\.js/ });
  assert.equal(p.llamadas.length, 0);
});

test('hay que compilar y faltan dependencias: indica npm ci y no instala nada', async (t) => {
  const p = await proyecto(t, { build: false });
  await fs.rm(p.f('node_modules'), { recursive: true });
  await assert.rejects(asegurarFrontend(p), { message: /npm --prefix frontend ci/ });
  assert.equal(p.llamadas.length, 0);
});
