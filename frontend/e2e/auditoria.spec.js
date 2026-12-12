// 3. Flujo extremo a extremo de Auditoría: orden, FECHA HORA, detalle real, Procesar → MEJORA_*.html → Abrir HTML.
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { api, auditarPorApi, buscarArchivos, crearArbol, esperarSinTarea, estadoE2E, modoClaude } from './apoyo.js';

test.describe.configure({ mode: 'serial' });

const PROYECTO = 'app-e2e';
const ESPERA_PROCESAR = { timeout: 180_000 };

/** Orden esperado calculado desde la API con el criterio documentado en docs/plan-modulo-4.md §4. */
async function ordenEsperado() {
  const { json } = await api(`/api/proyectos/${PROYECTO}/auditorias`);
  const legibles = json.auditorias.filter((a) => a.estado !== 'EN_CURSO' && a.resumenDisponible);
  const tarjetas = [];
  for (const a of legibles) {
    const d = (await api(`/api/proyectos/${PROYECTO}/auditorias/${encodeURIComponent(a.nombre)}`)).json;
    for (const c of d.carpetas) {
      const logs = c.archivos.map((f) => f.origen.split(/[\\/]/).pop().toLowerCase()).sort();
      tarjetas.push({ ts: d.auditoria.timestamp, log: logs[0], ruta: c.rutaNormalizada.toLowerCase(), aud: a.nombre, clave: `${a.nombre}|${c.rutaNormalizada.toLowerCase()}` });
    }
  }
  const cmp = (x, y) => (x < y ? -1 : x > y ? 1 : 0);
  const partes = (n) => {
    const m = /^(.*_(?:EXITOSA|FALLIDA|EN_CURSO))(?:_(\d+))?$/.exec(n);
    return m ? [m[1].toLowerCase(), Number(m[2] ?? 1)] : [n.toLowerCase(), 1];
  };
  tarjetas.sort((a, b) => {
    if (a.ts !== b.ts) return a.ts < b.ts ? 1 : -1;
    const [ba, sa] = partes(a.aud);
    const [bb, sb] = partes(b.aud);
    return cmp(a.log, b.log) || cmp(a.ruta, b.ruta) || cmp(bb, ba) || sb - sa;
  });
  return tarjetas;
}

const tarjeta = (page, auditoria, rutaNormalizada) => page.locator(`[data-testid="tarjeta-carpeta"][data-clave="${auditoria}|${rutaNormalizada}"]`);

let reciente; // nombre de la auditoría más reciente

test.beforeAll(async () => {
  await esperarSinTarea();
  await modoClaude('ok');
  await auditarPorApi(estadoE2E().app);
  await crearArbol(estadoE2E().app, { 'worker/jobs/cola.log': 'INFO cola\nFATAL cola detenida\n' });
  const t = await auditarPorApi(estadoE2E().app);
  reciente = t.resultado.auditoria;
});

test.afterEach(async () => {
  await esperarSinTarea();
  await modoClaude('ok');
});

test('orden de más reciente a más antigua con desempate documentado, estable tras recargar; FECHA HORA', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Auditoría' }).click();
  await page.getByLabel('Proyecto').selectOption(PROYECTO);
  const esperado = await ordenEsperado();
  const lista = page.getByTestId('tarjeta-carpeta');
  await expect(lista).toHaveCount(esperado.length);
  const claves = async () => lista.evaluateAll((els) => els.map((e) => e.dataset.clave));
  expect(await claves()).toEqual(esperado.map((t) => t.clave));
  expect(esperado[0].aud).toBe(reciente);

  const d = (await api(`/api/proyectos/${PROYECTO}/auditorias/${encodeURIComponent(reciente)}`)).json;
  const [, a, m, dd, h] = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2}:\d{2})$/.exec(d.auditoria.timestamp);
  await expect(tarjeta(page, reciente, 'worker/jobs').getByTestId('tarjeta-fecha')).toHaveText(`FECHA HORA ${dd}/${m}/${a} ${h}`);

  await page.reload();
  await page.getByRole('button', { name: 'Auditoría' }).click();
  await page.getByLabel('Proyecto').selectOption(PROYECTO);
  await expect(lista).toHaveCount(esperado.length);
  expect(await claves()).toEqual(esperado.map((t) => t.clave));
});

