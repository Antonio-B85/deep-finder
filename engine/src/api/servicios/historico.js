// Consolidación histórica para el Dashboard (docs/plan-modulo-3.md §3.D y §4).
import { ApiError } from '../errores.js';
import { identidadDeArchivo, normalizarRutaRelativa } from '../normalizacion/identidadLog.js';
import { bucketDe, enPeriodo, instanteAuditoria, parsearPeriodo } from '../normalizacion/tiempo.js';
import { escanearProyecto } from './catalogo.js';
import { resolverProyecto } from './rutasSeguras.js';

const MAX_TOP_LOGS = 10;

/**
 * Auditorías utilizables del proyecto: finalizadas, con resumen y fecha válida.
 * Cada una con sus archivos ya normalizados (`identidad` + `instante` por entrada).
 */
export async function cargarHistorico({ outputBase, proyecto, cache }) {
  const rutaProyecto = await resolverProyecto(outputBase, proyecto);
  const { registros, advertencias } = await escanearProyecto(rutaProyecto, cache);
  const auditorias = [];
  for (const r of registros) {
    if (r.estado === 'EN_CURSO') continue;
    if (!r.resumen) {
      advertencias.push({ auditoria: r.nombre, code: r.errorResumen ?? 'SIN_RESUMEN' });
      continue;
    }
    if (!r.instante) {
      advertencias.push({ auditoria: r.nombre, code: 'SIN_FECHA' });
      continue;
    }
    for (const a of r.advertencias) advertencias.push({ auditoria: r.nombre, ...a });

    const archivos = [];
    const incompletasSinErrores = (r.resumen.revisionesIncompletasSinErrores ?? []).length;
    for (const c of r.resumen.carpetasConErrores ?? []) {
      for (const x of c.archivos ?? []) {
        let identidad;
        try {
          identidad = identidadDeArchivo(x);
        } catch {
          advertencias.push({ auditoria: r.nombre, code: 'IDENTIDAD_INVALIDA', origen: x.origen ?? x.log ?? null });
          continue;
        }
        archivos.push({
          identidad,
          instante: instanteAuditoria({ nombreCarpeta: r.nombre, resumen: r.resumen, entrada: x }) ?? r.instante,
          estadoRevision: x.estadoRevision ?? null,
          erroresUnicos: x.erroresUnicos ?? 0,
          ocurrencias: x.ocurrencias ?? 0,
          errores: x.errores ?? [],
        });
      }
    }
    auditorias.push({
      nombre: r.nombre,
      estado: r.resumen.estado ?? r.estado,
      instante: r.instante,
      totales: r.resumen.totales ?? null,
      archivos,
      incompletasSinErrores,
    });
  }
  return { auditorias, advertencias };
}

/** Catálogo de logs únicos y fechas disponibles. */
export function construirCatalogo({ auditorias }) {
  const logs = new Map();
  const anios = new Set();
  const meses = new Set();
  const dias = new Set();
  for (const a of auditorias) {
    anios.add(String(a.instante.anio));
    meses.add(a.instante.fecha.slice(0, 7));
    dias.add(a.instante.fecha);
    for (const x of a.archivos) {
      const id = x.identidad;
      const l = logs.get(id.clave) ?? {
        clave: id.clave,
        ruta: id.ruta,
        carpeta: id.carpeta,
        nombre: id.nombre,
        inferida: id.inferida,
        auditoriasConErrores: 0,
        ocurrenciasTotales: 0,
        primeraVez: x.instante.timestamp,
        ultimaVez: x.instante.timestamp,
      };
      l.auditoriasConErrores++;
      l.ocurrenciasTotales += x.ocurrencias;
      if (x.instante.timestamp < l.primeraVez) l.primeraVez = x.instante.timestamp;
      if (x.instante.timestamp > l.ultimaVez) {
        l.ultimaVez = x.instante.timestamp;
        l.ruta = id.ruta; // se muestra la grafía más reciente
        l.carpeta = id.carpeta;
        l.nombre = id.nombre;
      }
      logs.set(id.clave, l);
    }
  }
  const ordenar = (s) => [...s].sort();
  const lista = [...logs.values()].sort((a, b) => a.ruta.localeCompare(b.ruta));
  return {
    logs: lista,
    fechas: { anios: ordenar(anios), meses: ordenar(meses), dias: ordenar(dias) },
    rango: auditorias.length
      ? { desde: auditorias[0].instante.timestamp, hasta: auditorias.at(-1).instante.timestamp }
      : { desde: null, hasta: null },
  };
}

function sumarPatrones(destino, errores) {
  for (const e of errores) destino[e.patronId] = (destino[e.patronId] ?? 0) + (e.count ?? 0);
}

