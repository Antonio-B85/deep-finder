// Tarjetas (auditoría × carpeta) y su orden estable (docs/plan-modulo-4.md §4). Funciones puras.
//  1. timestamp normalizado por el Módulo 3, descendente (sin timestamp → al final)
//  2. menor nombre de archivo .log de la carpeta, ascendente
//  3. rutaNormalizada, ascendente (la raíz '' primero)
//  4. nombre de la auditoría, descendente (sufijo _n numérico: _3 > _2 > sin sufijo)
// Los textos se comparan en minúsculas y por puntos de código: no depende del idioma del navegador.
import { nombreArchivo } from '../../utilidades/formato.js';

/** Comparación ordinal sin distinguir mayúsculas. */
export function compararTexto(a, b) {
  const x = String(a ?? '').toLowerCase();
  const y = String(b ?? '').toLowerCase();
  return x < y ? -1 : x > y ? 1 : 0;
}

/** Separa `Auditoria_<HORA>_<FECHA>_<ESTADO>[_n]` en base y sufijo numérico. */
export function partesAuditoria(nombre) {
  const m = /^(.*_(?:EXITOSA|FALLIDA|EN_CURSO))(?:_(\d+))?$/.exec(String(nombre ?? ''));
  return m ? { base: m[1], sufijo: m[2] ? Number(m[2]) : 1 } : { base: String(nombre ?? ''), sufijo: 1 };
}

/** Orden descendente de nombres de auditoría. */
export function compararAuditoriaDesc(a, b) {
  const pa = partesAuditoria(a);
  const pb = partesAuditoria(b);
  const base = compararTexto(pb.base, pa.base);
  return base !== 0 ? base : pb.sufijo - pa.sufijo;
}

/** Menor nombre de archivo .log original de una carpeta (respaldo: nombre del log replicado). */
export function menorNombreLog(carpeta) {
  const nombres = (carpeta?.archivos ?? []).map((a) => nombreArchivo(a.origen || a.log)).filter(Boolean);
  return nombres.sort(compararTexto)[0] ?? '';
}

export function compararTarjetas(a, b) {
  const ta = a.auditoria.timestamp ?? null;
  const tb = b.auditoria.timestamp ?? null;
  if (ta !== tb) {
    if (ta === null) return 1;
    if (tb === null) return -1;
    return ta < tb ? 1 : -1;
  }
  return (
    compararTexto(a.claveLog, b.claveLog) ||
    compararTexto(a.carpeta.rutaNormalizada, b.carpeta.rutaNormalizada) ||
    compararAuditoriaDesc(a.auditoria.nombre, b.auditoria.nombre)
  );
}

export const claveTarjeta = (auditoria, rutaNormalizada) => `${auditoria}|${String(rutaNormalizada ?? '').toLowerCase()}`;

/** Normaliza una ruta relativa como el Módulo 3 (`\`/`/` → `/`, sin vacíos). */
export const normalizarRuta = (ruta) => String(ruta ?? '').split(/[\\/]+/).filter((s) => s && s !== '.').join('/');

/**
 * @param {object[]} detalles respuestas de GET /proyectos/:p/auditorias/:a
 * @returns {{ clave, auditoria, carpeta, claveLog }[]} ordenadas
 */
export function construirTarjetas(detalles) {
  const tarjetas = [];
  for (const d of detalles) {
    for (const c of d?.carpetas ?? []) {
      tarjetas.push({
        clave: claveTarjeta(d.auditoria.nombre, c.rutaNormalizada),
        auditoria: d.auditoria,
        carpeta: c,
        claveLog: menorNombreLog(c),
      });
    }
  }
  return tarjetas.sort(compararTarjetas);
}

export const filtrarTarjetas = (tarjetas, filtro) =>
  !filtro || filtro === 'todas' ? tarjetas : tarjetas.filter((t) => t.auditoria.nombre === filtro);
