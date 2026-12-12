// Panel de la lupa: rutas conocidas (Módulo 3) + selector nativo de carpetas del navegador.
// Del selector nativo solo se usa el NOMBRE de la carpeta; nunca se leen ni envían archivos.
// El nombre se aplica directamente (sin confirmación propia: el navegador ya muestra su aviso) y el panel se cierra.
import { useRef, useState } from 'react';
import { resolverNombreCarpeta } from './resolverCarpeta.js';

export function SelectorCarpeta({ rutasConocidas, cargando, rutaActual, alElegirRuta, alAviso, alCerrar }) {
  const [opciones, setOpciones] = useState(null);
  const inputRef = useRef(null);
  const elegirRef = useRef(null);

  function aplicarNombre(nombre) {
    if (!nombre) return;
    const r = resolverNombreCarpeta(nombre, rutasConocidas, rutaActual);
    if (r.accion === 'elegir') {
      // varias coincidencias: el panel sigue abierto para elegir una
      setOpciones(r.opciones);
      elegirRef.current?.focus();
      return;
    }
    if (r.accion === 'autocompletar') {
      alAviso(null);
      alElegirRuta(r.ruta);
    } else {
      alElegirRuta(r.ruta);
      alAviso({ texto: r.aviso, sugerencia: r.sugerencia });
    }
    alCerrar();
  }

  async function elegirEnEquipo() {
    if (typeof window.showDirectoryPicker === 'function') {
      try {
        const handle = await window.showDirectoryPicker({ mode: 'read' });
        aplicarNombre(handle?.name);
      } catch {
        // el usuario canceló el diálogo: no se toca la barra
      }
      return;
    }
    inputRef.current?.click();
  }

  function alSeleccionarArchivos(e) {
    const primero = e.target.files?.[0];
    const nombre = primero?.webkitRelativePath?.split('/')[0] || '';
    e.target.value = '';
    aplicarNombre(nombre);
  }

  return (
    <div className="selector-carpeta" role="group" aria-label="Seleccionar carpeta del proyecto">
      <p className="panel__cabecera">Rutas conocidas</p>
      {cargando && <p className="pista">Cargando rutas auditadas…</p>}
      {!cargando && rutasConocidas.length === 0 && (
        <p className="pista">Aún no hay rutas auditadas. Escribe o pega la ruta en la barra.</p>
      )}
      {(opciones ?? rutasConocidas).length > 0 && (
        <ul className="lista-rutas" aria-label={opciones ? 'Coincidencias con la carpeta elegida' : 'Rutas ya auditadas'}>
          {(opciones ?? rutasConocidas).map((r) => (
            <li key={r}>
              <button
                type="button"
                onClick={() => {
                  alAviso(null);
                  alElegirRuta(r);
                  alCerrar();
                }}
              >
                {r}
              </button>
            </li>
          ))}
        </ul>
      )}
      {opciones && <p className="pista">Varias rutas conocidas coinciden con esa carpeta: elige una.</p>}
      <div className="campo__fila">
        <button ref={elegirRef} type="button" className="boton" onClick={elegirEnEquipo}>
          Elegir carpeta en el equipo…
        </button>
        <button type="button" className="boton" onClick={alCerrar}>
          Cerrar selector
        </button>
      </div>
      <input
        ref={inputRef}
        type="file"
        webkitdirectory=""
        directory=""
        hidden
        data-testid="selector-nativo"
        onChange={alSeleccionarArchivos}
      />
    </div>
  );
}
