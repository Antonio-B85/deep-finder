// Vite: servidor solo en 127.0.0.1:5173 (origen permitido por el CORS del Módulo 3). Sin proxy ni recursos remotos.
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  preview: { host: '127.0.0.1', port: 5173, strictPort: true },
  test: {
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.js'],
    include: ['src/**/*.spec.{js,jsx}'],
    restoreMocks: true,
  },
});