/** Punto de la serie para una auditoría. */
function punto(a, clave) {
  const base = { auditoria: a.nombre, estado: a.estado };
  if (clave === null) {
    const porPatron = {};
    for (const x of a.archivos) sumarPatrones(porPatron, x.errores);
    const t = a.totales ?? {};
    const archivosConErrores = t.archivosConErrores ?? a.archivos.length;
    return {
      ...base,
      timestamp: a.instante.timestamp,
      fecha: a.instante.fecha,
      erroresUnicos: t.erroresUnicos ?? a.archivos.reduce((s, x) => s + x.erroresUnicos, 0),
      ocurrencias: t.ocurrencias ?? a.archivos.reduce((s, x) => s + x.ocurrencias, 0),
      archivosConErrores,
      revisionesIncompletas: a.archivos.filter((x) => x.estadoRevision === 'incompleta').length + a.incompletasSinErrores,
      presente: archivosConErrores > 0,
      porPatron,
    };
  }
  const x = a.archivos.find((y) => y.identidad.clave === clave);
  if (x) {
    const porPatron = {};
    sumarPatrones(porPatron, x.errores);
    return {
      ...base,
      timestamp: x.instante.timestamp,
      fecha: x.instante.fecha,
      erroresUnicos: x.erroresUnicos,
      ocurrencias: x.ocurrencias,
      archivosConErrores: 1,
      estadoRevision: x.estadoRevision,
      revisionesIncompletas: x.estadoRevision === 'incompleta' ? 1 : 0,
      presente: true,
      porPatron,
    };
  }
  // Ausente: en una auditoría EXITOSA el log no tuvo errores (o no existía) → 0; en una FALLIDA, desconocido.
  const conocido = a.estado === 'EXITOSA';
  return {
    ...base,
    timestamp: a.instante.timestamp,
    fecha: a.instante.fecha,
    erroresUnicos: conocido ? 0 : null,
    ocurrencias: conocido ? 0 : null,
    archivosConErrores: conocido ? 0 : null,
    revisionesIncompletas: 0,
    presente: false,
    porPatron: {},
  };
}

function tendencia(serie) {
  const conValor = serie.filter((p) => p.ocurrencias !== null);
  if (conValor.length < 2) return null;
  const primero = conValor[0].ocurrencias;
  const ultimo = conValor.at(-1).ocurrencias;
  return ultimo > primero ? 'sube' : ultimo < primero ? 'baja' : 'estable';
}

/** Resuelve `log` del query a una clave del catálogo (`todos` → `null`). */
export function resolverClaveLog(log, catalogo) {
  if (log === undefined || log === null || log === '' || log === 'todos') return null;
  let clave;
  try {
    clave = normalizarRutaRelativa(String(log)).toLowerCase();
  } catch {
    clave = null;
  }
  if (!clave || !catalogo.logs.some((l) => l.clave === clave)) {
    throw new ApiError(404, 'LOG_NO_ENCONTRADO', `El log "${log}" no aparece en el histórico de este proyecto`);
  }
  return clave;
}

/** Serie, agregado y métricas para Proyecto + Log (o todos) + Período. */
export function consultarDashboard(historico, { log, periodo: periodoTexto } = {}) {
  const periodo = parsearPeriodo(periodoTexto);
  const catalogo = construirCatalogo(historico);
  const clave = resolverClaveLog(log, catalogo);
  const enRango = historico.auditorias.filter((a) => enPeriodo(a.instante.fecha, periodo));

  const serie = enRango.map((a) => punto(a, clave));

  const cubos = new Map();
  for (let i = 0; i < enRango.length; i++) {
    const b = bucketDe(enRango[i].instante, periodo.tipo);
    const c = cubos.get(b) ?? { bucket: b, auditorias: 0, ocurrencias: 0, erroresUnicos: 0, sinDatos: 0 };
    c.auditorias++;
    if (serie[i].ocurrencias === null) c.sinDatos++;
    else {
      c.ocurrencias += serie[i].ocurrencias;
      c.erroresUnicos += serie[i].erroresUnicos;
    }
    cubos.set(b, c);
  }

  const porPatron = {};
  const porCarpeta = new Map();
  const porLog = new Map();
  for (const a of enRango) {
    for (const x of a.archivos) {
      if (clave !== null && x.identidad.clave !== clave) continue;
      sumarPatrones(porPatron, x.errores);
      const kc = x.identidad.carpeta.toLowerCase();
      const c = porCarpeta.get(kc) ?? { carpeta: x.identidad.carpeta, ocurrencias: 0, erroresUnicos: 0 };
      c.ocurrencias += x.ocurrencias;
      c.erroresUnicos += x.erroresUnicos;
      porCarpeta.set(kc, c);
      const l = porLog.get(x.identidad.clave) ?? { clave: x.identidad.clave, ruta: x.identidad.ruta, ocurrencias: 0, auditorias: 0 };
      l.ocurrencias += x.ocurrencias;
      l.auditorias++;
      porLog.set(x.identidad.clave, l);
    }
  }

  const conValor = serie.filter((p) => p.ocurrencias !== null);
  const ocurrencias = conValor.reduce((s, p) => s + p.ocurrencias, 0);
  const desc = (a, b) => b.ocurrencias - a.ocurrencias;

  return {
    filtro: { log: clave ?? 'todos', periodo },
    serie,
    agregado: [...cubos.values()].sort((a, b) => a.bucket.localeCompare(b.bucket)),
    metricas: {
      auditorias: enRango.length,
      exitosas: enRango.filter((a) => a.estado === 'EXITOSA').length,
      fallidas: enRango.filter((a) => a.estado === 'FALLIDA').length,
      ocurrencias,
      erroresUnicos: conValor.reduce((s, p) => s + p.erroresUnicos, 0),
      promedioOcurrencias: conValor.length ? Math.round((ocurrencias / conValor.length) * 100) / 100 : null,
      porPatron: Object.entries(porPatron).map(([patronId, n]) => ({ patronId, ocurrencias: n })).sort(desc),
      porCarpeta: [...porCarpeta.values()].sort(desc),
      topLogs: [...porLog.values()].sort(desc).slice(0, MAX_TOP_LOGS),
      revisionesIncompletas: serie.reduce((s, p) => s + p.revisionesIncompletas, 0),
      primera: serie[0]?.timestamp ?? null,
      ultima: serie.at(-1)?.timestamp ?? null,
      tendencia: tendencia(serie),
    },
    advertencias: historico.advertencias,
  };
}
