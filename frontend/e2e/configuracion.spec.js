// 6. Configuración (Etapa B) contra el servidor REAL del Módulo 3 con la configuración TEMPORAL de las E2E.
// Al terminar se restaura esa configuración temporal (modoClaude reescribe el archivo completo).
import { expect, test } from '@playwright/test';
import { api, auditarPorApi, esperarSinTarea, esperarTarea, estadoE2E, modoClaude } from './apoyo.js';

test.describe.configure({ mode: 'serial' });

const EDITABLES = ['tamanoMaximoArchivoMB', 'lineasContextoPrevio', 'maxLineasBloque', 'extensionesValidas', 'patrones'];

async function abrir(page) {
  const puts = [];
  page.on('request', (r) => {
    if (r.method() === 'PUT' && r.url().endsWith('/api/config')) puts.push(r.postDataJSON());
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Configuración' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Configuración' })).toBeVisible();
  await expect(page.getByLabel('Tamaño máximo de archivo (MB)')).toBeVisible();
  return puts;
}

const filaPatron = (page, id) => page.getByTestId('fila-patron').filter({ has: page.locator(`input[value="${id}"]`) });

test.beforeAll(async () => {
  await esperarSinTarea();
  await modoClaude('ok');
});

test.afterAll(async () => {
  await esperarSinTarea();
  await modoClaude('ok'); // restaura la configuración temporal original
});

test('carga los valores reales; solo lectura deshabilitada y sin rastro de la sección interna', async ({ page }) => {
  await abrir(page);
  const { json } = await api('/api/config');
  await expect(page.getByLabel('Tamaño máximo de archivo (MB)')).toHaveValue(String(json.editable.tamanoMaximoArchivoMB));
  await expect(page.getByLabel('Líneas de contexto previo')).toHaveValue(String(json.editable.lineasContextoPrevio));
  await expect(page.getByLabel('Máximo de líneas por bloque')).toHaveValue(String(json.editable.maxLineasBloque));
  await expect(page.getByTestId('fila-patron')).toHaveCount(json.editable.patrones.length);
  for (const ext of json.editable.extensionesValidas) await expect(page.getByRole('button', { name: `Quitar ${ext}` })).toBeVisible();

  const lectura = page.getByTestId('solo-lectura');
  await expect(lectura).toHaveAttribute('disabled', '');
  for (const c of json.soloLectura.carpetasExcluidas) await expect(lectura).toContainText(c);
  await expect(lectura.getByRole('checkbox')).toBeDisabled();

  const texto = await page.locator('main').innerText();
  expect(texto).not.toMatch(/claude|comando|servidor|fake-claude/i);
  const html = await page.content();
  expect(html).not.toContain('fake-claude');
  expect(html).not.toContain(json.soloLectura.claude.comando);
  await expect(page.getByRole('button', { name: 'Guardar configuración' })).toBeDisabled();
});

