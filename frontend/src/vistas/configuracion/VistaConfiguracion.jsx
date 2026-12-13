// Pestaña Configuración: edita solo las claves editables del Módulo 3 (GET/PUT /api/config).
// La sección de solo lectura se muestra por lista blanca y nunca se envía. Con una tarea en curso
// (auditoría o análisis) el guardado queda bloqueado antes de que el servidor responda 409.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { actualizarConfig, obtenerConfig } from '../../api/configuracion.js';
import { INTERVALO_SONDEO_TAREA_ACTIVA_MS } from '../../config.js';
import { useTareaActiva } from '../../hooks/useTareaActiva.js';
import { esAbortado } from '../../utilidades/concurrencia.js';
import { CamposMotor } from './CamposMotor.jsx';
import { crearBorrador, diferencias, ETIQUETAS_CLAVES, hayErrores, validarBorrador } from './borrador.js';
import { EditorExtensiones } from './EditorExtensiones.jsx';
import { EditorPatrones } from './EditorPatrones.jsx';
import { ParametrosSoloLectura } from './ParametrosSoloLectura.jsx';

/** Ubica en un patrón concreto el error que devuelve el servidor (por índice o por identificador). */
export function errorServidorEnPatron(error, patrones) {
  const texto = String(error?.mensaje ?? '');
  let m = /patrones\[(\d+)\]/.exec(texto);
  if (m && patrones[Number(m[1])]) return { clave: patrones[Number(m[1])].clave, campo: /flags/.test(texto) ? 'flags' : 'regex', texto };
  m = /Id de patrón repetido: (.+)$/.exec(texto) ?? /Patrón "([^"]+)"/.exec(texto);
  if (m) {
    const id = m[1].trim().toLowerCase();
    const p = patrones.find((x) => x.id.trim().toLowerCase() === id);
    if (p) return { clave: p.clave, campo: error.code === 'PATRON_DUPLICADO' ? 'id' : 'regex', texto };
  }
  return null;
}

const textoTarea = (t) => (t?.tipo === 'analisis' ? 'un análisis con Claude' : 'una auditoría');

