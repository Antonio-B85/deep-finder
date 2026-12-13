// Pestaña Dashboard: analítica histórica por Proyecto + Log + Período (GET …/dashboard[/catalogo] del Módulo 3)
// y cobertura del análisis con Claude calculada en el frontend a partir del detalle de cada auditoría.
// Cada petición tiene su AbortController: un cambio de filtro o de pestaña cancela las que siguen en vuelo.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { obtenerCatalogo, obtenerDashboard } from '../../api/dashboard.js';
import { listarProyectos } from '../../api/lectura.js';
import { EstadoVacio } from '../../componentes/EstadoVacio.jsx';
import { INTERVALO_SONDEO_TAREA_ACTIVA_MS } from '../../config.js';
import { useTareaActiva } from '../../hooks/useTareaActiva.js';
import { esAbortado } from '../../utilidades/concurrencia.js';
import { AvisosHistorico } from './AvisosHistorico.jsx';
import { BarrasRanking } from './BarrasRanking.jsx';
import { cargarCobertura, claveCache, contarCobertura } from './cobertura.js';
import { CoberturaClaude } from './CoberturaClaude.jsx';
import { FiltrosDashboard } from './FiltrosDashboard.jsx';
import { GraficoEvolucion } from './GraficoEvolucion.jsx';
import { PERIODO_HISTORICO, periodoDisponible, rangoPeriodo } from './periodo.js';
import { etiquetaBucket, unidadAgregado } from './serie.js';
import { TarjetasKpi } from './TarjetasKpi.jsx';

const mismoProyecto = (a, b) => String(a ?? '').toLowerCase() === String(b ?? '').toLowerCase();

