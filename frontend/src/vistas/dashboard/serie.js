// Geometría del gráfico de evolución (funciones puras). Respeta la semántica del Módulo 3:
//   - `ocurrencias: 0`    → valor real (auditoría EXITOSA en la que el log no tuvo hallazgos): punto en la base.
//   - `ocurrencias: null` → sin datos (auditoría FALLIDA): hueco en la línea, sin interpolar.

/** Texto de un valor de la serie: null → 'Sin datos'. */
export const textoValor = (v) => (v === null || v === undefined ? 'Sin datos' : Number(v).toLocaleString('es-ES'));

/** Máximo "redondo" del eje Y (1, 2, 5 × 10^n) para que la rejilla sea legible. */
export function maximoEje(maximo) {
  if (!(maximo > 0)) return 1;
  const potencia = 10 ** Math.floor(Math.log10(maximo));
  for (const m of [1, 2, 5, 10]) if (m * potencia >= maximo) return m * potencia;
  return 10 * potencia;
}

/**
 * Puntos y segmentos del gráfico.
 * @param {Array<{ ocurrencias: number|null, auditoria: string, timestamp: string, presente?: boolean }>} serie
 * @param {{ ancho: number, alto: number, margen: { arriba: number, derecha: number, abajo: number, izquierda: number } }} caja
 */
export function puntosGrafico(serie, { ancho, alto, margen }) {
  const lista = serie ?? [];
  const valores = lista.map((p) => p.ocurrencias).filter((v) => v !== null && v !== undefined);
  const tope = maximoEje(valores.length ? Math.max(...valores) : 0);
  const anchoUtil = ancho - margen.izquierda - margen.derecha;
  const altoUtil = alto - margen.arriba - margen.abajo;
  const paso = lista.length > 1 ? anchoUtil / (lista.length - 1) : 0;
  const base = margen.arriba + altoUtil;

  const puntos = lista.map((p, i) => {
    const x = margen.izquierda + (lista.length > 1 ? i * paso : anchoUtil / 2);
    const sinDatos = p.ocurrencias === null || p.ocurrencias === undefined;
    const y = sinDatos ? null : base - (p.ocurrencias / tope) * altoUtil;
    return { ...p, indice: i, x, y, sinDatos };
  });

  // Segmentos continuos: un punto sin datos corta la línea (nunca se une por encima del hueco).
  const segmentos = [];
  let actual = [];
  for (const p of puntos) {
    if (p.sinDatos) {
      if (actual.length) segmentos.push(actual);
      actual = [];
    } else {
      actual.push(p);
    }
  }
  if (actual.length) segmentos.push(actual);

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({ valor: Math.round(tope * f * 100) / 100, y: base - f * altoUtil }));
  return { puntos, segmentos, tope, ticks, base };
}

/** Etiqueta de un cubo de `agregado` según su forma: AAAA-MM-DDTHH → 'DD/MM HH:00', AAAA-MM-DD → 'DD/MM/AAAA', AAAA-MM → 'MM/AAAA'. */
export function etiquetaBucket(bucket) {
  const b = String(bucket ?? '');
  let m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2})$/.exec(b);
  if (m) return `${m[3]}/${m[2]} ${m[4]}:00`;
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(b);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  m = /^(\d{4})-(\d{2})$/.exec(b);
  if (m) return `${m[2]}/${m[1]}`;
  return b;
}

/** Unidad de agrupación del agregado según el tipo de período (misma regla que `bucketDe` del Módulo 3). */
export function unidadAgregado(tipoPeriodo) {
  if (tipoPeriodo === 'dia') return 'por hora';
  if (tipoPeriodo === 'mes') return 'por día';
  return 'por mes';
}

/** Texto de la tendencia del Módulo 3 ('sube' | 'baja' | 'estable' | null). */
export function textoTendencia(t) {
  if (t === 'sube') return { simbolo: '↑', texto: 'Sube' };
  if (t === 'baja') return { simbolo: '↓', texto: 'Baja' };
  if (t === 'estable') return { simbolo: '→', texto: 'Estable' };
  return { simbolo: '·', texto: 'Sin datos suficientes' };
}
