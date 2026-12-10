// Normalización temporal (docs/plan-modulo-3.md §4): instante de una auditoría y filtros por período.
// Todas las fechas se expresan en hora local "de pared" (la que ve el usuario en los nombres de carpeta).
import { ApiError } from '../errores.js';

/** Misma forma que valida el Módulo 2 (`leerAuditoria.js`), con el sufijo capturado. */
export const REGEX_AUDITORIA = /^Auditoria_(\d{6})_(\d{8})_(EXITOSA|FALLIDA|EN_CURSO)(?:_(\d+))?$/;

const dos = (n) => String(n).padStart(2, '0');
const MARGEN_INCONSISTENCIA_MS = 60_000;

/** `{ hora, fecha, estado, sufijo }` o `null` si el nombre no es de una auditoría. */
export function parsearNombreAuditoria(nombre) {
  const m = REGEX_AUDITORIA.exec(String(nombre ?? ''));
  if (!m) return null;
  return { hora: m[1], fecha: m[2], estado: m[3], sufijo: m[4] ? Number(m[4]) : null };
}

/** ¿Existen de verdad esa fecha y hora? (31/02, 25 h, 60 min → no). */
export function componentesValidos({ anio, mes, dia, h = 0, mi = 0, s = 0 }) {
  if (![anio, mes, dia, h, mi, s].every(Number.isInteger)) return false;
  if (anio < 1 || mes < 1 || mes > 12 || h > 23 || mi > 59 || s > 59 || h < 0 || mi < 0 || s < 0) return false;
  const d = new Date(Date.UTC(anio, mes - 1, dia));
  d.setUTCFullYear(anio); // años < 100
  return d.getUTCFullYear() === anio && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
}

/** `HHmmss` + `DDMMAAAA` → componentes, o `null` si no son válidos. */
export function componentesDesdeHoraFecha(hora, fecha) {
  if (!/^\d{6}$/.test(String(hora ?? '')) || !/^\d{8}$/.test(String(fecha ?? ''))) return null;
  const c = {
    anio: Number(fecha.slice(4, 8)),
    mes: Number(fecha.slice(2, 4)),
    dia: Number(fecha.slice(0, 2)),
    h: Number(hora.slice(0, 2)),
    mi: Number(hora.slice(2, 4)),
    s: Number(hora.slice(4, 6)),
  };
  return componentesValidos(c) ? c : null;
}

function componentesDesdeDate(d) {
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return null;
  return {
    anio: d.getFullYear(),
    mes: d.getMonth() + 1,
    dia: d.getDate(),
    h: d.getHours(),
    mi: d.getMinutes(),
    s: d.getSeconds(),
  };
}

/** ISO 8601 con fecha completa (p. ej. `2026-12-07T13:30:05.000Z`) → componentes locales, o `null`. */
export function componentesDesdeIso(texto) {
  if (typeof texto !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(texto)) return null;
  const ms = Date.parse(texto);
  return Number.isNaN(ms) ? null : componentesDesdeDate(new Date(ms));
}

const relojDePared = (c) => Date.UTC(c.anio, c.mes - 1, c.dia, c.h, c.mi, c.s);

function formatear(c, fuente, advertencias) {
  const fecha = `${String(c.anio).padStart(4, '0')}-${dos(c.mes)}-${dos(c.dia)}`;
  const hora = `${dos(c.h)}:${dos(c.mi)}:${dos(c.s)}`;
  const local = new Date(c.anio, c.mes - 1, c.dia, c.h, c.mi, c.s);
  return {
    fecha,
    timestamp: `${fecha}T${hora}`,
    anio: c.anio,
    mes: c.mes,
    dia: c.dia,
    hora,
    fechaHoraUtc: Number.isNaN(local.getTime()) ? null : local.toISOString(),
    fuente,
    advertencias,
  };
}

/**
 * Instante de una auditoría (o de una entrada suya), de la fuente más específica a la más general:
 *   1. `resumen_auditoria.json`: `entrada.fechaHora` → `resumen.fechaHora` → `resumen.hora`+`resumen.fecha`
 *   2. nombre de carpeta `Auditoria_<HHMMSS>_<DDMMAAAA>_<ESTADO>`
 *   3. `mtimeMs` (respaldo final)
 * Una fuente presente pero inválida se salta y queda anotada en `advertencias`. Función pura.
 * @returns {object|null} `null` si ninguna fuente es válida.
 */