export function VistaDashboard({ proyectoInicial = null }) {
  const [proyectos, setProyectos] = useState(null);
  const [errorProyectos, setErrorProyectos] = useState(null);
  const [proyecto, setProyecto] = useState(proyectoInicial ?? '');
  const [log, setLog] = useState('todos');
  const [periodo, setPeriodo] = useState(PERIODO_HISTORICO);
  const [catalogo, setCatalogo] = useState(null);
  const [errorCatalogo, setErrorCatalogo] = useState(null);
  const [datos, setDatos] = useState(null);
  const [cargandoDatos, setCargandoDatos] = useState(false);
  const [errorDatos, setErrorDatos] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [cobertura, setCobertura] = useState(null);
  const [cargandoCobertura, setCargandoCobertura] = useState(false);
  const [errorCobertura, setErrorCobertura] = useState(null);
  const [recarga, setRecarga] = useState(0);
  const [recargaCobertura, setRecargaCobertura] = useState(0);
  const cache = useRef(new Map());
  const { tarea } = useTareaActiva(INTERVALO_SONDEO_TAREA_ACTIVA_MS);

  // Proyectos
  useEffect(() => {
    const control = new AbortController();
    listarProyectos({ signal: control.signal })
      .then(({ proyectos: lista = [] }) => {
        if (control.signal.aborted) return;
        setProyectos(lista);
        setProyecto((actual) => {
          const preferido = actual || proyectoInicial;
          const existente = lista.find((p) => mismoProyecto(p.nombre, preferido));
          return existente?.nombre ?? lista[0]?.nombre ?? '';
        });
      })
      .catch((e) => {
        if (esAbortado(e) || control.signal.aborted) return;
        setProyectos([]);
        setErrorProyectos(e);
      });
    return () => control.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recarga]);

  // Catálogo (logs y fechas disponibles) del proyecto
  useEffect(() => {
    if (!proyecto) return undefined;
    const control = new AbortController();
    setErrorCatalogo(null);
    obtenerCatalogo(proyecto, { signal: control.signal })
      .then((c) => {
        if (control.signal.aborted) return;
        setCatalogo(c);
        // Un filtro que ya no existe en el catálogo vuelve al valor general.
        setLog((actual) => (actual === 'todos' || c.logs?.some((l) => l.clave === actual) ? actual : 'todos'));
        setPeriodo((actual) => (periodoDisponible(c.fechas, actual) ? actual : PERIODO_HISTORICO));
      })
      .catch((e) => {
        if (esAbortado(e) || control.signal.aborted) return;
        setCatalogo(null);
        setErrorCatalogo(e);
      });
    return () => control.abort();
  }, [proyecto, recarga]);

  // Serie, agregado y métricas
  useEffect(() => {
    if (!proyecto) return undefined;
    const control = new AbortController();
    setCargandoDatos(true);
    setErrorDatos(null);
    obtenerDashboard(proyecto, { log, periodo }, { signal: control.signal })
      .then((d) => {
        if (control.signal.aborted) return;
        setDatos(d);
        setCargandoDatos(false);
      })
      .catch((e) => {
        if (esAbortado(e) || control.signal.aborted) return;
        setCargandoDatos(false);
        if (e.code === 'LOG_NO_ENCONTRADO') {
          setAviso(`El log seleccionado ya no aparece en el histórico de ${proyecto}: se muestran todos los logs.`);
          setLog('todos');
          return;
        }
        setDatos(null);
        setErrorDatos(e);
      });
    return () => control.abort();
  }, [proyecto, log, periodo, recarga]);

  // Cobertura de Claude: independiente de las métricas para no retrasar los KPIs. El log solo filtra el recuento.
  useEffect(() => {
    if (!proyecto) return undefined;
    const control = new AbortController();
    setCargandoCobertura(true);
    setErrorCobertura(null);
    cargarCobertura({ proyecto, rango: rangoPeriodo(periodo), signal: control.signal, cache: cache.current })
      .then((r) => {
        if (control.signal.aborted) return;
        setCobertura(r);
        setCargandoCobertura(false);
      })
      .catch((e) => {
        if (esAbortado(e) || control.signal.aborted) return;
        setCobertura(null);
        setCargandoCobertura(false);
        setErrorCobertura(e);
      });
    return () => control.abort();
  }, [proyecto, periodo, recarga, recargaCobertura]);

  // Tarea activa: al terminar un análisis se vuelve a pedir solo su auditoría; al terminar una auditoría
  // del proyecto se recarga todo (aparece una auditoría nueva en el histórico).
  const tareaPrevia = useRef(null);
  useEffect(() => {
    const previa = tareaPrevia.current;
    tareaPrevia.current = tarea;
    if (!previa || (tarea && tarea.id === previa.id)) return;
    const p = previa.parametros ?? {};
    if (!mismoProyecto(p.proyecto, proyecto)) return;
    if (previa.tipo === 'analisis') {
      cache.current.delete(claveCache(p.proyecto, p.auditoria));
      setRecargaCobertura((n) => n + 1);
    } else if (previa.tipo === 'auditoria') {
      setRecarga((n) => n + 1);
    }
  }, [tarea, proyecto]);

  const conteo = useMemo(
    () => (cobertura ? contarCobertura(cobertura.resumenes, { claveLog: log, proyecto, tareaActiva: tarea }) : null),
    [cobertura, log, proyecto, tarea],
  );

  const actualizar = useCallback(() => {
    cache.current.clear();
    setAviso(null);
    setRecarga((n) => n + 1);
  }, []);

  function cambiarProyecto(nombre) {
    // Volver a elegir el mismo proyecto no debe vaciar los datos (los efectos no se volverían a disparar).
    if (nombre === proyecto) return;
    setProyecto(nombre);
    setLog('todos');
    setPeriodo(PERIODO_HISTORICO);
    setCatalogo(null);
    setDatos(null);
    setCobertura(null);
    setAviso(null);
  }

  const m = datos?.metricas;
  const tipo = rangoPeriodo(periodo)?.tipo ?? 'historico';
  const logActual = log === 'todos' ? null : (catalogo?.logs?.find((l) => l.clave === log)?.ruta ?? log);
  const analisisEnCurso = tarea?.tipo === 'analisis' && mismoProyecto(tarea.parametros?.proyecto, proyecto);
  const auditoriaEnCurso = tarea?.tipo === 'auditoria' && mismoProyecto(tarea.parametros?.proyecto, proyecto);

  return (
    <section className="vista" aria-labelledby="titulo-dashboard">
      <div>
        <h1 id="titulo-dashboard" className="titulo">
          Dashboard
        </h1>
        <p className="subtitulo">
          Evolución histórica de errores por proyecto, archivo de log y período, y cobertura de los informes generados con Claude.
        </p>
      </div>

      <FiltrosDashboard
        proyectos={proyectos}
        proyecto={proyecto}
        catalogo={catalogo}
        log={log}
        periodo={periodo}
        cargando={cargandoDatos || cargandoCobertura}
        alCambiarProyecto={cambiarProyecto}
        alCambiarLog={(v) => {
          setAviso(null);
          setLog(v);
        }}
        alCambiarPeriodo={(v) => {
          setAviso(null);
          setPeriodo(v);
        }}
        alActualizar={actualizar}
      />

      {(analisisEnCurso || auditoriaEnCurso) && (
        <p className="pista pista--aviso" role="status">
          {analisisEnCurso
            ? 'Hay un análisis con Claude en curso en este proyecto: la cobertura se actualizará al terminar.'
            : 'Hay una auditoría en curso en este proyecto: el histórico se actualizará al terminar.'}
        </p>
      )}
      {aviso && (
        <p className="pista pista--aviso" role="status">
          {aviso}
        </p>
      )}
      {[errorProyectos, errorCatalogo, errorDatos].filter(Boolean).map((e, i) => (
        <div key={i} className="alerta" role="alert">
          No se pudo cargar la información ({e.code}): {e.mensaje ?? e.message}
        </div>
      ))}

      {proyectos && proyectos.length === 0 && !errorProyectos && (
        <EstadoVacio titulo="Sin proyectos auditados">Ejecuta una auditoría desde la pestaña Ejecución para ver aquí su evolución.</EstadoVacio>
      )}

      {proyecto && !datos && cargandoDatos && (
        <div className="kpis" aria-busy="true" aria-label="Cargando indicadores">
          <div className="esqueleto" />
          <div className="esqueleto" />
          <div className="esqueleto" />
        </div>
      )}

      {datos && (
        <div className="dashboard" data-testid="dashboard" aria-busy={cargandoDatos ? 'true' : undefined}>
          <TarjetasKpi metricas={m} />
          <GraficoEvolucion serie={datos.serie} logSeleccionado={logActual} />
          <BarrasRanking
            titulo={`Ocurrencias ${unidadAgregado(tipo)}`}
            testId="ranking-agregado"
            vacio="Sin auditorías en este período."
            items={(datos.agregado ?? []).map((b) => ({
              clave: b.bucket,
              etiqueta: etiquetaBucket(b.bucket),
              valor: b.ocurrencias,
              detalle: `${b.auditorias} auditorías${b.sinDatos ? `, ${b.sinDatos} sin datos` : ''}`,
            }))}
          />
          <CoberturaClaude
            conteo={conteo}
            cargando={cargandoCobertura}
            error={errorCobertura}
            omitidas={cobertura?.omitidas}
            consideradas={cobertura?.consideradas ?? 0}
          />
          <div className="dashboard__rankings">
            <BarrasRanking
              titulo="Por patrón de error"
              testId="ranking-patrones"
              vacio="Sin errores en este período."
              items={(m?.porPatron ?? []).map((p) => ({ clave: p.patronId, etiqueta: p.patronId, valor: p.ocurrencias }))}
            />
            <BarrasRanking
              titulo="Carpetas con más recurrencia"
              testId="ranking-carpetas"
              vacio="Sin carpetas con errores en este período."
              items={(m?.porCarpeta ?? []).map((c) => ({
                clave: c.carpeta || '(raíz)',
                etiqueta: c.carpeta || '(raíz)',
                valor: c.ocurrencias,
                detalle: `${c.erroresUnicos} errores únicos`,
              }))}
            />
            <BarrasRanking
              titulo="Archivos de log con más ocurrencias"
              testId="ranking-logs"
              vacio="Sin logs con errores en este período."
              items={(m?.topLogs ?? []).map((l) => ({ clave: l.clave, etiqueta: l.ruta, valor: l.ocurrencias, detalle: `en ${l.auditorias} auditorías` }))}
            />
          </div>
          <AvisosHistorico advertencias={datos.advertencias} />
        </div>
      )}
    </section>
  );
}
