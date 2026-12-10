// Utilidades compartidas por las pruebas (no contiene pruebas).
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { runAudit } from '../src/audit/runAudit.js';

/** Reloj fijo de las pruebas: 07/12/2026 14:30:05 (hora local). */
export const AHORA = new Date(2026, 11, 7, 14, 30, 5);
export const HORA = '143005';
export const FECHA = '07122026';

export async function crearTmp(t, prefijo = 'deep-finder-') {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefijo));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}

/** Crea archivos a partir de `{ 'ruta/relativa.log': contenido }`. */
export async function crearArbol(base, archivos) {
  for (const [rel, contenido] of Object.entries(archivos)) {
    const abs = path.join(base, ...rel.split('/'));
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, contenido);
  }
}

/** Lista recursiva de rutas relativas (con `/`) de archivos y carpetas, sin seguir enlaces. */
export async function listarArbol(base) {
  const salida = [];
  const pila = [''];
  while (pila.length) {
    const rel = pila.pop();
    for (const e of await fs.readdir(path.join(base, rel), { withFileTypes: true })) {
      const hijo = rel ? `${rel}/${e.name}` : e.name;
      salida.push(hijo);
      if (e.isDirectory()) pila.push(hijo);
    }
  }
  return salida.sort();
}

/** Hash de nombres + contenidos + tamaños + mtimes de un árbol. */
export async function hashArbol(base) {
  const hash = crypto.createHash('sha256');
  for (const rel of await listarArbol(base)) {
    const abs = path.join(base, rel);
    const st = await fs.lstat(abs);
    hash.update(`${rel}|${st.isDirectory()}|${st.size}|${st.mtimeMs}\n`);
    if (st.isFile()) hash.update(await fs.readFile(abs));
  }
  return hash.digest('hex');
}

/** Ejecuta una auditoría de prueba con salida en `<tmp>/Deep Finder`. */
export async function auditar(tmp, rutaAplicativo, config = {}, extra = {}) {
  const outputBase = path.join(tmp, 'Deep Finder');
  const resultado = await runAudit({ rutaAplicativo, config, outputBase, now: AHORA, ...extra });
  return { resultado, outputBase };
}

export const carpetaAuditoria = (outputBase, programa, estado) =>
  path.join(outputBase, programa, `Auditoria_${HORA}_${FECHA}_${estado}`);

export const nombreLog = (base, estado = 'exitosa') => `${base}_${HORA}_${FECHA}_revision_${estado}.log`;

export async function existe(ruta) {
  try {
    await fs.access(ruta);
    return true;
  } catch {
    return false;
  }
}