test('editar números, extensiones y patrones → Guardar → el GET posterior lo refleja; el PUT nunca lleva soloLectura', async ({ page }) => {
  const puts = await abrir(page);
  const inicial = (await api('/api/config')).json;

  await page.getByLabel('Tamaño máximo de archivo (MB)').fill('64');
  await page.getByLabel('Líneas de contexto previo').fill('7');
  await page.getByLabel('Máximo de líneas por bloque').fill('90');
  await page.getByLabel('Nueva extensión').fill('trazas');
  await page.getByRole('button', { name: 'Añadir extensión' }).click();
  await page.getByLabel('Nueva extensión').fill('.temporal');
  await page.getByRole('button', { name: 'Añadir extensión' }).click();
  await page.getByRole('button', { name: 'Quitar .temporal' }).click();
  await filaPatron(page, 'PANIC').getByRole('checkbox').uncheck();
  await page.getByRole('button', { name: 'Añadir patrón' }).click();
  const nueva = page.getByTestId('fila-patron').last();
  await nueva.getByLabel('Identificador').fill('E2E');
  await nueva.getByLabel('Expresión regular', { exact: true }).fill('fallo e2e');
  await nueva.getByLabel('Flags').fill('i');
  await expect(page.getByTestId('estado-cambios')).toContainText('Cambios sin guardar (5)');
  await page.getByRole('button', { name: 'Guardar configuración' }).click();
  await expect(page.getByText(/Configuración guardada/)).toBeVisible();

  const despues = (await api('/api/config')).json.editable;
  expect(despues).toMatchObject({ tamanoMaximoArchivoMB: 64, lineasContextoPrevio: 7, maxLineasBloque: 90 });
  expect(despues.extensionesValidas).toEqual([...inicial.editable.extensionesValidas, '.trazas']);
  expect(despues.patrones.find((p) => p.id === 'PANIC').activo).toBe(false);
  expect(despues.patrones.at(-1)).toEqual({ id: 'E2E', regex: 'fallo e2e', flags: 'i', activo: true });

  // segunda edición: quitar la extensión añadida y eliminar el patrón E2E (con confirmación)
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Quitar .trazas' }).click();
  await page.getByRole('button', { name: 'Eliminar patrón E2E' }).click();
  await expect(page.getByTestId('estado-cambios')).toContainText('Cambios sin guardar (2)');
  await page.getByRole('button', { name: 'Guardar configuración' }).click();
  await expect(page.getByTestId('estado-cambios')).toHaveText('Sin cambios pendientes');
  const final = (await api('/api/config')).json.editable;
  expect(final.extensionesValidas).toEqual(inicial.editable.extensionesValidas);
  expect(final.patrones.some((p) => p.id === 'E2E')).toBe(false);

  expect(puts).toHaveLength(2);
  for (const cuerpo of puts) {
    expect(Object.keys(cuerpo).every((k) => EDITABLES.includes(k))).toBe(true);
    expect(JSON.stringify(cuerpo)).not.toMatch(/soloLectura|carpetasExcluidas|aceptarLogsRotados|claude/);
  }
  expect(Object.keys(puts[1]).sort()).toEqual(['extensionesValidas', 'patrones']);
  // la sección interna sigue intacta en el servidor
  expect((await api('/api/config')).json.soloLectura.claude.comando).toBe(inicial.soloLectura.claude.comando);
});

