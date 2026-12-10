// Catálogo de proyectos y auditorías en <outputBase> (solo lectura; docs/plan-modulo-3.md §3.C).
import fs from 'node:fs/promises';
import path from 'node:path';
import { leerAuditoria } from '../../analysis/leerAuditoria.js';
import { sanitizeName } from '../../naming/naming.js';
import { NOMBRE_RESUMEN } from '../../output/auditWriter.js';
import { compararAuditorias, instanteAuditoria, parsearNombreAuditoria } from '../normalizacion/tiempo.js';
import { resolverProyecto } from './rutasSeguras.js';

/** Caché de `resumen_auditoria.json` por (ruta, mtime, tamaño): evita releer en cada petición. */
export class CacheResumenes {
  #mapa = new Map();

  /** `{ resumen, errorCode, mtimeMs }` de una auditoría ya finalizada. */
  async leer(rutaAuditoria) {
    const rutaResumen = path.join(rutaAuditoria, NOMBRE_RESUMEN);
    let st = null;
    try {
      st = await fs.stat(rutaResumen);
    } catch {
      // sin resumen: lo reporta leerAuditoria
    }
    const clave = rutaAuditoria.toLowerCase();
    const previo = this.#mapa.get(clave);
    if (st && previo && previo.mtimeMs === st.mtimeMs && previo.size === st.size) return previo.valor;

    let valor;
    try {
      const a = await leerAuditoria(rutaAuditoria);
      valor = { resumen: a.resumen, errorCode: null, mtimeMs: st?.mtimeMs ?? null };
    } catch (e) {
      valor = { resumen: null, errorCode: e.code ?? 'SIN_RESUMEN', mtimeMs: st?.mtimeMs ?? null };
    }
    if (st) this.#mapa.set(clave, { mtimeMs: st.mtimeMs, size: st.size, valor });
    return valor;
  }
}

async function subcarpetas(ruta) {
  try {
    return (await fs.readdir(ruta, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name);
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
}

/** ¿La tarea activa es la auditoría que está escribiendo en este proyecto? */
export function auditoriaEnEjecucion(tareaActiva, proyecto) {
  return tareaActiva?.tipo === 'auditoria' && tareaActiva.parametros?.proyecto?.toLowerCase() === proyecto.toLowerCase();
}

/** Nombre de proyecto que generará el Módulo 1 para una carpeta (misma regla que runAudit). */
export const proyectoDeRuta = (rutaAplicativo) => sanitizeName(path.basename(path.resolve(rutaAplicativo)) || 'programa');

/**
 * Registros de todas las carpetas `Auditoria_*` de un proyecto, ordenados del más antiguo al más reciente.
 * Cada registro: `{ nombre, ruta, hora, fecha, sufijo, estado, resumen, errorResumen, instante, advertencias }`.
 */
export async function escanearProyecto(rutaProyecto, cache) {
  const registros = [];
  const advertencias = [];
  for (const nombre of await subcarpetas(rutaProyecto)) {
    const p = parsearNombreAuditoria(nombre);
    if (!p) {
      if (nombre.startsWith('Auditoria_')) advertencias.push({ auditoria: nombre, code: 'NOMBRE_NO_RECONOCIDO' });
      continue;
    }
    const ruta = path.join(rutaProyecto, nombre);
    let resumen = null;
    let errorResumen = null;
    let mtimeMs = null;
    if (p.estado !== 'EN_CURSO') {
      const r = await cache.leer(ruta);
      resumen = r.resumen;
      errorResumen = r.errorCode;
      mtimeMs = r.mtimeMs;
    }
    if (mtimeMs === null) {
      try {
        mtimeMs = (await fs.stat(ruta)).mtimeMs;
      } catch {
        mtimeMs = null;
      }
    }
    const instante = instanteAuditoria({ nombreCarpeta: nombre, resumen, mtimeMs });
    registros.push({
      nombre,
      ruta,
      hora: p.hora,
      fecha: p.fecha,
      sufijo: p.sufijo,
      estado: p.estado,
      resumen,
      errorResumen,
      instante,
      timestamp: instante?.timestamp ?? null,
      advertencias: instante?.advertencias ?? [],
    });
  }
  registros.sort(compararAuditorias);
  return { registros, advertencias };
}

function itemAuditoria(r, enEjecucionProyecto) {
  const enCurso = r.estado === 'EN_CURSO';
  return {
    nombre: r.nombre,
    hora: r.hora,
    fecha: r.fecha,
    sufijo: r.sufijo,
    estado: r.estado,
    timestamp: r.timestamp,
    fechaISO: r.instante?.fecha ?? null,
    fuenteFecha: r.instante?.fuente ?? null,
    enEjecucion: enCurso && enEjecucionProyecto,
    interrumpida: enCurso && !enEjecucionProyecto,
    resumenDisponible: Boolean(r.resumen),
    errorResumen: enCurso ? null : r.errorResumen,
    programa: r.resumen?.programa ?? null,
    rutaAplicativo: r.resumen?.rutaAplicativo ?? null,
    totales: r.resumen?.totales ?? null,
    advertencias: r.advertencias,
  };
}

export async function listarAuditorias({ outputBase, proyecto, cache, tareaActiva }) {
  const rutaProyecto = await resolverProyecto(outputBase, proyecto);
  const { registros, advertencias } = await escanearProyecto(rutaProyecto, cache);
  const enEjecucion = auditoriaEnEjecucion(tareaActiva, proyecto);
  return {
    proyecto,
    auditorias: registros.map((r) => itemAuditoria(r, enEjecucion)).reverse(),
    advertencias,
  };
}

export async function listarProyectos({ outputBase, cache, tareaActiva }) {
  const proyectos = [];
  for (const nombre of await subcarpetas(outputBase)) {
    const { registros } = await escanearProyecto(path.join(outputBase, nombre), cache);
    if (!registros.length) continue;
    const ultima = itemAuditoria(registros.at(-1), auditoriaEnEjecucion(tareaActiva, nombre));
    proyectos.push({
      nombre,
      auditorias: registros.length,
      ultima: { nombre: ultima.nombre, timestamp: ultima.timestamp, estado: ultima.estado },
    });
  }
  proyectos.sort((a, b) => a.nombre.localeCompare(b.nombre));
  return { proyectos };
}
