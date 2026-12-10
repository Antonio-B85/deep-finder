// Router mínimo: método + patrón ('/api/proyectos/:proyecto', '/api/reportes/:p/:a/*resto').
import { ApiError } from '../errores.js';

function compilar(patron) {
  return patron
    .split('/')
    .filter(Boolean)
    .map((s) => {
      if (s.startsWith(':')) return { tipo: 'param', nombre: s.slice(1) };
      if (s.startsWith('*')) return { tipo: 'resto', nombre: s.slice(1) };
      return { tipo: 'fijo', valor: s };
    });
}

/** Separa la ruta cruda (sin normalizar `..`) en segmentos decodificados una sola vez. */
export function segmentosDeRuta(rutaCruda) {
  try {
    return rutaCruda
      .split('/')
      .filter(Boolean)
      .map((s) => decodeURIComponent(s));
  } catch {
    throw new ApiError(400, 'RUTA_INVALIDA', 'La URL contiene una codificación inválida');
  }
}

function coincidir(compilado, segmentos) {
  const params = {};
  for (let i = 0; i < compilado.length; i++) {
    const p = compilado[i];
    if (p.tipo === 'resto') {
      if (i >= segmentos.length) return null;
      params[p.nombre] = segmentos.slice(i).join('/');
      return params;
    }
    if (i >= segmentos.length) return null;
    if (p.tipo === 'fijo' && p.valor !== segmentos[i]) return null;
    if (p.tipo === 'param') params[p.nombre] = segmentos[i];
  }
  return compilado.length === segmentos.length ? params : null;
}

export class Router {
  #rutas = [];

  agregar(metodo, patron, manejador) {
    this.#rutas.push({ metodo, compilado: compilar(patron), manejador });
    return this;
  }

  /**
   * @returns {{ manejador, params } | { permitidos: string[] } | null}
   *   `permitidos` cuando la ruta existe con otros métodos (→ 405).
   */
  resolver(metodo, segmentos) {
    const permitidos = new Set();
    for (const r of this.#rutas) {
      const params = coincidir(r.compilado, segmentos);
      if (!params) continue;
      if (r.metodo === metodo) return { manejador: r.manejador, params };
      permitidos.add(r.metodo);
    }
    return permitidos.size ? { permitidos: [...permitidos] } : null;
  }
}
