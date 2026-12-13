// 5. Dashboard (Etapa B) contra el servidor REAL del Módulo 3: filtros cruzados, 0 frente a "Sin datos",
// cobertura de Claude calculada en el frontend, cancelación y cobertura en vivo.
// El histórico `dash-e2e` se crea en la salida TEMPORAL con los helpers de pruebas del Módulo 3 (solo lectura).
import { expect, test } from '@playwright/test';
import { crearAuditoriaFicticia, resumenFicticio } from '../../engine/test/api/apiHelpers.js';
import { API, api, auditarPorApi, esperarSinTarea, estadoE2E, modoClaude, PUERTO_API, registrarPeticiones } from './apoyo.js';

test.describe.configure({ mode: 'serial' });

const PROYECTO = 'dash-e2e';
const COMP = 'client\\src\\components\\app-test.log';
const JOBS = 'server\\jobs\\app-estres.log';
const CLAVE_COMP = 'client/src/components/app-test.log';
const CLAVE_JOBS = 'server/jobs/app-estres.log';
const HTML_MINIMO = '<!DOCTYPE html><html lang="es"><body>informe</body></html>';

/**
 * Histórico de `dash-e2e`:
 *  - 31/12/2025 23:59:59 EXITOSA: COMP (2 ERROR)                              · Claude: pendiente
 *  - 15/01/2026 12:00:00 EXITOSA sin hallazgos (0 carpetas)                    · cobertura 0/0
 *  - 02/02/2026 09:15:00 EXITOSA: COMP (1 ERROR) + JOBS (3 FATAL)              · Claude: COMP COMPLETA, JOBS INCOMPLETA
 *  - 04/03/2026 08:00:00 EXITOSA: JOBS (1 ERROR)        → COMP ausente = 0     · Claude: pendiente
 *  - 04/03/2026 18:30:00 FALLIDA: COMP (5 ERROR, incompleta) → JOBS ausente = null · Claude: pendiente
 */
async function crearHistorico() {
  const base = estadoE2E().salida;
  const aud = (nombre, opciones) => crearAuditoriaFicticia(base, PROYECTO, nombre, opciones);
  await aud('Auditoria_235959_31122025_EXITOSA', {
    resumen: resumenFicticio({ hora: '235959', fecha: '31122025', archivos: [{ origen: COMP, errores: [{ patronId: 'ERROR', count: 2 }] }] }),
  });
  await aud('Auditoria_120000_15012026_EXITOSA', { resumen: resumenFicticio({ hora: '120000', fecha: '15012026', archivos: [] }) });
  await aud('Auditoria_091500_02022026_EXITOSA', {
    resumen: resumenFicticio({
      hora: '091500',
      fecha: '02022026',
      archivos: [
        { origen: COMP, errores: [{ patronId: 'ERROR', count: 1 }] },
        { origen: JOBS, errores: [{ patronId: 'FATAL', count: 3 }] },
      ],
    }),
    archivos: {
      'client/src/components/claude_response/MEJORA_CLIENT_SRC_COMPONENTS_100000_02022026_COMPLETA.html': HTML_MINIMO,
      'server/jobs/claude_response/MEJORA_SERVER_JOBS_100500_02022026_INCOMPLETA.html': HTML_MINIMO,
    },
  });
  await aud('Auditoria_080000_04032026_EXITOSA', {
    resumen: resumenFicticio({ hora: '080000', fecha: '04032026', archivos: [{ origen: JOBS, errores: [{ patronId: 'ERROR', count: 1 }] }] }),
  });
  await aud('Auditoria_183000_04032026_FALLIDA', {
    resumen: resumenFicticio({
      hora: '183000',
      fecha: '04032026',
      estado: 'FALLIDA',
      archivos: [{ origen: COMP, estadoRevision: 'incompleta', errores: [{ patronId: 'ERROR', count: 5 }] }],
    }),
  });
}

