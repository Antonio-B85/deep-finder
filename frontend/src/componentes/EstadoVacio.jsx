export function EstadoVacio({ titulo, children, accion = null }) {
  return (
    <div className="vacio">
      <p className="vacio__titulo">{titulo}</p>
      {children && <p className="vacio__texto">{children}</p>}
      {accion}
    </div>
  );
}
