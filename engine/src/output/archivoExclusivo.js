// Creación de archivos y carpetas sin sobrescribir nunca nada existente (CLAUDE.md §5).
import fs from 'node:fs/promises';
import path from 'node:path';

const MAX_INTENTOS = 10000;

function candidato(nombre, intento, conExtension) {
  if (intento === 1) return nombre;
  const ext = conExtension ? path.extname(nombre) : '';
  const base = ext ? nombre.slice(0, -ext.length) : nombre;
  return `${base}_${intento}${ext}`;
}

/**
 * Crea `dir/nombre` con `flag: 'wx'`. Si ya existe, prueba `nombre_2.ext`, `nombre_3.ext`, …
 * Devuelve la ruta realmente creada.
 */
export async function crearArchivoExclusivo(dir, nombre, contenido) {
  for (let i = 1; i <= MAX_INTENTOS; i++) {
    const ruta = path.join(dir, candidato(nombre, i, true));
    try {
      await fs.writeFile(ruta, contenido, { flag: 'wx' });
      return ruta;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
  }
  throw new Error(`No se encontró un nombre libre para ${nombre} en ${dir}`);
}

/** Crea `padre/nombre` (o `nombre_2`, …) sin reutilizar una carpeta existente. */
export async function crearCarpetaExclusiva(padre, nombre) {
  for (let i = 1; i <= MAX_INTENTOS; i++) {
    const ruta = path.join(padre, candidato(nombre, i, false));
    try {
      await fs.mkdir(ruta);
      return ruta;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
  }
  throw new Error(`No se encontró un nombre libre para ${nombre} en ${padre}`);
}

async function existe(ruta) {
  try {
    await fs.lstat(ruta);
    return true;
  } catch (e) {
    if (e.code === 'ENOENT') return false;
    throw e;
  }
}

/** Renombra `origen` a `padre/nombre` (o `nombre_2`, …) sin pisar un destino existente. */
export async function renombrarSinSobrescribir(origen, padre, nombre) {
  for (let i = 1; i <= MAX_INTENTOS; i++) {
    const destino = path.join(padre, candidato(nombre, i, false));
    if (await existe(destino)) continue;
    await fs.rename(origen, destino);
    return destino;
  }
  throw new Error(`No se encontró un nombre libre para ${nombre} en ${padre}`);
}
