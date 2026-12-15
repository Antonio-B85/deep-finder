// Detiene el servidor unificado y exige que no queden ni el proceso, ni hijos suyos, ni el puerto ocupado.
import { execFileSync } from 'node:child_process';
import net from 'node:net';
import { estadoE2E, PUERTO_API } from '../apoyo.js';
import detenerServidor from '../global-teardown.js';

const puertoLibre = (puerto) =>
  new Promise((resolve) => {
    const s = net.connect(puerto, '127.0.0.1');
    s.once('connect', () => {
      s.destroy();
      resolve(false);
    });
    s.once('error', () => resolve(true));
  });

/** PID del servidor y de sus hijos directos que siguen vivos. */
function procesosVivos(pid) {
  const filtro = `ProcessId=${pid} OR ParentProcessId=${pid}`;
  const salida = execFileSync(
    'powershell.exe',
    ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter '${filtro}' | ForEach-Object { "$($_.ProcessId) $($_.Name)" }`],
    { encoding: 'utf8', windowsHide: true },
  );
  return salida.split(/\r?\n/).filter(Boolean);
}

export default async function globalTeardown() {
  const { pid } = estadoE2E();
  await detenerServidor();
  const vivos = procesosVivos(pid);
  if (vivos.length) throw new Error(`Procesos huérfanos del servidor unificado: ${vivos.join(', ')}`);
  if (!(await puertoLibre(PUERTO_API))) throw new Error(`El puerto ${PUERTO_API} sigue ocupado`);
}
