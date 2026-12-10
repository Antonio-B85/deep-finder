// Recorrido iterativo y seguro de la carpeta del aplicativo.
import fs from 'node:fs/promises';
import path from 'node:path';

const esWindows = process.platform === 'win32';
const clave = (ruta) => (esWindows ? ruta.toLowerCase() : ruta);

function estaDentro(ruta, base) {
  const rel = path.relative(base, ruta);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

async function leerEntradasOrdenadas(dir) {
  const handle = await fs.opendir(dir);
  const nombres = [];
  for await (const entrada of handle) nombres.push(entrada.name);
  return nombres.sort((a, b) => a.localeCompare(b, 'en'));
}

/**
 * Recorre `raiz` y produce `{ rutaAbsoluta, rutaRelativa, nombre, tamano }` por cada archivo.
 * - Sin recursión de llamadas (pila explícita).
 * - Symlinks/junctions: se siguen solo si apuntan dentro de la raíz y a una carpeta no visitada.
 * - Excluye carpetas por nombre y las rutas de `excluirRutas` (p. ej. la salida de Deep Finder).
 * - Problemas de acceso se informan con `onAdvertencia` y no detienen el recorrido.
 */
export async function* recorrer(raiz, { carpetasExcluidas = [], excluirRutas = [], onAdvertencia = () => {} } = {}) {
  const excluidasPorNombre = new Set(carpetasExcluidas.map((n) => n.toLowerCase()));
  const raizReal = await fs.realpath(raiz);
  const excluidasReales = [];
  for (const ruta of excluirRutas) {
    try {
      excluidasReales.push(clave(await fs.realpath(ruta)));
    } catch {
      excluidasReales.push(clave(path.resolve(ruta)));
    }
  }
  const visitadas = new Set([clave(raizReal)]);
  const pila = [{ abs: raiz, rel: '' }];

  const advertir = (tipo, rel, error) =>
    onAdvertencia({ tipo, ruta: rel || '.', codigo: error?.code ?? null, mensaje: error?.message ?? null });

  while (pila.length) {
    const { abs, rel } = pila.pop();
    let nombres;
    try {
      nombres = await leerEntradasOrdenadas(abs);
    } catch (e) {
      advertir('carpeta_inaccesible', rel, e);
      continue;
    }

    const subcarpetas = [];
    for (const nombre of nombres) {
      const hijoAbs = path.join(abs, nombre);
      const hijoRel = rel ? path.join(rel, nombre) : nombre;

      let st;
      try {
        st = await fs.lstat(hijoAbs);
      } catch (e) {
        advertir('entrada_inaccesible', hijoRel, e);
        continue;
      }

      const esEnlace = st.isSymbolicLink();
      if (esEnlace) {
        try {
          st = await fs.stat(hijoAbs);
        } catch (e) {
          advertir('enlace_roto', hijoRel, e);
          continue;
        }
      }

      if (st.isDirectory()) {
        if (excluidasPorNombre.has(nombre.toLowerCase())) continue;
        let real;
        try {
          real = await fs.realpath(hijoAbs);
        } catch (e) {
          advertir('carpeta_inaccesible', hijoRel, e);
          continue;
        }
        const k = clave(real);
        if (excluidasReales.some((ex) => k === ex || estaDentro(k, ex))) continue;
        if (esEnlace && !estaDentro(k, clave(raizReal))) {
          advertir('enlace_fuera_de_la_carpeta', hijoRel);
          continue;
        }
        if (visitadas.has(k)) {
          if (esEnlace) advertir('ciclo_de_enlace_omitido', hijoRel);
          continue;
        }
        visitadas.add(k);
        subcarpetas.push({ abs: hijoAbs, rel: hijoRel });
      } else if (st.isFile()) {
        if (esEnlace) {
          let real;
          try {
            real = await fs.realpath(hijoAbs);
          } catch (e) {
            advertir('enlace_roto', hijoRel, e);
            continue;
          }
          if (!estaDentro(clave(real), clave(raizReal))) {
            advertir('enlace_fuera_de_la_carpeta', hijoRel);
            continue;
          }
        }
        yield { rutaAbsoluta: hijoAbs, rutaRelativa: hijoRel, nombre, tamano: st.size };
      }
    }
    // Orden alfabético: la última apilada es la primera en salir.
    for (let i = subcarpetas.length - 1; i >= 0; i--) pila.push(subcarpetas[i]);
  }
}