export function VistaConfiguracion({ auditoriaEnEjecucion = false }) {
  const [vista, setVista] = useState(null);
  const [borrador, setBorrador] = useState(null);
  const [errorCarga, setErrorCarga] = useState(null);
  const [recarga, setRecarga] = useState(0);
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState(null);
  const [errorGuardar, setErrorGuardar] = useState(null);
  const [bloqueoServidor, setBloqueoServidor] = useState(false);
  const { tarea } = useTareaActiva(INTERVALO_SONDEO_TAREA_ACTIVA_MS);

  useEffect(() => {
    const control = new AbortController();
    setErrorCarga(null);
    obtenerConfig({ signal: control.signal })
      .then((v) => {
        if (control.signal.aborted) return;
        setVista(v);
        setBorrador(crearBorrador(v.editable));
      })
      .catch((e) => {
        if (esAbortado(e) || control.signal.aborted) return;
        setErrorCarga(e);
      });
    return () => control.abort();
  }, [recarga]);

  // Un 409 del servidor se olvida cuando la tarea activa termina.
  useEffect(() => {
    if (!tarea && !auditoriaEnEjecucion) setBloqueoServidor(false);
  }, [tarea, auditoriaEnEjecucion]);

  const errores = useMemo(() => (borrador ? validarBorrador(borrador) : null), [borrador]);
  const parcial = useMemo(() => (borrador && vista ? diferencias(vista.editable, borrador) : {}), [borrador, vista]);
  const cambios = Object.keys(parcial);
  const tareaEnCurso = Boolean(tarea) || auditoriaEnEjecucion;
  const bloqueado = tareaEnCurso || bloqueoServidor || guardando;
  const invalido = errores ? hayErrores(errores) : true;

  const editar = useCallback((cambio) => {
    setMensaje(null);
    setErrorGuardar(null);
    setBorrador((b) => ({ ...b, ...cambio }));
  }, []);

  async function guardar() {
    if (bloqueado || invalido || !cambios.length) return;
    setGuardando(true);
    setMensaje(null);
    setErrorGuardar(null);
    try {
      const v = await actualizarConfig(parcial);
      setVista(v);
      setBorrador(crearBorrador(v.editable));
      setMensaje(`Configuración guardada (${cambios.map((k) => ETIQUETAS_CLAVES[k]).join(', ')}).`);
    } catch (e) {
      if (e.code === 'TAREA_EN_CURSO') setBloqueoServidor(true);
      setErrorGuardar(e);
    } finally {
      setGuardando(false);
    }
  }

  const errorPatron = errorGuardar && borrador ? errorServidorEnPatron(errorGuardar, borrador.patrones) : null;
  const erroresPatrones = useMemo(() => {
    if (!errores) return {};
    if (!errorPatron) return errores.patrones;
    return { ...errores.patrones, [errorPatron.clave]: { ...errores.patrones[errorPatron.clave], [errorPatron.campo]: errorPatron.texto } };
  }, [errores, errorPatron]);

  return (
    <section className="vista vista--configuracion" aria-labelledby="titulo-configuracion">
      <div>
        <h1 id="titulo-configuracion" className="titulo">
          Configuración
        </h1>
        <p className="subtitulo">Límites del motor, extensiones válidas y patrones de error que usan las próximas auditorías.</p>
      </div>

      {errorCarga && (
        <div className="alerta" role="alert">
          No se pudo cargar la configuración ({errorCarga.code}): {errorCarga.mensaje ?? errorCarga.message}{' '}
          <button type="button" className="boton boton--enlace" onClick={() => setRecarga((n) => n + 1)}>
            Reintentar
          </button>
        </div>
      )}
      {!vista && !errorCarga && <div className="esqueleto" aria-busy="true" aria-label="Cargando configuración" />}

      {(tareaEnCurso || bloqueoServidor) && (
        <p className="pista pista--aviso" role="status" data-testid="aviso-bloqueo">
          Hay {tareaEnCurso ? textoTarea(tarea ?? { tipo: 'auditoria' }) : 'una tarea'} en curso: la configuración se podrá guardar cuando termine.
        </p>
      )}

      {vista && borrador && (
        <>
          <div className="panel formulario__barra">
            <p className="pista" role="status" data-testid="estado-cambios">
              {cambios.length ? `Cambios sin guardar (${cambios.length}): ${cambios.map((k) => ETIQUETAS_CLAVES[k]).join(', ')}` : 'Sin cambios pendientes'}
            </p>
            <div className="formulario__acciones">
              <button
                type="button"
                className="boton"
                disabled={!cambios.length || guardando}
                onClick={() => {
                  setBorrador(crearBorrador(vista.editable));
                  setErrorGuardar(null);
                  setMensaje(null);
                }}
              >
                Descartar cambios
              </button>
              <button type="button" className="boton boton--primario" disabled={bloqueado || invalido || !cambios.length} onClick={guardar}>
                {guardando ? 'Guardando…' : 'Guardar configuración'}
              </button>
            </div>
            {invalido && cambios.length > 0 && <p className="campo__error">Corrige los campos marcados para poder guardar.</p>}
            {mensaje && (
              <p className="pista pista--ok" role="status">
                {mensaje}
              </p>
            )}
            {errorGuardar && (
              <div className="alerta" role="alert">
                {errorGuardar.code === 'TAREA_EN_CURSO'
                  ? `No se guardó: ${errorGuardar.mensaje} (${errorGuardar.code}). Tus cambios se conservan.`
                  : `No se guardó la configuración: ${errorGuardar.mensaje ?? errorGuardar.message} (${errorGuardar.code}).`}
              </div>
            )}
          </div>

          <CamposMotor borrador={borrador} errores={errores.motor} bloqueado={bloqueado} alCambiar={(clave, valor) => editar({ [clave]: valor })} />
          <EditorExtensiones
            extensiones={borrador.extensionesValidas}
            error={errores.extensiones}
            bloqueado={bloqueado}
            alCambiar={(lista) => editar({ extensionesValidas: lista })}
          />
          <EditorPatrones
            patrones={borrador.patrones}
            errores={erroresPatrones}
            erroresGenerales={errores.general}
            bloqueado={bloqueado}
            alCambiar={(lista) => editar({ patrones: lista })}
          />
          <ParametrosSoloLectura soloLectura={vista.soloLectura} />
        </>
      )}
    </section>
  );
}
