// E2E del Módulo 5: el servidor real (engine/src/api/iniciar.js) sirve frontend/dist y la API en 127.0.0.1:4792.
// Sin Vite: no hay `webServer`. Requiere el build (npm run test:e2e:unificado lo compila antes).
import { defineConfig } from '@playwright/test';

const PUERTO = 4792;
process.env.DEEP_FINDER_E2E_PUERTO = String(PUERTO); // lo leen e2e/apoyo.js, el setup y los procesos de prueba

export default defineConfig({
  testDir: './e2e/unificado',
  testMatch: /.*\.spec\.js$/,
  fullyParallel: false,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  globalSetup: './e2e/global-setup.js',
  globalTeardown: './e2e/unificado/global-teardown.js',
  use: {
    baseURL: `http://127.0.0.1:${PUERTO}`,
    channel: 'msedge',
    headless: true,
    locale: 'es-ES',
    trace: 'retain-on-failure',
  },
});
