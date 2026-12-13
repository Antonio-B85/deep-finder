// Evolución temporal de las ocurrencias por auditoría (SVG en línea, sin librerías ni recursos externos).
// 0 = valor real (punto en la base); null = sin datos (auditoría FALLIDA): hueco marcado, nunca interpolado.
import { fechaHora } from '../../utilidades/formato.js';
import { puntosGrafico, textoValor } from './serie.js';

const CAJA = { ancho: 640, alto: 220, margen: { arriba: 16, derecha: 16, abajo: 32, izquierda: 48 } };
const MAX_ETIQUETAS_X = 8;

const fechaCorta = (ts) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(ts ?? ''));
  return m ? `${m[3]}/${m[2]}/${m[1].slice(2)}` : '';
};

export function GraficoEvolucion({ serie, logSeleccionado }) {
  const { puntos, segmentos, ticks, base } = puntosGrafico(serie, CAJA);
  const conDatos = puntos.filter((p) => !p.sinDatos).length;
  const sinDatos = puntos.length - conDatos;
  const cadaN = Math.max(1, Math.ceil(puntos.length / MAX_ETIQUETAS_X));
  const descripcion = `Ocurrencias por auditoría${logSeleccionado ? ` del log ${logSeleccionado}` : ''}: ${puntos.length} auditorías, ${sinDatos} sin datos.`;

  return (
    <section className="panel grafico" aria-labelledby="titulo-evolucion" data-testid="grafico-evolucion">
      <h2 id="titulo-evolucion" className="panel__cabecera">
        Evolución de ocurrencias
      </h2>
      {puntos.length === 0 ? (
        <p className="pista">No hay auditorías en este período.</p>
      ) : (
        <>
          <svg className="grafico__svg" viewBox={`0 0 ${CAJA.ancho} ${CAJA.alto}`} role="img" aria-label={descripcion}>
            <defs>
              <pattern id="rayado-sin-datos" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <line x1="0" y1="0" x2="0" y2="6" className="grafico__rayado" />
              </pattern>
            </defs>
            {ticks.map((t) => (
              <g key={t.y}>
                <line className="grafico__rejilla" x1={CAJA.margen.izquierda} x2={CAJA.ancho - CAJA.margen.derecha} y1={t.y} y2={t.y} />
                <text className="grafico__eje" x={CAJA.margen.izquierda - 6} y={t.y + 4} textAnchor="end">
                  {t.valor}
                </text>
              </g>
            ))}
            {puntos
              .filter((p) => p.sinDatos)
              .map((p) => (
                <g key={`sd-${p.indice}`} data-testid="marca-sin-datos">
                  <rect className="grafico__sin-datos" x={p.x - 6} y={CAJA.margen.arriba} width={12} height={base - CAJA.margen.arriba} fill="url(#rayado-sin-datos)">
                    <title>{`${fechaHora(p.timestamp)} · ${p.auditoria}: Sin datos (auditoría ${p.estado ?? 'FALLIDA'})`}</title>
                  </rect>
                </g>
              ))}
            {segmentos.map((s) =>
              s.length > 1 ? (
                <polyline key={`l-${s[0].indice}`} className="grafico__linea" points={s.map((p) => `${p.x},${p.y}`).join(' ')} />
              ) : null,
            )}
            {puntos
              .filter((p) => !p.sinDatos)
              .map((p) => (
                <circle key={`p-${p.indice}`} className={`grafico__punto${p.ocurrencias === 0 ? ' grafico__punto--cero' : ''}`} cx={p.x} cy={p.y} r={4}>
                  <title>{`${fechaHora(p.timestamp)} · ${p.auditoria}: ${textoValor(p.ocurrencias)} ocurrencias`}</title>
                </circle>
              ))}
            {puntos.map((p) =>
              p.indice % cadaN === 0 || p.indice === puntos.length - 1 ? (
                <text key={`x-${p.indice}`} className="grafico__eje" x={p.x} y={CAJA.alto - 10} textAnchor="middle">
                  {fechaCorta(p.timestamp)}
                </text>
              ) : null,
            )}
          </svg>
          <p className="grafico__leyenda">
            <span className="grafico__muestra grafico__muestra--linea" aria-hidden="true" /> Ocurrencias
            <span className="grafico__muestra grafico__muestra--sin-datos" aria-hidden="true" /> Sin datos (auditoría fallida, no se interpola)
          </p>
          <details className="grafico__tabla" open>
            <summary>Tabla de la serie ({puntos.length} auditorías)</summary>
            <div className="tabla__contenedor">
              <table className="tabla" data-testid="tabla-serie">
                <thead>
                  <tr>
                    <th scope="col">Fecha</th>
                    <th scope="col">Auditoría</th>
                    <th scope="col">Estado</th>
                    <th scope="col" className="tabla__num">
                      Ocurrencias
                    </th>
                    <th scope="col" className="tabla__num">
                      Errores únicos
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {puntos.map((p) => (
                    <tr key={p.indice} className={p.sinDatos ? 'tabla__fila--sin-datos' : undefined}>
                      <td>{fechaHora(p.timestamp)}</td>
                      <td className="tabla__recorte" title={p.auditoria}>
                        {p.auditoria}
                      </td>
                      <td>{p.estado === 'FALLIDA' ? 'Fallida' : 'Exitosa'}</td>
                      <td className="tabla__num">{textoValor(p.ocurrencias)}</td>
                      <td className="tabla__num">{textoValor(p.erroresUnicos)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}
