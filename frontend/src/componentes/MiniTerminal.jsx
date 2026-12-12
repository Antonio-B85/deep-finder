import { useEffect, useRef } from 'react';

/** Terminal monoespaciado de solo lectura. `lineas`: [{ hora, tipo: 'cmd'|'info'|'error', texto }]. */
export function MiniTerminal({ lineas, etiqueta = 'Salida de la ejecución' }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [lineas]);
  return (
    <pre ref={ref} className="terminal" role="log" aria-live="polite" aria-label={etiqueta} data-testid="mini-terminal">
      {lineas.map((l, i) => (
        <div key={i} className={`terminal__linea terminal__linea--${l.tipo}`}>
          [{l.hora}] {l.texto}
        </div>
      ))}
    </pre>
  );
}
