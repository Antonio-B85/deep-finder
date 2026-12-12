// Pestaña Auditoría: hallazgos por carpeta de todas las auditorías del proyecto y análisis con Claude
// (Módulo 2) por carpeta. El HTML se abre en una pestaña nueva del navegador, servido por el Módulo 3.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { iniciarAnalisis, urlAbsolutaReporte } from '../../api/analisis.js';
import { listarAuditorias, listarProyectos, obtenerDetalle, obtenerTareaActual } from '../../api/lectura.js';
import { EstadoVacio } from '../../componentes/EstadoVacio.jsx';
import { CONCURRENCIA_DETALLES, INTERVALO_SONDEO_ANALISIS_MS } from '../../config.js';
import { useSondeoTarea } from '../../hooks/useSondeoTarea.js';
import { claveTarjeta, construirTarjetas, filtrarTarjetas, normalizarRuta } from './agrupacion.js';
import { TarjetaCarpeta } from './TarjetaCarpeta.jsx';

const CODIGOS_ALERTA = new Set(['TAREA_EN_CURSO', 'AUDITORIA_EN_CURSO', 'CARPETA_SIN_HALLAZGOS', 'AUDITORIA_NO_EXISTE']);

/** Ejecuta `fn` sobre `items` con concurrencia limitada, conservando el orden. */
async function mapaConcurrente(items, limite, fn) {
  const salida = new Array(items.length);
  let i = 0;
  const trabajador = async () => {
    while (i < items.length) {
      const k = i++;
      salida[k] = await fn(items[k]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limite, items.length) }, trabajador));
  return salida;
}

const textoError = (e) => `${e?.code ?? 'ERROR'}: ${e?.mensaje ?? e?.message ?? 'sin detalle'}`;

