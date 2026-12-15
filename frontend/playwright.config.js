// E2E contra el servidor REAL del Módulo 3 (sin modificar), levantado en 127.0.0.1:4791 con una salida
// temporal y un Claude falso (engine/test/fixtures/fake-claude.mjs). Navegador: Edge instalado (sin descargas).
import { defineConfig } from '@playwright/test';

export const PUERTO_API_E2E = 4791;

export default defineConfig({
  testDir: './e2e',
  testMatch: /.*\.spec\.js$/,
  testIgnore: '**/unificado/**', // servidor unificado sin Vite: playwright.unificado.config.js
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  globalSetup: './e2e/global-setup.js',
  globalTeardown: './e2e/global-teardown.js',
  use: {
    baseURL: 'http://127.0.0.1:5173',
    channel: 'msedge',
    headless: true,
    locale: 'es-ES',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npx vite --host 127.0.0.1 --port 5173 --strictPort',
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: false,
    timeout: 60_000,
    env: { VITE_API_BASE: `http://127.0.0.1:${PUERTO_API_E2E}` },
  },
});