test('desplegar: .log replicado, recuentos y bloque real del log', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Auditoría' }).click();
  await page.getByLabel('Proyecto').selectOption(PROYECTO);
  const t = tarjeta(page, reciente, 'client/src/components');
  await t.getByRole('button', { name: /client\\src\\components/ }).click();
  const archivo = t.getByRole('button', { name: /app_\d{6}_\d{8}_revision_exitosa\.log/ });
  await expect(archivo).toContainText('Origen: client\\src\\components\\app.log');
  await archivo.click();
  const bloques = t.getByTestId('bloques');
  await expect(bloques).toContainText(/\[#1\] patrón: ERROR \| count: 2 \| líneas: 3, 5/);
  await expect(bloques).toContainText('ERROR conexión rechazada a la base de datos');
});

test('Procesar: No procesado → En proceso → Completado; se genera MEJORA_*.html y Abrir HTML lo abre', async ({ page, context }) => {
  test.setTimeout(240_000);
  await page.goto('/');
  await page.getByRole('button', { name: 'Auditoría' }).click();
  await page.getByLabel('Proyecto').selectOption(PROYECTO);
  const t = tarjeta(page, reciente, 'client/src/components');
  const estado = t.getByTestId('estado-carpeta');
  await expect(estado).toHaveText('No procesado');
  await expect(t.getByRole('button', { name: 'Abrir HTML' })).toBeDisabled();

  await t.getByRole('button', { name: 'Procesar' }).click();
  await expect(estado).toContainText('En proceso');
  await expect(estado).toHaveText('Completado', ESPERA_PROCESAR);
  const abrir = t.getByRole('button', { name: 'Abrir HTML' });
  await expect(abrir).toBeEnabled(ESPERA_PROCESAR);

  const carpeta = path.join(estadoE2E().salida, PROYECTO, reciente, 'client', 'src', 'components', 'claude_response');
  await expect
    .poll(() => buscarArchivos(carpeta, /^MEJORA_CLIENT_SRC_COMPONENTS_\d{6}_\d{8}_COMPLETA(_\d+)?\.html$/).length, ESPERA_PROCESAR)
    .toBeGreaterThan(0);

  const [pestana] = await Promise.all([context.waitForEvent('page'), abrir.click()]);
  await pestana.waitForLoadState();
  expect(pestana.url()).toMatch(/^http:\/\/127\.0\.0\.1:4791\/api\/reportes\/app-e2e\/.+\/MEJORA_CLIENT_SRC_COMPONENTS_\d{6}_\d{8}_COMPLETA(_\d+)?\.html$/);
  await expect(pestana.getByText('Imprimir / Guardar como PDF')).toBeVisible();
  await expect(pestana.locator('body')).toContainText('Resumen ejecutivo');
  await pestana.close();
});

test('fallo del CLI → Fallido con motivo y Procesar habilitado; el reintento completa', async ({ page }) => {
  test.setTimeout(240_000);
  await modoClaude('codigo-2');
  await page.goto('/');
  await page.getByRole('button', { name: 'Auditoría' }).click();
  await page.getByLabel('Proyecto').selectOption(PROYECTO);
  const t = tarjeta(page, reciente, 'server/routes');
  await t.getByRole('button', { name: 'Procesar' }).click();
  await expect(t.getByTestId('estado-carpeta')).toHaveText('Fallido', ESPERA_PROCESAR);
  await expect(t.getByTestId('motivo')).toContainText('CODIGO_SALIDA_2');
  expect(await t.getByTestId('estado-carpeta').locator('.insignia').evaluate((el) => getComputedStyle(el).color)).toBe('rgb(248, 113, 113)');
  await expect(t.getByRole('button', { name: 'Abrir HTML' })).toBeDisabled();
  await expect(t.getByRole('button', { name: 'Procesar' })).toBeEnabled();

  await modoClaude('ok');
  await t.getByRole('button', { name: 'Procesar' }).click();
  await expect(t.getByTestId('estado-carpeta')).toHaveText('Completado', ESPERA_PROCESAR);
  await expect(t.getByRole('button', { name: 'Abrir HTML' })).toBeEnabled();
});

test('espera larga: sigue En proceso con contador que avanza, resto bloqueado, y termina en Fallido por TIMEOUT', async ({ page }) => {
  test.setTimeout(240_000);
  await modoClaude('colgado', 8);
  await page.goto('/');
  await page.getByRole('button', { name: 'Auditoría' }).click();
  await page.getByLabel('Proyecto').selectOption(PROYECTO);
  const t = tarjeta(page, reciente, '');
  const otra = tarjeta(page, reciente, 'worker/jobs');
  await t.getByRole('button', { name: 'Procesar' }).click();
  const contador = t.getByTestId('transcurrido');
  await expect(contador).toBeVisible();
  await expect(otra.getByRole('button', { name: 'Procesar' })).toBeDisabled();
  const primero = await contador.textContent();
  await page.waitForTimeout(3500);
  await expect(t.getByTestId('estado-carpeta')).toContainText('En proceso');
  expect(await contador.textContent()).not.toBe(primero);
  await expect(t.getByTestId('estado-carpeta')).toHaveText('Fallido', ESPERA_PROCESAR);
  await expect(t.getByTestId('motivo')).toContainText('TIMEOUT');
  await expect(otra.getByRole('button', { name: 'Procesar' })).toBeEnabled();
});