export function instanteAuditoria({ nombreCarpeta, resumen, entrada, mtimeMs } = {}) {
  const advertencias = [];
  const nombre = parsearNombreAuditoria(nombreCarpeta);
  const fuentes = [
    ['resumen_entrada', entrada?.fechaHora, () => componentesDesdeIso(entrada.fechaHora)],
    ['resumen_fechaHora', resumen?.fechaHora, () => componentesDesdeIso(resumen.fechaHora)],
    [
      'resumen_horaFecha',
      resumen?.hora ?? resumen?.fecha,
      () => componentesDesdeHoraFecha(String(resumen.hora ?? ''), String(resumen.fecha ?? '')),
    ],
    ['nombre_carpeta', nombreCarpeta, () => (nombre ? componentesDesdeHoraFecha(nombre.hora, nombre.fecha) : null)],
    [
      'mtime',
      mtimeMs,
      () => (Number.isFinite(mtimeMs) ? componentesDesdeDate(new Date(mtimeMs)) : null),
    ],
  ];

  let elegido = null;
  for (const [fuente, presente, leer] of fuentes) {
    if (presente === undefined || presente === null || presente === '') continue;
    const c = leer();
    if (!c) {
      advertencias.push({ code: 'FECHA_INVALIDA', fuente });
      continue;
    }
    elegido = { fuente, c };
    break;
  }
  if (!elegido) return null;

  if (elegido.fuente.startsWith('resumen') && nombre) {
    const delNombre = componentesDesdeHoraFecha(nombre.hora, nombre.fecha);
    if (delNombre && Math.abs(relojDePared(delNombre) - relojDePared(elegido.c)) > MARGEN_INCONSISTENCIA_MS) {
      advertencias.push({ code: 'FECHA_INCONSISTENTE', fuente: elegido.fuente });
    }
  }
  return formatear(elegido.c, elegido.fuente, advertencias);
}

/** Orden cronológico estable: timestamp, sufijo `_n`, nombre. */
export function compararAuditorias(a, b) {
  return (
    String(a.timestamp ?? '').localeCompare(String(b.timestamp ?? '')) ||
    (a.sufijo ?? 1) - (b.sufijo ?? 1) ||
    String(a.nombre).localeCompare(String(b.nombre))
  );
}

/**
 * `historico` | `AAAA` | `AAAA-MM` | `AAAA-MM-DD` → `{ tipo, valor, desde, hasta }`.
 * No depende de la fecha actual del sistema.
 */
export function parsearPeriodo(valor) {
  const v = valor === undefined || valor === null ? '' : String(valor).trim();
  if (v === '' || v === 'historico' || v === 'todo') return { tipo: 'historico', valor: 'historico', desde: null, hasta: null };
  const invalido = () => new ApiError(400, 'PERIODO_INVALIDO', `Período no válido: "${v}" (usa AAAA, AAAA-MM, AAAA-MM-DD o historico)`);

  let m = /^(\d{4})$/.exec(v);
  if (m) {
    if (Number(m[1]) < 1) throw invalido();
    return { tipo: 'anio', valor: v, desde: `${v}-01-01`, hasta: `${v}-12-31` };
  }
  m = /^(\d{4})-(\d{2})$/.exec(v);
  if (m) {
    const anio = Number(m[1]);
    const mes = Number(m[2]);
    if (!componentesValidos({ anio, mes, dia: 1 })) throw invalido();
    const ultimo = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
    return { tipo: 'mes', valor: v, desde: `${v}-01`, hasta: `${v}-${dos(ultimo)}` };
  }
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (m) {
    if (!componentesValidos({ anio: Number(m[1]), mes: Number(m[2]), dia: Number(m[3]) })) throw invalido();
    return { tipo: 'dia', valor: v, desde: v, hasta: v };
  }
  throw invalido();
}

/** ¿La fecha `AAAA-MM-DD` cae dentro del período? */
export function enPeriodo(fecha, periodo) {
  if (periodo.tipo === 'historico') return true;
  return fecha >= periodo.desde && fecha <= periodo.hasta;
}

/** Cubo de agregación: día → hora, mes → día, año → mes, histórico → mes. */
export function bucketDe(instante, tipoPeriodo) {
  if (tipoPeriodo === 'dia') return instante.timestamp.slice(0, 13); // AAAA-MM-DDTHH
  if (tipoPeriodo === 'mes') return instante.fecha;
  return instante.fecha.slice(0, 7);
}