const q = (log, periodo) => {
  const s = new URLSearchParams({ ...(log ? { log } : {}), ...(periodo ? { periodo } : {}) }).toString();
  return `/api/proyectos/${PROYECTO}/dashboard${s ? `?${s}` : ''}`;
};
const numeroEs = (n) => Number(n).toLocaleString('es-ES');

async function abrirDashboard(page, proyecto = PROYECTO) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Dashboard' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
  await page.getByLabel('Proyecto').selectOption(proyecto);
  await expect(page.getByTestId('dashboard')).toBeVisible();
}

async function elegirPeriodo(page, tipo, valor) {
  await page.getByLabel('Período').selectOption(tipo);
  if (valor) await page.getByLabel('Fecha').selectOption(valor);
}

test.beforeAll(async () => {
  test.setTimeout(120_000);
  await esperarSinTarea();
  await modoClaude('ok');
  await crearHistorico();
  await auditarPorApi(estadoE2E().app); // asegura un segundo proyecto real (app-e2e) aunque esta suite corra sola
});

test.afterAll(async () => {
  await esperarSinTarea();
  await modoClaude('ok');
});

test('proyectos y catálogo: dash-e2e aparece, sus logs normalizados y sus fechas; cambiar de proyecto recarga el catálogo', async ({ page }) => {
  await abrirDashboard(page);
  const logs = page.getByLabel('Archivo de log');
  await expect(logs.locator('option')).toHaveText(['Todos los logs', CLAVE_COMP, CLAVE_JOBS]);
  await page.getByLabel('Período').selectOption('dia');
  await expect(page.getByLabel('Fecha').locator('option')).toHaveText(['04/03/2026', '02/02/2026', '15/01/2026', '31/12/2025']);

  await page.getByLabel('Proyecto').selectOption('app-e2e');
  await expect(page.getByLabel('Período')).toHaveValue('historico');
  await expect(logs).toHaveValue('todos');
  await expect(logs.locator('option', { hasText: 'app-estres.log' })).toHaveCount(0);
});

test('log todos / app-test.log / app-estres.log: KPIs, serie y top coinciden con la API real', async ({ page }) => {
  await abrirDashboard(page);
  for (const [log, valor] of [
    [null, 'todos'],
    [CLAVE_COMP, CLAVE_COMP],
    [CLAVE_JOBS, CLAVE_JOBS],
  ]) {
    await page.getByLabel('Archivo de log').selectOption(valor);
    const { json } = await api(q(log));
    const m = json.metricas;
    await expect(page.getByTestId('kpi-ocurrencias')).toContainText(numeroEs(m.ocurrencias));
    await expect(page.getByTestId('kpi-errores-unicos')).toContainText(numeroEs(m.erroresUnicos));
    await expect(page.getByTestId('kpi-auditorias')).toContainText(`${m.exitosas} exitosas · ${m.fallidas} fallidas`);
    await expect(page.getByTestId('tabla-serie').locator('tbody tr')).toHaveCount(json.serie.length);
    if (m.topLogs[0]) await expect(page.getByTestId('ranking-logs')).toContainText(m.topLogs[0].ruta);
  }
  // valores concretos del histórico (todos los logs): 2 + 4 + 1 + 5 = 12 ocurrencias
  await page.getByLabel('Archivo de log').selectOption('todos');
  await expect(page.getByTestId('kpi-ocurrencias')).toContainText('12');
  await expect(page.getByTestId('kpi-auditorias')).toContainText('5');
});

