// Pestaña Ejecución: dispara SOLO el Módulo 1 (auditoría de logs). No existe ninguna acción hacia el Módulo 2.
import { useCallback, useEffect, useRef, useState } from 'react';
import { listarRutasConocidas } from '../../api/lectura.js';
import { IconoLupa } from '../../componentes/IconoLupa.jsx';
import { MiniTerminal } from '../../componentes/MiniTerminal.jsx';
import { useEjecucion } from '../../estado/ejecucionContexto.jsx';
import { lineaProgreso } from './lineasTerminal.js';
import { esRutaConocida } from './resolverCarpeta.js';
import { ResultadoEjecucion } from './ResultadoEjecucion.jsx';
import { SelectorCarpeta } from './SelectorCarpeta.jsx';
import { horaReloj } from '../../utilidades/formato.js';

export function VistaEjecucion({ alIrAuditoria }) {
  const { estado, otraTareaActiva, setRuta, auditar, ocultar } = useEjecucion();
  const [selectorAbierto, setSelectorAbierto] = useState(false);
  const lupaRef = useRef(null);
  const [rutasConocidas, setRutasConocidas] = useState([]);
  const [cargandoRutas, setCargandoRutas] = useState(false);
  const [aviso, setAviso] = useState(null);

  const cargarRutas = useCallback(async () => {
    setCargandoRutas(true);
    try {
      setRutasConocidas(await listarRutasConocidas());
    } catch {
      setRutasConocidas([]);
    } finally {
      setCargandoRutas(false);
    }
  }, []);

  useEffect(() => {
    cargarRutas();
  }, [cargarRutas]);

  useEffect(() => {
    if (estado.fase === 'exitosa') cargarRutas();
  }, [estado.fase, cargarRutas]);

  const ejecutando = estado.fase === 'ejecutando';
  const bloqueado = ejecutando || otraTareaActiva;
  const rutaVacia = estado.ruta.trim() === '';
  const mostrarPista = !rutaVacia && !cargandoRutas && !esRutaConocida(estado.ruta, rutasConocidas);

  const lineas =
    ejecutando && estado.tarea ? [...estado.lineas, lineaProgreso(horaReloj(), estado.tarea)] : estado.lineas;

  function alAuditar(e) {
    e.preventDefault();
    setSelectorAbierto(false);
    auditar();
  }

  return (
    <section className="vista" aria-labelledby="titulo-ejecucion">
      <div>
        <h1 id="titulo-ejecucion" className="titulo">
          Ejecución
        </h1>
        <p className="subtitulo">Audita los archivos de log de una carpeta de proyecto y replica sus bloques de error.</p>
      </div>

      <form className="panel" onSubmit={alAuditar}>
        <div className="campo">
          <label className="campo__etiqueta" htmlFor="ruta-proyecto">
            Ruta del proyecto
          </label>
          <div className="campo__fila">
            <input
              id="ruta-proyecto"
              className="entrada"
              type="text"
              spellCheck="false"
              autoComplete="off"
              placeholder="C:\ruta\de\tu\aplicativo"
              value={estado.ruta}
              disabled={ejecutando}
              aria-describedby="pista-ruta"
              onChange={(e) => {
                setRuta(e.target.value);
                setAviso(null);
              }}
            />
            <button
              type="button"
              ref={lupaRef}
              className="boton boton--icono"
              aria-label="Buscar carpeta"
              aria-expanded={selectorAbierto}
              disabled={ejecutando}
              onClick={() => setSelectorAbierto((v) => !v)}
            >
              <IconoLupa />
            </button>
            <button type="submit" className="boton boton--primario" disabled={bloqueado || rutaVacia}>
              {ejecutando ? 'Auditando…' : 'Auditar'}
            </button>
          </div>
          <div id="pista-ruta">
            {aviso && (
              <p className="pista pista--aviso" data-testid="aviso-carpeta">
                {aviso.texto}{' '}
                {aviso.sugerencia && (
                  <button
                    type="button"
                    className="boton boton--enlace"
                    disabled={ejecutando}
                    onClick={() => {
                      setRuta(aviso.sugerencia);
                      setAviso(null);
                    }}
                  >
                    Usar «{aviso.sugerencia}»
                  </button>
                )}
              </p>
            )}
            {mostrarPista && !aviso && (
              <p className="pista" data-testid="pista-ruta">
                Esta ruta no figura entre las auditadas; se enviará tal cual al servidor.
              </p>
            )}
            {otraTareaActiva && !ejecutando && (
              <p className="pista pista--aviso">Hay un análisis en curso en Auditoría. Espera a que termine para auditar.</p>
            )}
          </div>
        </div>

        {selectorAbierto && !ejecutando && (
          <SelectorCarpeta
            rutasConocidas={rutasConocidas}
            cargando={cargandoRutas}
            rutaActual={estado.ruta}
            alElegirRuta={setRuta}
            alAviso={setAviso}
            alCerrar={() => {
              setSelectorAbierto(false);
              lupaRef.current?.focus();
            }}
          />
        )}
      </form>

      {estado.fase !== 'inactivo' && (
        <div className="panel">
          <p className="panel__cabecera">Terminal</p>
          <MiniTerminal lineas={lineas} />
          <ResultadoEjecucion
            fase={estado.fase}
            alIrAuditoria={() => alIrAuditoria(estado.tarea?.resultado?.proyecto ?? null)}
            alAceptar={ocultar}
          />
        </div>
      )}
    </section>
  );
}
