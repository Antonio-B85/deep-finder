// Gestor de tareas largas con un único slot global (docs/plan-modulo-3.md §3.B).
import crypto from 'node:crypto';
import { ApiError } from '../errores.js';

function describirError(e) {
  return { code: e?.code ?? 'ERROR_TAREA', mensaje: e?.message ?? String(e) };
}

export class GestorTareas {
  #activa = null;
  #historial = [];
  #promesa = null;

  constructor({ maxHistorial = 50, reloj = () => new Date() } = {}) {
    this.maxHistorial = maxHistorial;
    this.reloj = reloj;
  }

  /** Vista serializable de una tarea. */
  #vista(t) {
    if (!t) return null;
    const fin = t.fin ?? this.reloj();
    return {
      id: t.id,
      tipo: t.tipo,
      estado: t.estado,
      fase: t.fase,
      inicio: t.inicio.toISOString(),
      fin: t.fin ? t.fin.toISOString() : null,
      transcurridoMs: Math.max(0, fin.getTime() - t.inicio.getTime()),
      parametros: t.parametros,
      resultado: t.resultado,
      error: t.error,
    };
  }

  get activa() {
    return this.#vista(this.#activa);
  }

  obtener(id) {
    if (this.#activa?.id === id) return this.#vista(this.#activa);
    return this.#vista(this.#historial.find((t) => t.id === id));
  }

  listar() {
    return [this.#activa, ...this.#historial].filter(Boolean).map((t) => this.#vista(t));
  }

  /** Espera a que termine la tarea activa (si hay). Nunca rechaza. */
  esperarActiva() {
    return this.#promesa ?? Promise.resolve();
  }

  /**
   * Reserva el slot de forma síncrona y lanza `ejecutar` en segundo plano.
   * @param {{ tipo: string, parametros: object, fase?: string, ejecutar: () => Promise<object> }} o
   * @returns la tarea recién creada
   * @throws ApiError 409 TAREA_EN_CURSO si ya hay una tarea activa
   */
  iniciar({ tipo, parametros, fase = 'ejecutando', ejecutar }) {
    if (this.#activa) {
      throw new ApiError(409, 'TAREA_EN_CURSO', 'Ya hay una tarea en curso; espera a que termine', {
        tareaActiva: this.activa,
      });
    }
    const tarea = {
      id: crypto.randomUUID(),
      tipo,
      estado: 'ejecutando',
      fase,
      inicio: this.reloj(),
      fin: null,
      parametros,
      resultado: null,
      error: null,
    };
    this.#activa = tarea;

    this.#promesa = Promise.resolve()
      .then(ejecutar)
      .then(
        (resultado) => {
          tarea.resultado = resultado ?? null;
          tarea.estado = 'completada';
        },
        (e) => {
          tarea.error = describirError(e);
          tarea.estado = 'fallida';
        },
      )
      .finally(() => {
        tarea.fin = this.reloj();
        tarea.fase = 'terminada';
        this.#historial.unshift(tarea);
        this.#historial.length = Math.min(this.#historial.length, this.maxHistorial);
        this.#activa = null;
        this.#promesa = null;
      });
    return this.#vista(tarea);
  }
}
