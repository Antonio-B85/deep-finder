export const PESTANAS = [
  { id: 'ejecucion', etiqueta: 'Ejecución' },
  { id: 'auditoria', etiqueta: 'Auditoría' },
  { id: 'dashboard', etiqueta: 'Dashboard' },
  { id: 'configuracion', etiqueta: 'Configuración' },
];

export function BarraLateral({ activa, alCambiar }) {
  return (
    <aside className="barra-lateral">
      <div className="marca">
        Deep <span>Finder</span>
      </div>
      <nav className="nav" aria-label="Secciones de Deep Finder">
        {PESTANAS.map((p) => (
          <button
            key={p.id}
            type="button"
            className="nav__item"
            aria-current={activa === p.id ? 'page' : undefined}
            onClick={() => alCambiar(p.id)}
          >
            {p.etiqueta}
          </button>
        ))}
      </nav>
    </aside>
  );
}
