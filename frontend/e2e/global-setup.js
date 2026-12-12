// Prepara un entorno temporal y arranca el servidor REAL del Módulo 3 (engine/src/api/iniciar.js, sin modificar)
// con --salida temporal, --config temporal (Claude falso) y --puerto 4791. Nunca toca C:\Deep Finder.
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { API, ARCHIVO_ESTADO, contenidoConfig, crearArbol, PUERTO_API, RAIZ_REPO } from './apoyo.js';

export const LOGS_APP = {
  'server.log': ['INFO arranque', 'INFO escuchando en 3000', 'ERROR fallo al leer variables de entorno', 'INFO fin'].join('\n'),
  'client/src/components/app.log': ['INFO render', 'DEBUG props', 'ERROR conexión rechazada a la base de datos', 'INFO reintento', 'ERROR conexión rechazada a la base de datos'].join('\n'),
  'server/routes/api.log': ['INFO GET /api', 'java.lang.NullPointerException: usuario nulo', '    at Rutas.handler(Rutas.java:42)', 'INFO GET /salud'].join('\n'),
  'server/limpio.log': ['INFO todo bien', 'INFO sin errores'].join('\n'),
};

async function esperarSalud(maxMs = 20_000) {
  const fin = Date.now() + maxMs;
  while (Date.now() < fin) {
    try {
      const r = await fetch(`${API}/api/salud`);
      if (r.ok) return;
    } catch {
      // aún arrancando
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`La API E2E no respondió en ${API}`);
}

export default async function globalSetup() {
  // Carpeta temporal con un espacio en el nombre (rutas con espacios deben funcionar).
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'deep finder e2e-'));
  const salida = path.join(tmp, 'salida');
  const app = path.join(tmp, 'app-e2e');
  const config = path.join(tmp, 'config.json');
  await fs.mkdir(salida, { recursive: true });
  await crearArbol(app, LOGS_APP);
  await fs.writeFile(config, JSON.stringify(contenidoConfig('ok'), null, 2));

  const servidor = spawn(process.execPath, ['engine/src/api/iniciar.js', '--salida', salida, '--config', config, '--puerto', String(PUERTO_API)], {
    cwd: RAIZ_REPO,
    stdio: ['ignore', 'inherit', 'inherit'],
    windowsHide: true,
  });
  servidor.on('exit', (c) => {
    if (c) console.error(`[e2e] el servidor terminó con código ${c}`);
  });
  await esperarSalud();
  await fs.writeFile(ARCHIVO_ESTADO, JSON.stringify({ tmp, salida, app, config, pid: servidor.pid }, null, 2));
}
