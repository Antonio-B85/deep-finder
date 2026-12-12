// 4. Regresión: solo peticiones locales, fuente local, 4 pestañas y vistas provisionales.
import { expect, test } from '@playwright/test';
import { registrarPeticiones } from './apoyo.js';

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

test('4 pestañas en español y vistas provisionales de la Etapa B', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  const nav = page.getByRole('navigation', { name: 'Secciones de Deep Finder' });
  await expect(nav.getByRole('button')).toHaveText(['Ejecución', 'Auditoría', 'Dashboard', 'Configuración']);
  for (const nombre of ['Dashboard', 'Configuración']) {
    await nav.getByRole('button', { name: nombre }).click();
    await expect(page.getByRole('heading', { name: nombre })).toBeVisible();
    await expect(page.getByText('Disponible en la Etapa B')).toBeVisible();
  }
});