test('regex inválida o identificador repetido: no deja guardar y el error queda junto al campo', async ({ page }) => {
  const puts = await abrir(page);
  const fila = filaPatron(page, 'ERROR');
  await fila.getByLabel('Expresión regular', { exact: true }).fill('(sin cerrar');
  await expect(fila.getByText(/Expresión no válida/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Guardar configuración' })).toBeDisabled();
  await page.getByRole('button', { name: 'Descartar cambios' }).click();

  await filaPatron(page, 'FATAL').getByLabel('Identificador').fill('error');
  await expect(page.getByText('Identificador repetido: error')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Guardar configuración' })).toBeDisabled();
  await page.getByRole('button', { name: 'Descartar cambios' }).click();
  expect(puts).toHaveLength(0);
});

test('con un análisis en curso: aviso y guardado bloqueado; un PUT directo devuelve 409 TAREA_EN_CURSO', async ({ page }) => {
  test.setTimeout(120_000);
  const auditoria = (await auditarPorApi(estadoE2E().app)).resultado.auditoria;
  await modoClaude('colgado', 6);
  const r = await api('/api/tareas/analisis', { method: 'POST', body: { proyecto: 'app-e2e', auditoria, carpeta: 'server\\routes' } });
  expect(r.status).toBe(202);

  await abrir(page);
  await expect(page.getByTestId('aviso-bloqueo')).toContainText('Hay un análisis con Claude en curso');
  await expect(page.getByLabel('Máximo de líneas por bloque')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Guardar configuración' })).toBeDisabled();
  const directo = await api('/api/config', { method: 'PUT', body: { maxLineasBloque: 51 } });
  expect(directo.status).toBe(409);
  expect(directo.json.error.code).toBe('TAREA_EN_CURSO');

  await esperarTarea(r.json.tarea.id);
  await expect(page.getByTestId('aviso-bloqueo')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByLabel('Máximo de líneas por bloque')).toBeEnabled();
});

test('presentación: títulos en alto contraste, regex larga con desplazamiento, Ampliar en línea y Activo/Eliminar centrados', async ({ page }) => {
  await esperarSinTarea();
  const puts = await abrir(page);

  // jerarquía: título de sección en --text-primary, ayuda en gris
  const titulo = page.locator('legend', { hasText: 'Patrones de error' });
  const colorTitulo = await titulo.evaluate((n) => getComputedStyle(n).color);
  const colorPista = await page.locator('.pista').first().evaluate((n) => getComputedStyle(n).color);
  expect(colorTitulo).toBe('rgb(243, 245, 244)');
  expect(colorPista).not.toBe(colorTitulo);

  const filaCorta = filaPatron(page, 'FATAL');
  const filaLarga = filaPatron(page, 'ERROR');
  // los campos de una línea mantienen altura de control (no se estiran en vertical)
  for (const etiqueta of ['Identificador', 'Expresión regular', 'Flags']) {
    expect((await filaCorta.getByLabel(etiqueta, { exact: true }).boundingBox()).height).toBeLessThanOrEqual(48);
  }
  expect((await filaCorta.boundingBox()).height).toBeLessThanOrEqual(120);
  const alturaAntes = (await filaLarga.boundingBox()).height;
  const larga = `(${'segmento_muy_largo|'.repeat(16)}fin)`;
  const regex = filaLarga.getByLabel('Expresión regular', { exact: true });
  await regex.fill(larga);
  // la regex larga se desplaza en horizontal sin inflar la fila
  expect(await regex.evaluate((n) => n.scrollWidth > n.clientWidth)).toBe(true);
  expect((await filaLarga.boundingBox()).height).toBe(alturaAntes);
  expect(Math.abs((await filaLarga.boundingBox()).height - (await filaCorta.boundingBox()).height)).toBeLessThanOrEqual(1);

  // Activo y Eliminar centrados verticalmente en su fila (±2px)
  for (const fila of [filaLarga, filaCorta]) {
    const caja = await fila.boundingBox();
    const centro = caja.y + caja.height / 2;
    for (const control of [fila.locator('.interruptor'), fila.getByRole('button', { name: /^Eliminar patrón/ })]) {
      const c = await control.boundingBox();
      expect(Math.abs(c.y + c.height / 2 - centro)).toBeLessThanOrEqual(2);
    }
  }

  // ampliar en línea: textarea a ancho completo con el valor intacto; el resto de controles no se mueve
  // posición relativa a la fila: al ampliar, el foco pasa al textarea y la página puede desplazarse
  const posicion = async (loc) => {
    const [b, f] = [await loc.boundingBox(), await filaLarga.boundingBox()];
    return { x: Math.round(b.x - f.x), y: Math.round(b.y - f.y) };
  };
  const controles = [
    filaLarga.getByLabel('Identificador'),
    filaLarga.getByLabel('Flags'),
    filaLarga.getByRole('button', { name: /^Eliminar patrón/ }),
  ];
  const antes = await Promise.all(controles.map(posicion));
  await filaLarga.getByRole('button', { name: 'Ampliar expresión regular de ERROR' }).click();
  const despues = await Promise.all(controles.map(posicion));
  for (const [i, p] of despues.entries()) {
    expect(Math.abs(p.x - antes[i].x)).toBeLessThanOrEqual(2);
    expect(Math.abs(p.y - antes[i].y)).toBeLessThanOrEqual(2);
  }
  expect((await posicion(filaLarga.getByLabel('Expresión regular', { exact: true }))).y).toBeGreaterThan(despues[0].y);
  const ampliado = filaLarga.getByLabel('Expresión regular', { exact: true });
  await expect(ampliado).toHaveJSProperty('tagName', 'TEXTAREA');
  await expect(ampliado).toHaveValue(larga);
  const anchoFila = (await filaLarga.boundingBox()).width;
  expect((await ampliado.boundingBox()).width).toBeGreaterThan(anchoFila * 0.85);
  await filaLarga.getByRole('button', { name: 'Contraer expresión regular de ERROR' }).click();
  await expect(filaLarga.getByLabel('Expresión regular', { exact: true })).toHaveJSProperty('tagName', 'INPUT');

  // pantalla pequeña: sin desbordamiento horizontal de la página
  await page.setViewportSize({ width: 375, height: 812 });
  await filaLarga.getByRole('button', { name: 'Ampliar expresión regular de ERROR' }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.getByRole('button', { name: 'Descartar cambios' }).click();
  await expect(page.getByTestId('estado-cambios')).toHaveText('Sin cambios pendientes');
  await expect(page.locator('textarea')).toHaveCount(0);
  expect(puts).toHaveLength(0);
});
