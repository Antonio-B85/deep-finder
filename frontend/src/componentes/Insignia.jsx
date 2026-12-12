/**
 * Insignia de estado: siempre con texto; el color sale de la clase `estado--*` (tokens.css).
 * El punto de color es CSS (::before), así que no forma parte del texto accesible.
 * `pulso` lo hace parpadear (desactivado con prefers-reduced-motion).
 */
export function Insignia({ clase, children, pulso = false }) {
  return <span className={`insignia ${pulso ? 'insignia--pulso' : ''} ${clase ?? ''}`.replace(/\s+/g, ' ').trim()}>{children}</span>;
}