test('período: histórico 5, año 2025 → 1, mes 2026-02 → 1, día 2026-03-04 → 2 con cubos por hora', async ({ page }) => {
  await abrirDashboard(page);
  const kpi = page.getByTestId('kpi-auditorias');
  await expect(kpi).toContainText('5');
  await elegirPeriodo(page, 'anio', '2025');
  await expect(kpi.locator('.kpi__valor')).toHaveText('1');
  await elegirPeriodo(page, 'mes', '2026-02');
  await expect(kpi.locator('.kpi__valor')).toHaveText('1');
  await expect(page.getByTestId('kpi-ocurrencias')).toContainText('4');
  await elegirPeriodo(page, 'dia', '2026-03-04');
  await expect(kpi.locator('.kpi__valor')).toHaveText('2');
  await expect(kpi).toContainText('1 exitosas · 1 fallidas');
  await expect(page.getByTestId('ranking-agregado')).toContainText('Ocurrencias por hora');
  await expect(page.getByTestId('ranking-agregado')).toContainText('04/03 08:00');
  await expect(page.getByTestId('ranking-agregado')).toContainText('04/03 18:00');
  await elegirPeriodo(page, 'historico');
  await expect(kpi.locator('.kpi__valor')).toHaveText('5');
});

test('EXITOSA sin hallazgos del log → 0; FALLIDA sin el log → "Sin datos" (sin interpolar)', async ({ page }) => {
  await abrirDashboard(page);
  await page.getByLabel('Archivo de log').selectOption(CLAVE_JOBS);
  const filas = page.getByTestId('tabla-serie').locator('tbody tr');
  await expect(filas).toHaveCount(5);
  await expect(filas.nth(0)).toContainText('Auditoria_235959_31122025_EXITOSA');
  await expect(filas.nth(0).locator('td').nth(3)).toHaveText('0');
  await expect(filas.nth(4)).toContainText('Auditoria_183000_04032026_FALLIDA');
  await expect(filas.nth(4).locator('td').nth(3)).toHaveText('Sin datos');
  await expect(page.getByTestId('marca-sin-datos')).toHaveCount(1);

  await page.getByLabel('Archivo de log').selectOption(CLAVE_COMP);
  await expect(filas.nth(3)).toContainText('Auditoria_080000_04032026_EXITOSA');
  await expect(filas.nth(3).locator('td').nth(3)).toHaveText('0');
  await expect(page.getByTestId('marca-sin-datos')).toHaveCount(0);
});

test('cobertura de Claude: 1 completado, 1 fallido y 3 pendientes; cambia con el log y el período; borde 0/0', async ({ page }) => {
  await abrirDashboard(page);
  const resumen = page.getByTestId('cobertura-resumen');
  await expect(resumen).toContainText('1/5');
  await expect(page.getByTestId('cobertura-porcentaje')).toHaveText('20 %');
  await expect(page.getByTestId('cobertura-completado')).toContainText('1');
  await expect(page.getByTestId('cobertura-fallido')).toContainText('1');
  await expect(page.getByTestId('cobertura-pendiente')).toContainText('3');

  await page.getByLabel('Archivo de log').selectOption(CLAVE_COMP);
  await expect(resumen).toContainText('1/3');
  await expect(page.getByTestId('cobertura-porcentaje')).toHaveText('33 %');
  await page.getByLabel('Archivo de log').selectOption('todos');

  await elegirPeriodo(page, 'mes', '2026-02');
  await expect(resumen).toContainText('1/2');
  await expect(page.getByTestId('cobertura-porcentaje')).toHaveText('50 %');

  // borde: enero de 2026 solo tiene una auditoría EXITOSA sin carpetas
  await elegirPeriodo(page, 'mes', '2026-01');
  await expect(resumen).toContainText('0/0');
  await expect(page.getByTestId('cobertura-porcentaje')).toHaveText('—');
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
  await expect(page.getByTestId('kpi-ocurrencias').locator('.kpi__valor')).toHaveText('0');
  await expect(page.locator('main')).not.toContainText(/NaN|Infinity|undefined/);
});

