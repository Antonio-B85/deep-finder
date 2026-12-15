// Vite: servidor solo en 127.0.0.1:5173 (origen permitido por el CORS del Módulo 3). Sin recursos remotos.
// El build usa el mismo origen para la API: solo `vite preview` necesita reenviar /api al servidor local.
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  preview: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: { '/api': { target: 'http://127.0.0.1:4790', changeOrigin: true } },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.js'],
    include: ['src/**/*.spec.{js,jsx}'],
    restoreMocks: true,
  },
});
