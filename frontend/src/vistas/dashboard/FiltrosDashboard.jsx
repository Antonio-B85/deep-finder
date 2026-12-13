// Filtros cruzados del Dashboard: Proyecto + Archivo de log normalizado + Período (tipo y valor).
import { PERIODO_HISTORICO, TIPOS_PERIODO, opcionesPeriodo, tipoPeriodo, valorPorDefecto } from './periodo.js';

export function FiltrosDashboard({ proyectos, proyecto, catalogo, log, periodo, cargando, alCambiarProyecto, alCambiarLog, alCambiarPeriodo, alActualizar }) {
  const tipo = tipoPeriodo(periodo) ?? 'historico';
  const opciones = tipo === 'historico' ? [] : opcionesPeriodo(catalogo?.fechas, tipo);
  const logs = catalogo?.logs ?? [];
  const sinCatalogo = !catalogo;

  return (
    <div className="panel filtros" role="group" aria-label="Filtros del Dashboard">
      <div className="filtros__fila">
        <div className="campo filtros__campo">
          <label className="campo__etiqueta" htmlFor="dash-proyecto">
            Proyecto
          </label>
          <select
            id="dash-proyecto"
            className="selector"
            value={proyecto}
            disabled={!proyectos?.length}
            onChange={(e) => alCambiarProyecto(e.target.value)}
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
          <label className="campo__etiqueta" htmlFor="dash-log">
            Archivo de log
          </label>
          <select id="dash-log" className="selector" value={log} disabled={sinCatalogo} onChange={(e) => alCambiarLog(e.target.value)}>
            <option value="todos">Todos los logs</option>
            {logs.map((l) => (
              <option key={l.clave} value={l.clave} title={l.ruta}>
                {l.ruta}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="filtros__fila">
        <div className="campo filtros__campo filtros__campo--corto">
          <label className="campo__etiqueta" htmlFor="dash-periodo-tipo">
            Período
          </label>
          <select
            id="dash-periodo-tipo"
            className="selector"
            value={tipo}
            disabled={sinCatalogo}
            onChange={(e) => alCambiarPeriodo(valorPorDefecto(catalogo?.fechas, e.target.value))}
          >
            {TIPOS_PERIODO.map((t) => (
              <option key={t.id} value={t.id} disabled={t.id !== 'historico' && !opcionesPeriodo(catalogo?.fechas, t.id).length}>
                {t.etiqueta}
              </option>
            ))}
          </select>
        </div>
        <div className="campo filtros__campo filtros__campo--corto">
          <label className="campo__etiqueta" htmlFor="dash-periodo-valor">
            Fecha
          </label>
          <select
            id="dash-periodo-valor"
            className="selector"
            value={tipo === 'historico' ? PERIODO_HISTORICO : periodo}
            disabled={sinCatalogo || tipo === 'historico'}
            onChange={(e) => alCambiarPeriodo(e.target.value)}
          >
            {tipo === 'historico' ? (
              <option value={PERIODO_HISTORICO}>Todas las fechas</option>
            ) : (
              opciones.map((o) => (
                <option key={o.valor} value={o.valor}>
                  {o.etiqueta}
                </option>
              ))
            )}
          </select>
        </div>
      </div>
      <button type="button" className="boton" disabled={cargando || !proyecto} onClick={alActualizar}>
        {cargando ? 'Actualizando…' : 'Actualizar'}
      </button>
    </div>
  );
}
