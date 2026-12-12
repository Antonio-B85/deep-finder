// Detalle real de los bloques de error de un .log auditado (GET …/bloques?log=<origen>).
import { useEffect, useState } from 'react';
import { obtenerBloques } from '../../api/lectura.js';
import { listaLineas } from '../../utilidades/formato.js';

export function BloquesLog({ proyecto, auditoria, origen, cache }) {
  const clave = `${proyecto}|${auditoria}|${origen}`;
  const [datos, setDatos] = useState(() => cache?.get(clave) ?? null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (datos) return undefined;
    let vivo = true;
    obtenerBloques(proyecto, auditoria, origen)
      .then((r) => {
        cache?.set(clave, r);
        if (vivo) setDatos(r);
      })
      .catch((e) => vivo && setError(e));
    return () => {
      vivo = false;
    };
  }, [clave, datos, proyecto, auditoria, origen, cache]);

  if (error) return <p className="alerta">No se pudieron leer los bloques ({error.code}): {error.mensaje}</p>;
  if (!datos) return <p className="pista">Leyendo bloques del log auditado…</p>;
  if (!datos.errores.length) return <p className="pista">El log no contiene bloques de error.</p>;

  return (
    <div className="archivo__bloques" data-testid="bloques">
      {datos.errores.map((e) => (
        <div key={e.n}>
          <p className="bloque__titulo">
            [#{e.n}] patrón: {e.patronId} | count: {e.count} | líneas: {listaLineas(e.lineasOcurrencia, e.masOcurrencias)}
          </p>
          <pre className="bloque__codigo">
            {e.bloque.map((l) => (
              <span key={l.numero} className={`bloque__linea${l.disparadora ? ' bloque__linea--disparadora' : ''}`}>
                <span className="bloque__num">{l.numero}</span>
                {l.texto}
              </span>
            ))}
          </pre>
          {e.truncado && <p className="bloque__truncado">Bloque truncado por el límite de líneas configurado.</p>}
        </div>
      ))}
    </div>
  );
}
