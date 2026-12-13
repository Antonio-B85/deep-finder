// Extensiones válidas: lista de etiquetas con «Quitar» y campo para añadir (normaliza log → .log).
import { useState } from 'react';
import { errorExtension, normalizarExtension } from './borrador.js';

export function EditorExtensiones({ extensiones, error, bloqueado, alCambiar }) {
  const [nueva, setNueva] = useState('');
  const [errorNueva, setErrorNueva] = useState(null);

  function anadir(e) {
    e.preventDefault();
    const fallo = errorExtension(nueva, extensiones);
    if (fallo) {
      setErrorNueva(fallo);
      return;
    }
    alCambiar([...extensiones, normalizarExtension(nueva)]);
    setNueva('');
    setErrorNueva(null);
  }

  return (
    <fieldset className="panel formulario__grupo" disabled={bloqueado}>
      <legend className="panel__cabecera panel__cabecera--seccion">Extensiones válidas</legend>
      <p className="pista">Solo se revisan los archivos con estas extensiones. Debe quedar al menos una.</p>
      <ul className="chips" aria-label="Extensiones configuradas">
        {extensiones.map((ext) => (
          <li key={ext} className="chip">
            <span className="chip__texto">{ext}</span>
            <button
              type="button"
              className="chip__quitar"
              aria-label={`Quitar ${ext}`}
              title={`Quitar ${ext}`}
              disabled={bloqueado || extensiones.length === 1}
              onClick={() => alCambiar(extensiones.filter((x) => x !== ext))}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      {error && <span className="campo__error">{error}</span>}
      <form className="campo__fila" onSubmit={anadir} noValidate>
        <label className="solo-lectores" htmlFor="cfg-nueva-extension">
          Nueva extensión
        </label>
        <input
          id="cfg-nueva-extension"
          className="entrada entrada--corta"
          placeholder=".txt"
          value={nueva}
          aria-invalid={errorNueva ? 'true' : undefined}
          aria-describedby={errorNueva ? 'error-nueva-extension' : undefined}
          onChange={(e) => {
            setNueva(e.target.value);
            setErrorNueva(null);
          }}
        />
        <button type="submit" className="boton" disabled={bloqueado || !nueva.trim()}>
          Añadir extensión
        </button>
      </form>
      {errorNueva && (
        <span id="error-nueva-extension" className="campo__error">
          {errorNueva}
        </span>
      )}
    </fieldset>
  );
}
