// Servido de solo lectura del build del frontend (frontend/dist) para el servidor unificado (docs/plan-modulo-5.md §1).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dentroDe } from '../servicios/rutasSeguras.js';

export const RUTA_FRONTEND_POR_DEFECTO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../frontend/dist');

/** Lista blanca: cualquier otra extensión no se sirve. */
const TIPOS = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
});

/** Descarta `..`, `.`, separadores codificados, `:`, nulos, espacios y archivos ocultos. */
const REGEX_SEGMENTO = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/;

const CSP_APP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "img-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

const CABECERAS_COMUNES = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };

const PAGINA_SIN_BUILD = `<!doctype html>
<html lang="es">
<head><meta charset="utf-8"><title>Deep Finder — falta compilar la interfaz</title></head>
<body style="font-family: monospace; background: #0b0f0c; color: #f3f5f4; padding: 2rem">
<h1>Falta compilar la interfaz web</h1>
<p>No existe el build del frontend (<code>frontend/dist</code>). La API sigue funcionando.</p>
<p>Desde la carpeta de Deep Finder ejecuta:</p>
<pre>npm --prefix frontend ci
npm --prefix frontend run build</pre>
<p>Después recarga esta página; no hace falta reiniciar el servidor.</p>
</body>
</html>
`;

/** Ruta real del archivo pedido, o null si no existe o no se puede servir. */
async function resolverArchivo(base, segmentos) {
  if (!segmentos.every((s) => REGEX_SEGMENTO.test(s))) return null;
  if (!TIPOS[path.extname(segmentos.at(-1)).toLowerCase()]) return null;
  try {
    const [realBase, real] = await Promise.all([fsp.realpath(base), fsp.realpath(path.join(base, ...segmentos))]);
    if (!dentroDe(realBase, real)) return null;
    const st = await fsp.stat(real);
    return st.isFile() ? { ruta: real, bytes: st.size } : null;
  } catch {
    return null;
  }
}

/**
 * Responde una petición GET/HEAD ajena a /api.
 * @returns {Promise<boolean>} false si no hay nada que servir (el llamador responde el 404 JSON habitual)
 */
export async function servirEstatico({ req, res, segmentos, base, cabeceras = {} }) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  const ruta = segmentos.length ? segmentos : ['index.html'];
  const esIndice = ruta.length === 1 && ruta[0] === 'index.html';
  const archivo = await resolverArchivo(base, ruta);

  if (!archivo) {
    if (!esIndice) return false;
    res.writeHead(503, {
      ...cabeceras,
      ...CABECERAS_COMUNES,
      'Content-Type': TIPOS['.html'],
      'Content-Length': Buffer.byteLength(PAGINA_SIN_BUILD),
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
      'Cache-Control': 'no-store',
    });
    res.end(req.method === 'HEAD' ? undefined : PAGINA_SIN_BUILD);
    return true;
  }

  // Vite pone un hash en los nombres de /assets: su contenido nunca cambia.
  const inmutable = ruta[0] === 'assets' && ruta.length > 1;
  const cab = {
    ...cabeceras,
    ...CABECERAS_COMUNES,
    'Content-Type': TIPOS[path.extname(ruta.at(-1)).toLowerCase()],
    'Content-Length': archivo.bytes,
    'Content-Security-Policy': CSP_APP,
    'Cache-Control': inmutable ? 'public, max-age=31536000, immutable' : 'no-cache',
  };
  if (req.method === 'HEAD') {
    res.writeHead(200, cab);
    res.end();
    return true;
  }
  await new Promise((resolve, reject) => {
    const stream = fs.createReadStream(archivo.ruta);
    stream.once('open', () => {
      res.writeHead(200, cab);
      stream.pipe(res);
    });
    stream.once('error', (e) => (res.headersSent ? res.destroy(e) : reject(e)));
    res.once('close', () => {
      stream.destroy();
      resolve();
    });
  });
  return true;
}
