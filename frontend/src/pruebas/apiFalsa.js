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
