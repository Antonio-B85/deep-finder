// Normalización básica para agrupar ocurrencias del mismo error (count).

export const MAX_LINEAS_OCURRENCIA = 50;

const MESES = '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)';
const REEMPLAZOS = [
  // 2026-12-07T14:30:05.123Z / 2026-12-07 14:30:05,123 +01:00
  [/\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:[.,]\d+)?(?:Z|\s?[+-]\d{2}:?\d{2})?/g, '<FECHA>'],
  // 07/Dec/2026:14:30:05 +0000 (Apache)
  [new RegExp(`\\d{1,2}/${MESES}/\\d{4}(?::\\d{2}:\\d{2}:\\d{2})?(?:\\s[+-]\\d{4})?`, 'g'), '<FECHA>'],
  // Dec  7 14:30:05 (syslog)
  [new RegExp(`\\b${MESES}\\s+\\d{1,2}\\s+\\d{2}:\\d{2}:\\d{2}`, 'g'), '<FECHA>'],
  [/\b\d{1,4}[/-]\d{1,2}[/-]\d{1,4}\b/g, '<FECHA>'],
  [/\b\d{1,2}:\d{2}:\d{2}(?:[.,]\d+)?\b/g, '<HORA>'],
  [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '<UUID>'],
  [/\b0x[0-9a-f]+\b/gi, '<HEX>'],
  [/\b(?=[0-9a-f]*\d)[0-9a-f]{16,}\b/gi, '<HEX>'],
  [/\d+/g, '<N>'],
  [/\s+/g, ' '],
];

export function normalizarLinea(linea) {
  let s = linea;
  for (const [re, reemplazo] of REEMPLAZOS) s = s.replace(re, reemplazo);
  return s.trim();
}

export function firmaError(patronId, lineaDisparadora) {
  return `${patronId}|${normalizarLinea(lineaDisparadora)}`;
}

/** Agrupa bloques por firma. Nunca descarta errores únicos (count: 1). */
export class AgrupadorErrores {
  #mapa = new Map();

  agregar(bloque) {
    const disparadora = bloque.lineas[bloque.indiceDisparadora].texto;
    const firma = firmaError(bloque.patronId, disparadora);
    let error = this.#mapa.get(firma);
    if (!error) {
      error = { firma, patronId: bloque.patronId, count: 0, primerBloque: bloque, lineasOcurrencia: [] };
      this.#mapa.set(firma, error);
    }
    error.count++;
    if (error.lineasOcurrencia.length < MAX_LINEAS_OCURRENCIA) error.lineasOcurrencia.push(bloque.lineaInicio);
  }

  /** Errores únicos en orden de primera aparición. */
  resultados() {
    return [...this.#mapa.values()];
  }
}
