// Detiene el servidor E2E y borra la carpeta temporal (solo la creada por global-setup).
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ARCHIVO_ESTADO, estadoE2E } from './apoyo.js';

export default async function globalTeardown() {
  let estado;
  try {
    estado = estadoE2E();
  } catch {
    return;
  }
  try {
    process.kill(estado.pid);
  } catch {
    // ya terminó
  }
  await new Promise((r) => setTimeout(r, 500));
  const tmpSistema = path.resolve(os.tmpdir()).toLowerCase();
  if (estado.tmp && path.resolve(estado.tmp).toLowerCase().startsWith(tmpSistema) && path.basename(estado.tmp).startsWith('deep finder e2e-')) {
    await fs.rm(estado.tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  await fs.rm(ARCHIVO_ESTADO, { force: true });
}
