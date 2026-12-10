// Detección y selección determinista de informes MEJORA_*.html (docs/plan-modulo-3.md §3.C).
import fs from 'node:fs/promises';
import path from 'node:path';
import { CARPETA_RESPUESTAS } from '../../analysis/runAnalisis.js';
import { nombreReporteMejora } from '../../naming/naming.js';
import { componentesDesdeHoraFecha } from '../normalizacion/tiempo.js';
import { REGEX_MEJORA } from './rutasSeguras.js';

const dos = (n) => String(n).padStart(2, '0');

/** `<RUTA>` que el Módulo 2 pone en el nombre para esta carpeta (misma función que usa M2). */
export function rutaEsperadaEnNombre(rutaRelativa) {
  return nombreReporteMejora(rutaRelativa, 'H', 'F', true).replace(/^MEJORA_/, '').replace(/_H_F_COMPLETA\.html$/, '');
}

/**
 * Lista recursivamente los .html de `dir` hasta `maxProfundidad` niveles de subcarpetas,
 * sin seguir enlaces simbólicos ni junctions.
 */
export async function buscarHtml(dir, maxProfundidad) {
  const encontrados = [];
  const pila = [{ abs: dir, rel: [], profundidad: 0 }];
  while (pila.length) {
    const { abs, rel, profundidad } = pila.pop();
    let entradas;
    try {
      entradas = await fs.readdir(abs, { withFileTypes: true });
    } catch (e) {
      if (e.code === 'ENOENT' || e.code === 'ENOTDIR') continue;
      throw e;
    }
    for (const e of entradas) {
      if (e.isSymbolicLink()) continue;
      const hijo = path.join(abs, e.name);
      if (e.isDirectory()) {
        if (profundidad < maxProfundidad) pila.push({ abs: hijo, rel: [...rel, e.name], profundidad: profundidad + 1 });
        continue;
      }
      if (!e.isFile() || !/\.html$/i.test(e.name)) continue;
      let st;
      try {
        st = await fs.lstat(hijo);
      } catch {
        continue;
      }
      if (!st.isFile()) continue;
      encontrados.push({ nombre: e.name, relativa: [...rel, e.name], mtimeMs: st.mtimeMs });
    }
  }
  return encontrados;
}

/**
 * Orden "más reciente primero", determinista:
 * 1. fecha/hora del nombre (inválidas al final) · 2. mtime · 3. sufijo _n · 4. ruta (ordinal).
 */
export function compararReportes(a, b) {
  if (a.epoch !== b.epoch) {
    if (a.epoch === null) return 1;
    if (b.epoch === null) return -1;
    return b.epoch - a.epoch;
  }
  if (a.mtimeMs !== b.mtimeMs) return b.mtimeMs - a.mtimeMs;
  if ((a.sufijo ?? 1) !== (b.sufijo ?? 1)) return (b.sufijo ?? 1) - (a.sufijo ?? 1);
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

const ESTADO_UI = { COMPLETA: 'completado', INCOMPLETA: 'fallido', FALLIDA: 'fallido' };

/**
 * Estado del análisis Claude de una carpeta de la auditoría.
 * @param {object} o
 * @param {string} o.rutaAuditoria carpeta Auditoria_...
 * @param {string} o.carpetaReplicada carpeta replicada (relativa a la auditoría; '' = raíz)
 * @param {string} o.rutaRelativa ruta relativa original de la carpeta (para el `<RUTA>` del nombre)
 * @param {boolean} [o.procesando] hay un análisis en curso para esta carpeta
 * @param {number} [o.maxProfundidad]
 * @param {(id: string) => string} [o.urlDe] URL pública de un informe
 */
export async function estadoClaudeCarpeta({ rutaAuditoria, carpetaReplicada, rutaRelativa, procesando = false, maxProfundidad = 5, urlDe = () => null }) {
  const dirClaude = path.join(rutaAuditoria, carpetaReplicada ?? '', CARPETA_RESPUESTAS);
  const prefijoId = [...String(carpetaReplicada ?? '').split(/[\\/]+/).filter(Boolean), CARPETA_RESPUESTAS];
  const esperada = rutaEsperadaEnNombre(rutaRelativa);
  const advertencias = [];
  const candidatos = [];

  for (const h of await buscarHtml(dirClaude, maxProfundidad)) {
    const id = [...prefijoId, ...h.relativa].join('/');
    const m = REGEX_MEJORA.exec(h.nombre);
    if (!m) {
      advertencias.push({ code: 'HTML_NO_RECONOCIDO', id });
      continue;
    }
    const [, ruta, hora, fecha, estadoArchivo, sufijo] = m;
    const c = componentesDesdeHoraFecha(hora, fecha);
    candidatos.push({
      id,
      nombre: h.nombre,
      hora,
      fecha,
      timestamp: c ? `${c.anio}-${dos(c.mes)}-${dos(c.dia)}T${dos(c.h)}:${dos(c.mi)}:${dos(c.s)}` : null,
      epoch: c ? Date.UTC(c.anio, c.mes - 1, c.dia, c.h, c.mi, c.s) : null,
      sufijo: sufijo ? Number(sufijo) : null,
      mtimeMs: h.mtimeMs,
      estadoArchivo,
      coincideCarpeta: ruta === esperada,
      url: urlDe(id),
    });
  }
  candidatos.sort(compararReportes);
  const elegido = candidatos.find((c) => c.coincideCarpeta) ?? null;
  const limpiar = ({ epoch, ...resto }) => resto;

  let estado = 'pendiente';
  if (procesando) estado = 'procesando';
  else if (elegido) estado = ESTADO_UI[elegido.estadoArchivo];

  return {
    estado,
    html: elegido ? limpiar(elegido) : null,
    historial: candidatos.map(limpiar),
    advertencias,
  };
}
