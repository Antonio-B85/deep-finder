// Máquina de estados línea a línea que arma bloques de error con contexto y stack trace.

// Líneas que continúan un stack trace abierto.
const CONTINUACIONES = [
  /^\s+\S/, // línea con sangría (frames Java/.NET/Python, código en Traceback)
  /^\s*at\s/, // frame "at ..."
  /^\s*File "/, // frame Python
  /^\s*Caused by:/, // causa encadenada Java
  /^\s*Suppressed:/,
  /^\s*\.\.\.\s*\d+\s+more\b/, // "... 12 more"
];
const INICIO_TRACEBACK = /^Traceback \(most recent call last\)/;
// Última línea de un Traceback de Python: "ZeroDivisionError: division by zero"
const FIN_TRACEBACK = /^[A-Za-z_][\w.]*(?::|$)/;

const esContinuacion = (linea) => CONTINUACIONES.some((re) => re.test(linea));

/**
 * Uso: `procesarLinea(texto, numero)` por cada línea y `finalizar()` al terminar.
 * Cada bloque cerrado se entrega a `onBloque({ patronId, lineaInicio, indiceDisparadora, lineas, truncado })`,
 * donde `lineas` es `[{ numero, texto }]` (contexto previo + disparadora + continuación).
 */
export class ExtractorBloques {
  #patrones;
  #contexto;
  #max;
  #onBloque;
  #previas = [];
  #bloque = null;

  constructor({ patrones, lineasContextoPrevio, maxLineasBloque, onBloque }) {
    this.#patrones = patrones;
    this.#contexto = lineasContextoPrevio;
    this.#max = maxLineasBloque;
    this.#onBloque = onBloque;
  }

  procesarLinea(texto, numero) {
    const bloque = this.#bloque;
    if (bloque) {
      if (esContinuacion(texto)) {
        this.#agregar(bloque, texto, numero);
        this.#recordar(texto, numero);
        return;
      }
      if (bloque.esTraceback && FIN_TRACEBACK.test(texto)) {
        this.#agregar(bloque, texto, numero);
        this.#cerrar();
        this.#recordar(texto, numero);
        return;
      }
      this.#cerrar();
    }

    const patron = this.#patrones.find((p) => p.re.test(texto));
    if (patron) {
      const contextoPermitido = Math.min(this.#contexto, this.#max - 1);
      const contexto = contextoPermitido > 0 ? this.#previas.slice(-contextoPermitido) : [];
      this.#bloque = {
        patronId: patron.id,
        lineaInicio: numero,
        indiceDisparadora: contexto.length,
        lineas: [...contexto, { numero, texto }],
        truncado: false,
        esTraceback: INICIO_TRACEBACK.test(texto),
      };
    }
    this.#recordar(texto, numero);
  }

  finalizar() {
    if (this.#bloque) this.#cerrar();
  }

  #agregar(bloque, texto, numero) {
    // Al superar el límite se sigue consumiendo el stack trace (sin guardarlo)
    // para que sus líneas no abran bloques nuevos.
    if (bloque.lineas.length < this.#max) bloque.lineas.push({ numero, texto });
    else bloque.truncado = true;
  }

  #cerrar() {
    const { esTraceback, ...bloque } = this.#bloque;
    this.#bloque = null;
    this.#onBloque(bloque);
  }

  #recordar(texto, numero) {
    if (this.#contexto === 0) return;
    this.#previas.push({ numero, texto });
    if (this.#previas.length > this.#contexto) this.#previas.shift();
  }
}
