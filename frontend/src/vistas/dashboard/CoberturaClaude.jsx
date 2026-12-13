// Cobertura del análisis con Claude: carpetas con informe MEJORA_*.html COMPLETA frente al resto.
import { Insignia } from '../../componentes/Insignia.jsx';
import { numero } from '../../utilidades/formato.js';
import { ESTADOS_CARPETA } from '../auditoria/estadosCarpeta.js';
import { porcentajeCobertura, textoPorcentaje } from './cobertura.js';

const ORDEN = ['completado', 'procesando', 'fallido', 'pendiente'];

export function CoberturaClaude({ conteo, cargando, error, omitidas = [], consideradas = 0 }) {
  const pct = porcentajeCobertura(conteo);
  const c = conteo ?? { completado: 0, procesando: 0, fallido: 0, pendiente: 0, total: 0 };
  return (
    <section className="panel cobertura" aria-labelledby="titulo-cobertura" data-testid="cobertura" aria-busy={cargando ? 'true' : undefined}>
      <h2 id="titulo-cobertura" className="panel__cabecera">
        Cobertura del análisis con Claude
      </h2>
      {error ? (
        <div className="alerta" role="alert">
          No se pudo calcular la cobertura ({error.code}): {error.mensaje ?? error.message}
        </div>
      ) : (
        <>
          <p className="cobertura__resumen" data-testid="cobertura-resumen">
            <span className="cobertura__cifra">
              {numero(c.completado)}/{numero(c.total)}
            </span>{' '}
            carpetas con informe completo · <span data-testid="cobertura-porcentaje">{textoPorcentaje(pct)}</span>
            {cargando && <span className="pista"> · calculando…</span>}
          </p>
          <div
            className="cobertura__barra"
            role="progressbar"
            aria-label="Porcentaje de carpetas con informe completo"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct ?? 0}
            aria-valuetext={textoPorcentaje(pct)}
          >
            <span className="cobertura__relleno" style={{ width: `${pct ?? 0}%` }} />
          </div>
          <ul className="cobertura__estados">
            {ORDEN.map((estado) => (
              <li key={estado} className={`cobertura__estado ${ESTADOS_CARPETA[estado].clase}`} data-testid={`cobertura-${estado}`}>
                <Insignia clase={ESTADOS_CARPETA[estado].clase} pulso={estado === 'procesando' && c.procesando > 0}>
                  {ESTADOS_CARPETA[estado].etiqueta}
                </Insignia>
                <span className="cobertura__numero">{numero(c[estado])}</span>
              </li>
            ))}
          </ul>
          <p className="pista">
            Unidad: carpeta con errores de cada auditoría finalizada del período ({numero(consideradas)} auditorías); un informe por carpeta.
          </p>
          {omitidas.length > 0 && (
            <p className="pista pista--aviso">
              {omitidas.length} auditorías no se pudieron leer y no cuentan: {omitidas.map((o) => o.auditoria).join(', ')}.
            </p>
          )}
        </>
      )}
    </section>
  );
}
