// Límites del motor: tres campos numéricos con etiqueta visible, ayuda y error vinculado.
import { CAMPOS_MOTOR } from './borrador.js';

export function CamposMotor({ borrador, errores, bloqueado, alCambiar }) {
  return (
    <fieldset className="panel formulario__grupo" disabled={bloqueado}>
      <legend className="panel__cabecera panel__cabecera--seccion">Límites del motor</legend>
      <div className="formulario__fila">
        {CAMPOS_MOTOR.map((c) => {
          const error = errores[c.clave];
          const idAyuda = `ayuda-${c.clave}`;
          const idError = `error-${c.clave}`;
          return (
            <div key={c.clave} className="campo formulario__campo">
              <label className="campo__etiqueta" htmlFor={`cfg-${c.clave}`}>
                {c.etiqueta}
              </label>
              <input
                id={`cfg-${c.clave}`}
                className="entrada entrada--numero"
                type="number"
                inputMode={c.entero ? 'numeric' : 'decimal'}
                step={c.entero ? 1 : 'any'}
                min={c.minExclusivo ? undefined : c.min}
                max={c.max}
                value={borrador[c.clave]}
                aria-invalid={error ? 'true' : undefined}
                aria-describedby={error ? `${idAyuda} ${idError}` : idAyuda}
                onChange={(e) => alCambiar(c.clave, e.target.value)}
              />
              <span id={idAyuda} className="pista">
                {c.ayuda}
              </span>
              {error && (
                <span id={idError} className="campo__error">
                  {error}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}
