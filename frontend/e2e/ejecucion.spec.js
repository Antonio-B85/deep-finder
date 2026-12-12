// 2. Flujo completo de Ejecución (Módulo 1) en Edge contra el servidor real. Nunca se invoca a Claude.
import fs from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { esperarSinTarea, estadoE2E, registrarPeticiones } from './apoyo.js';

test.describe.configure({ mode: 'serial' });

const colorDe = (loc) => loc.evaluate((el) => getComputedStyle(el).color);
const VERDE = 'rgb(22, 163, 74)'; // --estado-completado (= --success)
const ROJO = 'rgb(248, 113, 113)'; // --estado-fallido

let peticiones = [];

test.beforeEach(async ({ page }) => {
  await esperarSinTarea();
  peticiones = registrarPeticiones(page);
  await page.goto('/');
});

test.afterEach(() => {
  // Ejecución jamás llama al Módulo 2 ni a Claude.
  expect(peticiones.filter((u) => /\/tareas\/analisis|\/sistema\/claude/.test(u))).toEqual([]);
});

test('ruta pegada (con espacios) → bloqueo inmediato → terminal → Auditoría Exitosa → Ir a Auditoría oculta el terminal', async ({ page }) => {
  const ruta = estadoE2E().app; // …\deep finder e2e-XXXX\app-e2e
  const barra = page.getByLabel('Ruta del proyecto');
  const lupa = page.getByRole('button', { name: 'Buscar carpeta' });
  const auditar = page.getByRole('button', { name: 'Auditar' });

  await barra.fill(ruta);
  await auditar.click();
  await expect(barra).toBeDisabled();
  await expect(lupa).toBeDisabled();
  await expect(page.getByRole('button', { name: /^Audit(ar|ando…)$/ })).toBeDisabled();
  await expect(page.getByTestId('mini-terminal')).toContainText(`> auditar "${ruta}"`);

  const titulo = page.getByTestId('resultado-titulo');
  await expect(titulo).toHaveText('Auditoría Exitosa');
  expect(await colorDe(titulo)).toBe(VERDE);
  await expect(page.getByTestId('mini-terminal')).toContainText('Resultado: EXITOSA · proyecto app-e2e');

  await page.getByRole('button', { name: 'Ir a Auditoría' }).click();
  await expect(page.getByRole('button', { name: 'Auditoría' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { name: 'Auditoría de Hallazgos' })).toBeVisible();
  await page.getByRole('button', { name: 'Ejecución' }).click();
  await expect(page.getByTestId('mini-terminal')).toHaveCount(0);
  await expect(barra).toHaveValue(ruta);
});

test('ruta inexistente → Auditoría Fallida → Aceptar oculta; se crea la carpeta y el reintento con la misma ruta es exitoso', async ({ page }) => {
  const ruta = path.join(estadoE2E().tmp, `carpeta nueva ${Date.now()}`);
  const barra = page.getByLabel('Ruta del proyecto');
  await barra.fill(ruta);
  await expect(page.getByTestId('pista-ruta')).toContainText('se enviará tal cual al servidor');
  await page.getByRole('button', { name: 'Auditar' }).click();

  const titulo = page.getByTestId('resultado-titulo');
  await expect(titulo).toHaveText('Auditoría Fallida');
  expect(await colorDe(titulo)).toBe(ROJO);
  await expect(page.getByText('Por favor vuelva a intentarlo')).toBeVisible();
  await expect(page.getByTestId('mini-terminal')).toContainText('RUTA_INVALIDA');

  await page.getByRole('button', { name: 'Aceptar y cerrar el resultado' }).click();
  await expect(page.getByTestId('mini-terminal')).toHaveCount(0);
  await expect(barra).toHaveValue(ruta);

  await fs.mkdir(ruta, { recursive: true });
  await fs.writeFile(path.join(ruta, 'nuevo.log'), 'INFO a\nERROR algo falló\n');
  await page.getByRole('button', { name: 'Auditar' }).click();
  await expect(page.getByTestId('resultado-titulo')).toHaveText('Auditoría Exitosa');
  const posts = peticiones.filter((u) => u.endsWith('/api/tareas/auditoria'));
  expect(posts.length).toBeGreaterThanOrEqual(2);
});

test('la lupa lista las rutas ya auditadas y al pulsarla rellena la barra', async ({ page }) => {
  const ruta = estadoE2E().app;
  await page.getByRole('button', { name: 'Buscar carpeta' }).click();
  const lista = page.getByRole('list', { name: 'Rutas ya auditadas' });
  await lista.getByRole('button', { name: ruta, exact: true }).click();
  await expect(page.getByLabel('Ruta del proyecto')).toHaveValue(ruta);
  await expect(page.getByTestId('pista-ruta')).toHaveCount(0);
});