test('cambios rápidos de filtro: la respuesta lenta anterior se cancela y solo se muestra la última', async ({ page }) => {
  await abrirDashboard(page);
  let primera = true;
  await page.route(/\/api\/proyectos\/dash-e2e\/dashboard\?log=/, async (route) => {
    if (primera) {
      primera = false;
      await new Promise((r) => setTimeout(r, 2000));
    }
    try {
      await route.continue();
    } catch {
      // la petición ya fue cancelada por el frontend
    }
  });
  const fallidas = [];
  page.on('requestfailed', (r) => fallidas.push(r.url()));
  await page.getByLabel('Archivo de log').selectOption(CLAVE_COMP); // lenta
  await page.getByLabel('Archivo de log').selectOption(CLAVE_JOBS); // rápida
  const { json } = await api(q(CLAVE_JOBS));
  await expect(page.getByTestId('kpi-ocurrencias')).toContainText(numeroEs(json.metricas.ocurrencias));
  await page.waitForTimeout(2500);
  await expect(page.getByLabel('Archivo de log')).toHaveValue(CLAVE_JOBS);
  await expect(page.getByTestId('kpi-ocurrencias').locator('.kpi__valor')).toHaveText(numeroEs(json.metricas.ocurrencias));
  expect(fallidas.some((u) => u.includes(encodeURIComponent(CLAVE_COMP)))).toBe(true);
});

test('host y puerto: todas las peticiones van a VITE_API_BASE (4791) o al propio Vite; ninguna a 4790 ni a internet', async ({ page }) => {
  const urls = registrarPeticiones(page);
  await abrirDashboard(page);
  await elegirPeriodo(page, 'anio', '2026');
  await page.getByLabel('Archivo de log').selectOption(CLAVE_COMP);
  await expect(page.getByTestId('cobertura-resumen')).toContainText('/');
  // peticiones a la API (no los módulos fuente que Vite sirve, como /src/api/dashboard.js)
  const apiUrls = urls.filter((u) => /^https?:/.test(u) && new URL(u).pathname.startsWith('/api/'));
  expect(apiUrls.length).toBeGreaterThan(3);
  for (const u of apiUrls) expect(u.startsWith(`${API}/api/`)).toBe(true);
  for (const u of urls) {
    expect(u).toMatch(/^(http:\/\/127\.0\.0\.1:(5173|4791)\/|data:|blob:)/);
    expect(u).not.toContain(':4790');
  }
  expect(PUERTO_API).toBe(4791);
});

test('cobertura en vivo: Procesar en Auditoría → el Dashboard la muestra "En proceso" y, al terminar, la cuenta como fallida (TIMEOUT)', async ({ page }) => {
  test.setTimeout(180_000);
  const t = await auditarPorApi(estadoE2E().app);
  const auditoria = t.resultado.auditoria;
  await modoClaude('colgado', 6);

  await abrirDashboard(page, 'app-e2e');
  const fallido = page.getByTestId('cobertura-fallido').locator('.cobertura__numero');
  const procesando = page.getByTestId('cobertura-procesando').locator('.cobertura__numero');
  await expect(page.getByTestId('cobertura-resumen')).not.toContainText('calculando');
  await expect(procesando).toHaveText('0');
  const antes = Number(await fallido.textContent());

  await page.getByRole('button', { name: 'Auditoría' }).click();
  await page.getByLabel('Proyecto').selectOption('app-e2e');
  const tarjeta = page.locator(`[data-testid="tarjeta-carpeta"][data-clave="${auditoria}|server/routes"]`);
  await tarjeta.getByRole('button', { name: 'Procesar' }).click();
  await expect(tarjeta.getByTestId('estado-carpeta')).toContainText('En proceso');

  await page.getByRole('button', { name: 'Dashboard' }).click();
  await page.getByLabel('Proyecto').selectOption('app-e2e');
  await expect(procesando).toHaveText('1');
  await expect(page.getByText('Hay un análisis con Claude en curso en este proyecto')).toBeVisible();
  await expect(procesando).toHaveText('0', { timeout: 60_000 });
  await expect(fallido).toHaveText(String(antes + 1), { timeout: 30_000 });
});
