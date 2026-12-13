// Patrones de error: activar/desactivar, editar id/regex/flags, añadir y eliminar (con confirmación).
// La expresión regular se puede ampliar en línea (textarea a ancho completo) para revisar patrones largos.
import { useEffect, useRef, useState } from 'react';
import { LIMITE_PATRONES, patronNuevo } from './borrador.js';

/** Una regex es de una sola línea: se quitan SOLO los saltos de línea, sin tocar espacios ni otros caracteres. */
export const sinSaltosDeLinea = (valor) => valor.replace(/[\r\n]+/g, '');

const filasAmpliada = (regex) => Math.min(8, Math.max(3, Math.ceil(regex.length / 60)));

export function EditorPatrones({ patrones, errores, erroresGenerales, bloqueado, alCambiar }) {
  const [ampliadas, setAmpliadas] = useState(() => new Set());
  const botones = useRef(new Map());
  const campos = useRef(new Map());
  const foco = useRef(null); // { clave, destino: 'campo' | 'boton' }
  const cambiar = (clave, cambio) => alCambiar(patrones.map((p) => (p.clave === clave ? { ...p, ...cambio } : p)));

  // Poda de claves huérfanas: fila eliminada, «Descartar cambios», guardado o recarga (claves nuevas).
  useEffect(() => {
    setAmpliadas((previas) => {
      const vigentes = new Set(patrones.map((p) => p.clave));
      const podadas = [...previas].filter((c) => vigentes.has(c));
      return podadas.length === previas.size ? previas : new Set(podadas);
    });
  }, [patrones]);

  useEffect(() => {
    if (!foco.current) return;
    const { clave, destino } = foco.current;
    foco.current = null;
    (destino === 'campo' ? campos : botones).current.get(clave)?.focus();
  }, [ampliadas]);

  function alternar(clave) {
    const ampliar = !ampliadas.has(clave);
    foco.current = { clave, destino: ampliar ? 'campo' : 'boton' };
    setAmpliadas((previas) => {
      const s = new Set(previas);
      if (ampliar) s.add(clave);
      else s.delete(clave);
      return s;
    });
  }

  function eliminar(p) {
    const nombre = p.id.trim() || 'sin identificador';
    if (!window.confirm(`¿Eliminar el patrón "${nombre}"? El cambio no se aplica hasta pulsar «Guardar configuración».`)) return;
    setAmpliadas((previas) => {
      if (!previas.has(p.clave)) return previas;
      const s = new Set(previas);
      s.delete(p.clave);
      return s;
    });
    alCambiar(patrones.filter((x) => x.clave !== p.clave));
  }

  return (
    <fieldset className="panel formulario__grupo" disabled={bloqueado}>
      <legend className="panel__cabecera panel__cabecera--seccion">Patrones de error</legend>
      <p className="pista">
        Expresiones regulares de JavaScript que marcan una línea como error. Los flags g e y se ignoran. Debe quedar al menos un patrón activo.
      </p>
      {erroresGenerales.map((e) => (
        <span key={e} className="campo__error">
          {e}
        </span>
      ))}
      <ol className="patrones" aria-label="Patrones configurados">
        {patrones.map((p, i) => {
          const e = errores[p.clave] ?? {};
          const base = `patron-${p.clave}`;
          const nombre = p.id.trim() || `patrón ${i + 1}`;
          const ampliada = ampliadas.has(p.clave);
          const propsRegex = {
            id: `${base}-regex`,
            value: p.regex,
            spellCheck: false,
            'aria-invalid': e.regex ? 'true' : undefined,
            'aria-describedby': e.regex ? `${base}-regex-error` : undefined,
            ref: (n) => (n ? campos.current.set(p.clave, n) : campos.current.delete(p.clave)),
          };
          return (
            <li key={p.clave} className={`fila-patron${p.activo ? '' : ' fila-patron--inactivo'}`} data-testid="fila-patron">
              <label className="interruptor">
                <input type="checkbox" checked={p.activo} onChange={(ev) => cambiar(p.clave, { activo: ev.target.checked })} />
                <span>{p.activo ? 'Activo' : 'Inactivo'}</span>
                <span className="solo-lectores"> ({nombre})</span>
              </label>
              <div className="campo fila-patron__id">
                <label className="campo__etiqueta" htmlFor={`${base}-id`}>
                  Identificador
                </label>
                <input
                  id={`${base}-id`}
                  className="entrada"
                  value={p.id}
                  aria-invalid={e.id ? 'true' : undefined}
                  aria-describedby={e.id ? `${base}-id-error` : undefined}
                  onChange={(ev) => cambiar(p.clave, { id: ev.target.value })}
                />
                {e.id && (
                  <span id={`${base}-id-error`} className="campo__error">
                    {e.id}
                  </span>
                )}
              </div>
              <div className={`campo fila-patron__regex${ampliada ? ' fila-patron__regex--ampliada' : ''}`}>
                <div className="fila-patron__cabecera-campo">
                  <label className="campo__etiqueta" htmlFor={`${base}-regex`}>
                    Expresión regular
                  </label>
                  <button
                    type="button"
                    className="boton boton--enlace boton--discreto"
                    aria-expanded={ampliada}
                    aria-controls={`${base}-regex`}
                    aria-label={`${ampliada ? 'Contraer' : 'Ampliar'} expresión regular de ${nombre}`}
                    ref={(n) => (n ? botones.current.set(p.clave, n) : botones.current.delete(p.clave))}
                    onClick={() => alternar(p.clave)}
                  >
                    {ampliada ? 'Contraer' : 'Ampliar'}
                  </button>
                </div>
                {ampliada ? (
                  <textarea
                    {...propsRegex}
                    className="entrada entrada--codigo entrada--ampliada"
                    rows={filasAmpliada(p.regex)}
                    onKeyDown={(ev) => ev.key === 'Enter' && ev.preventDefault()}
                    onChange={(ev) => cambiar(p.clave, { regex: sinSaltosDeLinea(ev.target.value) })}
                  />
                ) : (
                  <input {...propsRegex} className="entrada entrada--codigo" onChange={(ev) => cambiar(p.clave, { regex: ev.target.value })} />
                )}
                {e.regex && (
                  <span id={`${base}-regex-error`} className="campo__error">
                    {e.regex}
                  </span>
                )}
              </div>
              <div className="campo fila-patron__flags">
                <label className="campo__etiqueta" htmlFor={`${base}-flags`}>
                  Flags
                </label>
                <input
                  id={`${base}-flags`}
                  className="entrada entrada--codigo"
                  value={p.flags}
                  spellCheck={false}
                  maxLength={8}
                  aria-invalid={e.flags ? 'true' : undefined}
                  aria-describedby={e.flags ? `${base}-flags-error` : undefined}
                  onChange={(ev) => cambiar(p.clave, { flags: ev.target.value })}
                />
                {e.flags && (
                  <span id={`${base}-flags-error`} className="campo__error">
                    {e.flags}
                  </span>
                )}
              </div>
              <button type="button" className="boton boton--peligro fila-patron__eliminar" aria-label={`Eliminar patrón ${nombre}`} onClick={() => eliminar(p)}>
                Eliminar
              </button>
            </li>
          );
        })}
      </ol>
      <div>
        <button type="button" className="boton" disabled={bloqueado || patrones.length >= LIMITE_PATRONES} onClick={() => alCambiar([...patrones, patronNuevo()])}>
          Añadir patrón
        </button>
      </div>
    </fieldset>
  );
}
