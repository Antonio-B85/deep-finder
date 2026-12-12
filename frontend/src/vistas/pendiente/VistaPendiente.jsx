import { EstadoVacio } from '../../componentes/EstadoVacio.jsx';

/** Vista provisional para Dashboard y Configuración (se implementan en la Etapa B). No llama a la API. */
export function VistaPendiente({ titulo, descripcion }) {
  return (
    <section className="vista" aria-labelledby="titulo-pendiente">
      <h1 id="titulo-pendiente" className="titulo">
        {titulo}
      </h1>
      <EstadoVacio titulo="Disponible en la Etapa B">{descripcion}</EstadoVacio>
    </section>
  );
}
