// Abre una URL local en el navegador predeterminado de Windows, sin shell.
import { spawn } from 'node:child_process';
import path from 'node:path';

/** @returns {Promise<boolean>} false si no se pudo lanzar (el llamador muestra la URL) */
export function abrirNavegador(url, { spawnFn = spawn, plataforma = process.platform } = {}) {
  if (plataforma !== 'win32') return Promise.resolve(false);
  const rundll = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'rundll32.exe');
  return new Promise((resolve) => {
    const hijo = spawnFn(rundll, ['url.dll,FileProtocolHandler', url], { shell: false, detached: true, stdio: 'ignore' });
    hijo.once('error', () => resolve(false));
    hijo.once('spawn', () => {
      hijo.unref();
      resolve(true);
    });
  });
}
