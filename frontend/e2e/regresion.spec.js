// 4. Regresión: solo peticiones locales, fuente local, 4 pestañas reales y navegación sin regresiones de 4A.
import { expect, test } from '@playwright/test';
import { esperarSinTarea, estadoE2E, modoClaude, registrarPeticiones } from './apoyo.js';

const PESTANAS = ['Ejecución', 'Auditoría', 'Dashboard', 'Configuración'];

test('todas las peticiones son locales y la fuente Space Mono se sirve desde el propio servidor', async ({ page }) => {
  const urls = registrarPeticiones(page);
  await page.goto('/');
  for (const nombre of ['Auditoría', 'Dashboard', 'Configuración', 'Ejecución']) {
    await page.getByRole('button', { name: nombre }).click();
  }
  await page.evaluate(() => document.fonts.ready);
  expect(urls.length).toBeGreaterThan(0);
  for (const u of urls) expect(u).toMatch(/^(http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/|data:|blob:)/);
  expect(await page.evaluate(() => document.fonts.check('16px "Space Mono"'))).toBe(true);
  expect(urls.some((u) => /space-mono.*\.woff2?/i.test(u))).toBe(true);
});

test('4 pestañas en español con su vista real y aria-current correcto', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  const nav = page.getByRole('navigation', { name: 'Secciones de Deep Finder' });
  await expect(nav.getByRole('button')).toHaveText(PESTANAS);
  const titulos = { Ejecución: 'Ejecución', Auditoría: 'Auditoría de Hallazgos', Dashboard: 'Dashboard', Configuración: 'Configuración' };
  for (const nombre of ['Dashboard', 'Configuración', 'Auditoría', 'Ejecución']) {
    await nav.getByRole('button', { name: nombre }).click();
    await expect(page.getByRole('heading', { level: 1, name: titulos[nombre] })).toBeVisible();
    for (const otra of PESTANAS) {
      const boton = nav.getByRole('button', { name: otra });
      if (otra === nombre) await expect(boton).toHaveAttribute('aria-current', 'page');
      else await expect(boton).not.toHaveAttribute('aria-current', 'page');
    }
  }
  await expect(page.getByText('Disponible en la Etapa B')).toHaveCount(0);
});

test('navegar entre las 4 pestañas durante una auditoría no rompe Ejecución ni Auditoría', async ({ page }) => {
  test.setTimeout(120_000);
  await esperarSinTarea();
  await modoClaude('ok');
  const ruta = estadoE2E().app;
  await page.goto('/');
  await page.getByLabel('Ruta del proyecto').fill(ruta);
  await page.getByRole('button', { name: 'Auditar' }).click();
  await expect(page.getByTestId('mini-terminal')).toContainText(`> auditar "${ruta}"`);

  // Recorrido rápido mientras la auditoría está en curso (o recién terminada)
  await page.getByRole('button', { name: 'Dashboard' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
  await page.getByRole('button', { name: 'Configuración' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Configuración' })).toBeVisible();
  await expect(page.getByLabel('Tamaño máximo de archivo (MB)')).toBeVisible();
  await page.getByRole('button', { name: 'Ejecución' }).click();
  await expect(page.getByLabel('Ruta del proyecto')).toHaveValue(ruta);
  // El terminal sigue (en curso o con el resultado) y termina en EXITOSA
  await expect(page.getByTestId('resultado-titulo')).toHaveText('Auditoría Exitosa', { timeout: 60_000 });
  await expect(page.getByTestId('mini-terminal')).toContainText('Resultado: EXITOSA · proyecto app-e2e');

  // Auditoría: tarjetas y Procesar siguen disponibles
  await page.getByRole('button', { name: 'Ir a Auditoría' }).click();
  await expect(page.getByLabel('Proyecto')).toHaveValue('app-e2e');
  await expect(page.getByTestId('tarjeta-carpeta').first()).toBeVisible();
  await expect(page.getByTestId('tarjeta-carpeta').first().getByRole('button', { name: 'Procesar' })).toBeEnabled();

  // Dashboard abre el proyecto recién auditado; Configuración ya no está bloqueada
  await page.getByRole('button', { name: 'Dashboard' }).click();
  await expect(page.getByLabel('Proyecto')).toHaveValue('app-e2e');
  await expect(page.getByTestId('dashboard')).toBeVisible();
  await page.getByRole('button', { name: 'Configuración' }).click();
  await expect(page.getByTestId('aviso-bloqueo')).toHaveCount(0);
  await expect(page.getByLabel('Tamaño máximo de archivo (MB)')).toBeEnabled();

  // Volver a Ejecución tras una auditoría exitosa oculta el terminal y conserva la ruta
  await page.getByRole('button', { name: 'Ejecución' }).click();
  await expect(page.getByTestId('mini-terminal')).toHaveCount(0);
  await expect(page.getByLabel('Ruta del proyecto')).toHaveValue(ruta);
});

test('durante una auditoría lenta, Configuración muestra el aviso y bloquea Guardar', async ({ page }) => {
  test.setTimeout(120_000);
  await esperarSinTarea();
  await page.goto('/');
  // Bloqueo observado vía GET /api/tareas/actual: se simula una tarea activa interceptando solo esa ruta.
  await page.route('**/api/tareas/actual', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ tarea: { id: 'simulada', tipo: 'auditoria', estado: 'ejecutando', fase: 'escaneando', parametros: { proyecto: 'app-e2e' } } }),
    }),
  );
  await page.getByRole('button', { name: 'Configuración' }).click();
  await expect(page.getByTestId('aviso-bloqueo')).toContainText('Hay una auditoría en curso');
  await expect(page.getByRole('button', { name: 'Guardar configuración' })).toBeDisabled();
  await expect(page.getByLabel('Tamaño máximo de archivo (MB)')).toBeDisabled();
  await page.unroute('**/api/tareas/actual');
  await expect(page.getByTestId('aviso-bloqueo')).toHaveCount(0, { timeout: 15_000 });
});