export function VistaAuditoria({ proyectoInicial, otraTareaActiva = false, alCambiarAnalisis = () => {} }) {
  const [proyectos, setProyectos] = useState(null);
  const [proyecto, setProyecto] = useState(proyectoInicial ?? '');
  const [auditorias, setAuditorias] = useState([]);
  const [detalles, setDetalles] = useState([]);
  const [filtro, setFiltro] = useState('todas');
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState(null);
  const [omitidas, setOmitidas] = useState([]);
  const [analisis, setAnalisis] = useState(null); // { clave, proyecto, auditoria, id, transcurridoMs, recibidoEn }
  const [ajustes, setAjustes] = useState({}); // clave → { estado?, motivo?, alerta? }
  const [, setPulso] = useState(0);
  const cacheBloques = useRef(new Map());

  // Proyectos
  const cargarProyectos = useCallback(async () => {
    try {
      const { proyectos: lista = [] } = await listarProyectos();
      setProyectos(lista);
      setProyecto((actual) => {
        if (actual && lista.some((p) => p.nombre === actual)) return actual;
        return lista[0]?.nombre ?? '';
      });
    } catch (e) {
      setProyectos([]);
      setError(e);
    }
  }, []);

  useEffect(() => {
    cargarProyectos();
  }, [cargarProyectos]);

  useEffect(() => {
    if (proyectoInicial) setProyecto(proyectoInicial);
  }, [proyectoInicial]);

  // Auditorías y detalles del proyecto
  const cargarDetalles = useCallback(async (nombreProyecto) => {
    if (!nombreProyecto) return;
    setCargando(true);
    setError(null);
    try {
      const { auditorias: lista = [] } = await listarAuditorias(nombreProyecto);
      const legibles = lista.filter((a) => a.estado !== 'EN_CURSO' && a.resumenDisponible);
      setAuditorias(legibles);
      const fallos = [];
      const resultado = await mapaConcurrente(legibles, CONCURRENCIA_DETALLES, async (a) => {
        try {
          return await obtenerDetalle(nombreProyecto, a.nombre);
        } catch (e) {
          fallos.push({ auditoria: a.nombre, code: e.code });
          return null;
        }
      });
      setDetalles(resultado.filter(Boolean));
      setOmitidas(fallos);
    } catch (e) {
      setAuditorias([]);
      setDetalles([]);
      setError(e);
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    setFiltro('todas');
    setAjustes({});
    cargarDetalles(proyecto);
  }, [proyecto, cargarDetalles]);

  // Reenganche a un análisis que ya estuviera en curso (p. ej. tras recargar la página)
  useEffect(() => {
    let vivo = true;
    obtenerTareaActual()
      .then(({ tarea }) => {
        if (!vivo || tarea?.tipo !== 'analisis') return;
        const p = tarea.parametros ?? {};
        setAnalisis({
          clave: claveTarjeta(p.auditoria, normalizarRuta(p.carpeta)),
          proyecto: p.proyecto,
          auditoria: p.auditoria,
          id: tarea.id,
          transcurridoMs: tarea.transcurridoMs ?? 0,
          recibidoEn: Date.now(),
        });
        alCambiarAnalisis(true);
      })
      .catch(() => {});
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reloj de 1 s para el contador mm:ss mientras hay un análisis en curso
  useEffect(() => {
    if (!analisis) return undefined;
    const t = setInterval(() => setPulso((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [analisis]);

  const refrescarAuditoria = useCallback(async (nombreProyecto, nombreAuditoria) => {
    try {
      const d = await obtenerDetalle(nombreProyecto, nombreAuditoria);
      setDetalles((prev) => prev.map((x) => (x.auditoria.nombre === nombreAuditoria ? d : x)));
    } catch {
      // se conserva el detalle anterior; "Actualizar" lo reintenta
    }
  }, []);

  const finalizarAnalisis = useCallback(
    (actual, ajuste) => {
      setAnalisis(null);
      alCambiarAnalisis(false);
      setAjustes((prev) => {
        const sig = { ...prev };
        if (ajuste) sig[actual.clave] = ajuste;
        else delete sig[actual.clave];
        return sig;
      });
      refrescarAuditoria(actual.proyecto, actual.auditoria);
    },
    [alCambiarAnalisis, refrescarAuditoria],
  );

  useSondeoTarea(analisis?.id ?? null, INTERVALO_SONDEO_ANALISIS_MS, {
    alActualizar: (tarea) =>
      setAnalisis((a) => (a && a.id === tarea.id ? { ...a, transcurridoMs: tarea.transcurridoMs ?? a.transcurridoMs, recibidoEn: Date.now() } : a)),
    alTerminar: (tarea) => {
      const actual = analisis;
      if (!actual) return;
      if (tarea.estado === 'fallida') {
        finalizarAnalisis(actual, { estado: 'fallido', motivo: textoError(tarea.error) });
      } else if (tarea.resultado?.estado !== 'COMPLETA') {
        const r = tarea.resultado ?? {};
        const motivos = [r.motivo, ...(r.motivosIncompleta ?? [])].filter(Boolean);
        finalizarAnalisis(actual, { estado: 'fallido', motivo: motivos.length ? [...new Set(motivos)].join(', ') : 'Análisis incompleto' });
      } else {
        finalizarAnalisis(actual, null);
      }
    },
    alFallar: (e) => {
      if (analisis) finalizarAnalisis(analisis, { estado: 'fallido', motivo: textoError(e) });
    },
  });

  async function procesar(t) {
    if (analisis || otraTareaActiva) return;
    const actual = {
      clave: t.clave,
      proyecto: t.auditoria.proyecto,
      auditoria: t.auditoria.nombre,
      id: null,
      transcurridoMs: 0,
      recibidoEn: Date.now(),
    };
    setAnalisis(actual);
    alCambiarAnalisis(true);
    setAjustes((prev) => {
      const sig = { ...prev };
      delete sig[t.clave];
      return sig;
    });
    try {
      const { tarea } = await iniciarAnalisis({ proyecto: actual.proyecto, auditoria: actual.auditoria, carpeta: t.carpeta.rutaRelativa });
      setAnalisis((a) => (a && a.clave === actual.clave ? { ...a, id: tarea.id, transcurridoMs: tarea.transcurridoMs ?? 0, recibidoEn: Date.now() } : a));
    } catch (e) {
      setAnalisis(null);
      alCambiarAnalisis(false);
      if (CODIGOS_ALERTA.has(e.code) || (e.status >= 400 && e.status < 500)) {
        setAjustes((prev) => ({ ...prev, [t.clave]: { alerta: `No se pudo procesar. ${e.mensaje} (${e.code})` } }));
      } else {
        setAjustes((prev) => ({ ...prev, [t.clave]: { estado: 'fallido', motivo: textoError(e) } }));
      }
    }
  }

  function abrir(t) {
    const url = urlAbsolutaReporte(t.carpeta.claude?.html?.url);
    if (url) window.open(url, '_blank', 'noopener');
  }

  const tarjetas = useMemo(() => filtrarTarjetas(construirTarjetas(detalles), filtro), [detalles, filtro]);

  function estadoDe(t) {
    if (analisis?.clave === t.clave) return 'procesando';
    const aj = ajustes[t.clave];
    if (aj?.estado) return aj.estado;
    return t.carpeta.claude?.estado ?? 'pendiente';
  }

  const hayAnalisis = Boolean(analisis);
  const bloqueoGlobal = otraTareaActiva || hayAnalisis;

  return (
    <section className="vista" aria-labelledby="titulo-auditoria">
      <div>
        <h1 id="titulo-auditoria" className="titulo">
          Auditoría de Hallazgos
        </h1>
        <p className="subtitulo">
          Carpetas con errores de cada auditoría, de la más reciente a la más antigua. Procesa una carpeta para generar su informe
          con Claude.
        </p>
      </div>

      <div className="panel filtros">
        <div className="filtros__fila">
          <div className="campo filtros__campo">
            <label className="campo__etiqueta" htmlFor="selector-proyecto">
              Proyecto
            </label>
            <select
              id="selector-proyecto"
              className="selector"
              value={proyecto}
              disabled={!proyectos?.length}
              onChange={(e) => setProyecto(e.target.value)}
            >
              {!proyectos?.length && <option value="">Sin proyectos</option>}
              {proyectos?.map((p) => (
                <option key={p.nombre} value={p.nombre} title={p.nombre}>
                  {p.nombre}
                </option>
              ))}
            </select>
          </div>
          <div className="campo filtros__campo">
            <label className="campo__etiqueta" htmlFor="filtro-auditoria">
              Auditoría
            </label>
            <select id="filtro-auditoria" className="selector" value={filtro} disabled={!auditorias.length} onChange={(e) => setFiltro(e.target.value)}>
              <option value="todas">Todas</option>
              {auditorias.map((a) => (
                <option key={a.nombre} value={a.nombre} title={a.nombre}>
                  {a.nombre}
                </option>
              ))}
            </select>
          </div>
        </div>
        <button
          type="button"
          className="boton"
          disabled={cargando}
          onClick={() => {
            setAjustes({});
            cargarProyectos();
            cargarDetalles(proyecto);
          }}
        >
          {cargando ? 'Actualizando…' : 'Actualizar'}
        </button>
      </div>

      {bloqueoGlobal && (
        <p className="pista pista--aviso" role="status">
          {otraTareaActiva && !hayAnalisis
            ? 'Hay una auditoría en curso en Ejecución: espera a que termine para procesar.'
            : 'Hay un análisis en curso: las demás carpetas se podrán procesar cuando termine.'}
        </p>
      )}

      {error && (
        <div className="alerta" role="alert">
          No se pudo cargar la información ({error.code}): {error.mensaje}
        </div>
      )}
      {omitidas.length > 0 && (
        <p className="pista">Se omitieron {omitidas.length} auditorías que no se pudieron leer: {omitidas.map((o) => o.auditoria).join(', ')}.</p>
      )}

      {proyectos && proyectos.length === 0 && !error && (
        <EstadoVacio titulo="Sin proyectos auditados">Ejecuta una auditoría desde la pestaña Ejecución para ver aquí sus hallazgos.</EstadoVacio>
      )}

      {cargando && detalles.length === 0 && (
        <div className="tarjetas" aria-busy="true" aria-label="Cargando auditorías">
          <div className="esqueleto" />
          <div className="esqueleto" />
          <div className="esqueleto" />
        </div>
      )}

      {!cargando && proyecto && tarjetas.length === 0 && !error && (
        <EstadoVacio titulo="Sin carpetas con errores">Las auditorías de este proyecto no encontraron bloques de error.</EstadoVacio>
      )}

      {tarjetas.length > 0 && (
        <div className="tarjetas" data-testid="lista-tarjetas">
          {tarjetas.map((t) => {
            const estado = estadoDe(t);
            const propio = analisis?.clave === t.clave;
            return (
              <TarjetaCarpeta
                key={t.clave}
                tarjeta={t}
                estado={estado}
                transcurridoMs={propio ? analisis.transcurridoMs + (Date.now() - analisis.recibidoEn) : null}
                motivo={
                  ajustes[t.clave]?.motivo ??
                  (estado === 'fallido' && t.carpeta.claude?.html?.nombre ? `el último informe quedó incompleto (${t.carpeta.claude.html.nombre})` : null)
                }
                alerta={ajustes[t.clave]?.alerta ?? null}
                otraTareaActiva={bloqueoGlobal && !propio}
                cache={cacheBloques.current}
                alProcesar={() => procesar(t)}
                alAbrir={() => abrir(t)}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}
