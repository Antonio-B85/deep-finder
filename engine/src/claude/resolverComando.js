// Resuelve el ejecutable de Claude CLI en PATH (en Windows también con PATHEXT: .exe, .cmd, …).
import fs from 'node:fs';
import path from 'node:path';

function esArchivo(ruta) {
  try {
    return fs.statSync(ruta).isFile();
  } catch {
    return false;
  }
}

function candidatos(base, plataforma, env) {
  if (plataforma !== 'win32') return [base];
  const exts = String(env.PATHEXT || '.COM;.EXE;.BAT;.CMD')
    .split(';')
    .filter(Boolean);
  // Con extensión explícita se prueba tal cual; sin ella, solo con las de PATHEXT (como hace cmd.exe).
  return path.extname(base) ? [base] : exts.map((e) => `${base}${e.toLowerCase()}`);
}

/**
 * @returns {{ ruta: string, tipo: 'exe' | 'cmd' } | null}
 *   `tipo: 'cmd'` indica un .cmd/.bat que en Windows debe lanzarse a través de cmd.exe.
 */
export function resolverComando(comando, { plataforma = process.platform, env = process.env } = {}) {
  const pathMod = plataforma === 'win32' ? path.win32 : path.posix;
  const tipo = (ruta) => (/\.(cmd|bat)$/i.test(ruta) ? 'cmd' : 'exe');
  const conRuta = comando.includes('/') || comando.includes('\\') || pathMod.isAbsolute(comando);

  if (conRuta) {
    for (const c of candidatos(pathMod.resolve(comando), plataforma, env)) {
      if (esArchivo(c)) return { ruta: c, tipo: tipo(c) };
    }
    return null;
  }

  const clavePath = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
  const dirs = String(env[clavePath] ?? '')
    .split(pathMod.delimiter)
    .map((d) => d.replace(/^"(.*)"$/, '$1'))
    .filter(Boolean);
  for (const dir of dirs) {
    for (const c of candidatos(pathMod.join(dir, comando), plataforma, env)) {
      if (esArchivo(c)) return { ruta: c, tipo: tipo(c) };
    }
  }
  return null;
}
