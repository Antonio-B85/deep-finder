// Barras horizontales (CSS) para rankings: patrones, carpetas, logs y cubos del agregado.
import { numero } from '../../utilidades/formato.js';

/**
 * @param {{ titulo: string, items: Array<{ clave: string, etiqueta: string, valor: number, detalle?: string }>, vacio: string, testId?: string }} p
 */
export function BarrasRanking({ titulo, items, vacio, testId, unidad = 'ocurrencias' }) {
  const maximo = Math.max(0, ...items.map((i) => i.valor || 0));
  return (
    <section className="panel ranking" aria-label={titulo} data-testid={testId}>
      <h2 className="panel__cabecera">{titulo}</h2>
      {items.length === 0 ? (
        <p className="pista">{vacio}</p>
      ) : (
        <ol className="ranking__lista">
          {items.map((i) => (
            <li key={i.clave} className="ranking__item">
              <div className="ranking__texto">
                <span className="ranking__etiqueta" title={i.etiqueta}>
                  {i.etiqueta}
                </span>
                <span className="ranking__valor">
                  {numero(i.valor)} {unidad}
                  {i.detalle ? ` · ${i.detalle}` : ''}
                </span>
              </div>
              <span className="ranking__pista" aria-hidden="true">
                <span className="ranking__barra" style={{ width: `${maximo > 0 && i.valor > 0 ? Math.max(2, (i.valor / maximo) * 100) : 0}%` }} />
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
