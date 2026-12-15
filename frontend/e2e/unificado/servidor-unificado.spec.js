// Módulo 5: toda la aplicación desde una sola URL (127.0.0.1:4792) con el build de producción, sin Vite.
import net from 'node:net';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { api, buscarArchivos, esperarSinTarea, estadoE2E, modoClaude, PUERTO_API, registrarPeticiones } from '../apoyo.js';

test.describe.configure({ mode: 'serial' });

const ORIGEN = `http://127.0.0.1:${PUERTO_API}`;
const SOLO_LOCAL = new RegExp(`^(http://127\\.0\\.0\\.1:${PUERTO_API}/|data:|blob:)`);

/** Errores de página y de consola (incluye los bloqueos de la CSP). El navegador pide favicon.ico por su cuenta. */
function registrarErrores(page) {
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico')) errores.push(m.text());
  });
  return errores;
}

const viteActivo = () =>
  new Promise((resolve) => {
    const s = net.connect(5173, '127.0.0.1');
    s.once('connect', () => {
      s.destroy();
      resolve(true);
    });
    s.once('error', () => resolve(false));
  });

test('la aplicación carga desde una única URL, sin Vite, con las 4 pestañas y la fuente local', async ({ page }) => {
  expect(PUERTO_API).toBe(4792);
  expect(await viteActivo()).toBe(false);
  const urls = registrarPeticiones(page);
  const errores = registrarErrores(page);

  const respuesta = await page.goto('/');
  expect(respuesta.status()).toBe(200);
  expect(respuesta.headers()['content-security-policy']).toContain("connect-src 'self'");

  const titulos = { Ejecución: 'Ejecución', Auditoría: 'Auditoría de Hallazgos', Dashboard: 'Dashboard', Configuración: 'Configuración' };
  for (const [pestana, titulo] of Object.entries(titulos)) {
    await page.getByRole('button', { name: pestana }).click();
    await expect(page.getByRole('heading', { level: 1, name: titulo })).toBeVisible();
  }
  await expect(page.getByLabel('Tamaño máximo de archivo (MB)')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.fonts.check('16px "Space Mono"'))).toBe(true);

  expect(urls.some((u) => u.startsWith(`${ORIGEN}/assets/`))).toBe(true);
  expect(urls.some((u) => u.startsWith(`${ORIGEN}/api/`))).toBe(true);
  for (const u of urls) expect(u).toMatch(SOLO_LOCAL);
  expect(errores).toEqual([]);
});

test('auditar → Procesar con el Claude falso → Abrir HTML → Dashboard, todo en el mismo origen', async ({ page, context }) => {
  await esperarSinTarea();
  await modoClaude('ok');
  const urls = registrarPeticiones(page);
  const errores = registrarErrores(page);
  await page.goto('/');

  await page.getByLabel('Ruta del proyecto').fill(estadoE2E().app);
  await page.getByRole('button', { name: 'Auditar' }).click();
  await expect(page.getByTestId('resultado-titulo')).toHaveText('Auditoría Exitosa', { timeout: 60_000 });
  await page.getByRole('button', { name: 'Ir a Auditoría' }).click();

  const tarjeta = page.locator('[data-testid="tarjeta-carpeta"][data-clave$="|client/src/components"]');
  await expect(tarjeta.getByTestId('estado-carpeta')).toHaveText('No procesado');
  await tarjeta.getByRole('button', { name: 'Procesar' }).click();
  await expect(tarjeta.getByTestId('estado-carpeta')).toHaveText('Completado', { timeout: 60_000 });
  expect(buscarArchivos(path.join(estadoE2E().salida, 'app-e2e'), /^MEJORA_CLIENT_SRC_COMPONENTS_.*_COMPLETA\.html$/)).toHaveLength(1);

  const [informe] = await Promise.all([context.waitForEvent('page'), tarjeta.getByRole('button', { name: 'Abrir HTML' }).click()]);
  await informe.waitForLoadState();
  expect(informe.url().startsWith(`${ORIGEN}/api/reportes/app-e2e/`)).toBe(true);
  await expect(informe.getByText('Imprimir / Guardar como PDF')).toBeVisible();
  await expect(informe.locator('body')).toContainText('Resumen ejecutivo');
  await informe.close();

  await page.getByRole('button', { name: 'Dashboard' }).click();
  await expect(page.getByTestId('dashboard')).toBeVisible();

  for (const u of urls) expect(u).toMatch(SOLO_LOCAL);
  expect(errores).toEqual([]);
});

test('la API sigue respondiendo JSON y los archivos del repositorio no se exponen', async () => {
  const inexistente = await api('/api/inexistente');
  expect(inexistente.status).toBe(404);
  expect(inexistente.headers.get('content-type')).toBe('application/json; charset=utf-8');
  expect(inexistente.json.error.code).toBe('RUTA_NO_EXISTE');
  for (const ruta of ['/package.json', '/src/main.jsx', '/..%2f..%2fpackage.json']) expect((await api(ruta)).status).toBe(404);
});
