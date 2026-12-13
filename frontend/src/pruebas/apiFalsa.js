// API falsa para las pruebas de componentes (sustituye fetch). No contiene pruebas.
import { vi } from 'vitest';

const respuesta = (status, cuerpo) =>
  new Response(cuerpo === undefined ? '' : JSON.stringify(cuerpo), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

export const errorApi = (status, code, mensaje = code, detalle) => [status, { error: { code, mensaje, ...(detalle ? { detalle } : {}) } }];

/** Error de red (fetch rechaza). */
export const SIN_RED = Symbol('sin-red');

/**
 * @param {(p: { metodo: string, ruta: string, pathname: string, query: URLSearchParams, cuerpo: any }) =>
 *   [number, any] | typeof SIN_RED | Promise<...>} manejador
 */
export function instalarApiFalsa(manejador) {
  const llamadas = [];
  const fetchFalso = vi.fn(async (url, init = {}) => {
    const u = new URL(url);
    const metodo = init.method ?? 'GET';
    const cuerpo = init.body ? JSON.parse(init.body) : undefined;
    const p = { metodo, ruta: u.pathname + u.search, pathname: decodeURIComponent(u.pathname), query: u.searchParams, cuerpo };
    llamadas.push(p);
    const r = await manejador(p);
    if (r === SIN_RED) throw new TypeError('fetch failed');
    if (!r) return respuesta(404, { error: { code: 'RUTA_NO_EXISTE', mensaje: `Sin manejador: ${metodo} ${u.pathname}` } });
    return respuesta(r[0], r[1]);
  });
  vi.stubGlobal('fetch', fetchFalso);
  return { llamadas, fetch: fetchFalso };
}

/** Tarea con la forma del Módulo 3. */
export function tarea(extra = {}) {
  return {
    id: 'tarea-0001-aaaa',
    tipo: 'auditoria',
    estado: 'ejecutando',
    fase: 'escaneando',
    inicio: '2026-12-12T14:30:05.000Z',
    fin: null,
    transcurridoMs: 0,
    parametros: { rutaAplicativo: 'C:\\apps\\demo', proyecto: 'demo' },
    resultado: null,
    error: null,
    ...extra,
  };
}

/** Catálogo con la forma de GET /proyectos/:p/dashboard/catalogo. */
export function catalogoDashboard(extra = {}) {
  return {
    logs: [
      { clave: 'client/src/components/app-test.log', ruta: 'client/src/components/app-test.log', carpeta: 'client/src/components', nombre: 'app-test.log', inferida: false, auditoriasConErrores: 2, ocurrenciasTotales: 5, primeraVez: '2025-12-31T23:59:59', ultimaVez: '2026-03-04T18:30:00' },
      { clave: 'server/jobs/app-estres.log', ruta: 'server/jobs/app-estres.log', carpeta: 'server/jobs', nombre: 'app-estres.log', inferida: false, auditoriasConErrores: 2, ocurrenciasTotales: 4, primeraVez: '2026-02-02T09:15:00', ultimaVez: '2026-03-04T08:00:00' },
    ],
    fechas: { anios: ['2025', '2026'], meses: ['2025-12', '2026-02', '2026-03'], dias: ['2025-12-31', '2026-02-02', '2026-03-04'] },
    rango: { desde: '2025-12-31T23:59:59', hasta: '2026-03-04T18:30:00' },
    ...extra,
  };
}

/** Punto de la serie del dashboard. */
export const puntoSerie = (auditoria, timestamp, ocurrencias, extra = {}) => ({
  auditoria,
  estado: auditoria.includes('FALLIDA') ? 'FALLIDA' : 'EXITOSA',
  timestamp,
  fecha: timestamp.slice(0, 10),
  erroresUnicos: ocurrencias === null ? null : Math.min(ocurrencias, 1),
  ocurrencias,
  archivosConErrores: ocurrencias === null ? null : ocurrencias > 0 ? 1 : 0,
  revisionesIncompletas: 0,
  presente: Boolean(ocurrencias),
  porPatron: {},
  ...extra,
});

/** Respuesta con la forma de GET /proyectos/:p/dashboard. */
export function respuestaDashboard({ log = 'todos', periodo = 'historico', serie = [], metricas = {}, agregado = [], advertencias = [] } = {}) {
  const conValor = serie.filter((p) => p.ocurrencias !== null);
  const ocurrencias = conValor.reduce((s, p) => s + p.ocurrencias, 0);
  return {
    filtro: { log, periodo: { tipo: 'historico', valor: periodo, desde: null, hasta: null } },
    serie,
    agregado,
    metricas: {
      auditorias: serie.length,
      exitosas: serie.filter((p) => p.estado === 'EXITOSA').length,
      fallidas: serie.filter((p) => p.estado === 'FALLIDA').length,
      ocurrencias,
      erroresUnicos: conValor.reduce((s, p) => s + p.erroresUnicos, 0),
      promedioOcurrencias: conValor.length ? Math.round((ocurrencias / conValor.length) * 100) / 100 : null,
      porPatron: [],
      porCarpeta: [],
      topLogs: [],
      revisionesIncompletas: 0,
      primera: serie[0]?.timestamp ?? null,
      ultima: serie.at(-1)?.timestamp ?? null,
      tendencia: null,
      ...metricas,
    },
    advertencias,
  };
}

/** Configuración con la forma de GET /api/config (incluye una sección interna que la UI no debe mostrar). */
export function configuracionFalsa(editable = {}) {
  return {
    editable: {
      tamanoMaximoArchivoMB: 50,
      lineasContextoPrevio: 5,
      maxLineasBloque: 50,
      extensionesValidas: ['.log', '.txt'],
      patrones: [
        { id: 'ERROR', regex: '\\bERROR\\b', flags: '', activo: true },
        { id: 'FATAL', regex: '\\bFATAL\\b', flags: '', activo: true },
      ],
      ...editable,
    },
    soloLectura: {
      carpetasExcluidas: ['node_modules', '.git'],
      aceptarLogsRotados: true,
      claude: { comando: 'C:\\ruta\\interna\\claude-wsl.cmd', modelo: 'modelo-secreto', timeoutSegundos: 300 },
    },
  };
}

/** Detalle de auditoría con la forma de GET /proyectos/:p/auditorias/:a. */
export function detalle({ proyecto = 'demo', nombre, timestamp, carpetas }) {
  return {
    auditoria: { proyecto, nombre, estado: 'EXITOSA', timestamp, fechaISO: timestamp?.slice(0, 10) ?? null, totales: {} },
    carpetas: carpetas.map((c) => {
      const archivos = (c.archivos ?? ['app.log']).map((origenNombre) => {
        const origen = c.ruta ? `${c.ruta}\\${origenNombre}` : origenNombre;
        const base = origenNombre.replace(/\.[^.]+$/, '');
        return {
          origen,
          identidad: origen.replaceAll('\\', '/'),
          clave: origen.replaceAll('\\', '/').toLowerCase(),
          log: `${c.ruta ? `${c.ruta}\\` : ''}${base}_143005_12122026_revision_exitosa.log`,
          estadoRevision: 'exitosa',
          erroresUnicos: 2,
          ocurrencias: 3,
          errores: [{ patronId: 'ERROR', count: 2, lineasOcurrencia: [3, 9] }],
        };
      });
      return {
        rutaRelativa: c.ruta,
        rutaNormalizada: c.ruta.split('\\').filter(Boolean).join('/'),
        carpetaReplicada: c.ruta,
        claude: { estado: c.estado ?? 'pendiente', html: c.html ?? null, historial: [] },
        archivos,
        totales: { archivos: archivos.length, erroresUnicos: archivos.length * 2, ocurrencias: archivos.length * 3 },
      };
    }),
  };
}
