// Parámetros informativos de solo lectura (lista blanca de soloLecturaVisible). Nunca se editan ni se envían.
import { soloLecturaVisible } from './borrador.js';

export function ParametrosSoloLectura({ soloLectura }) {
  const v = soloLecturaVisible(soloLectura);
  return (
    <fieldset className="panel formulario__grupo formulario__grupo--lectura" disabled data-testid="solo-lectura">
      <legend className="panel__cabecera panel__cabecera--seccion">Parámetros de solo lectura</legend>
      <p className="pista">Se cambian editando el archivo de configuración; desde aquí solo se consultan.</p>
      <div className="formulario__fila">
        <div className="campo formulario__campo">
          <span className="campo__etiqueta" id="cfg-excluidas-etiqueta">
            Carpetas excluidas · Solo lectura
          </span>
          {v.carpetasExcluidas.length ? (
            <ul className="chips chips--lectura" aria-labelledby="cfg-excluidas-etiqueta">
              {v.carpetasExcluidas.map((c) => (
                <li key={c} className="chip chip--lectura">
                  <span className="chip__texto">{c}</span>
                </li>
              ))}
            </ul>
          ) : (
            <span className="pista">Ninguna</span>
          )}
        </div>
        <div className="campo formulario__campo">
          <label className="interruptor interruptor--lectura">
            <input type="checkbox" checked={v.aceptarLogsRotados === true} disabled readOnly />
            <span>Aceptar logs rotados ·{v.aceptarLogsRotados === null ? 'Sin dato' : v.aceptarLogsRotados ? 'Sí' : 'No'} · Solo lectura</span>
          </label>
        </div>
      </div>
    </fieldset>
  );
}
