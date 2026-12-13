// KPIs agregados (`metricas` del Módulo 3). El color nunca es la única señal: cada valor lleva su etiqueta.
import { numero } from '../../utilidades/formato.js';
import { textoTendencia } from './serie.js';

const decimal = (n) => (n === null || n === undefined ? '—' : Number(n).toLocaleString('es-ES', { maximumFractionDigits: 2 }));

function Kpi({ id, etiqueta, valor, detalle }) {
  return (
    <div className="kpi" data-testid={`kpi-${id}`}>
      <span className="kpi__etiqueta">{etiqueta}</span>
      <span className="kpi__valor">{valor}</span>
      {detalle && <span className="kpi__detalle">{detalle}</span>}
    </div>
  );
}

export function TarjetasKpi({ metricas }) {
  const m = metricas ?? {};
  const t = textoTendencia(m.tendencia ?? null);
  return (
    <div className="kpis" aria-label="Indicadores clave">
      <Kpi id="auditorias" etiqueta="Auditorías" valor={numero(m.auditorias)} detalle={`${numero(m.exitosas)} exitosas · ${numero(m.fallidas)} fallidas`} />
      <Kpi id="errores-unicos" etiqueta="Errores únicos" valor={numero(m.erroresUnicos)} />
      <Kpi id="ocurrencias" etiqueta="Ocurrencias" valor={numero(m.ocurrencias)} />
      <Kpi id="promedio" etiqueta="Promedio por auditoría" valor={decimal(m.promedioOcurrencias)} detalle="ocurrencias (solo auditorías con datos)" />
      <Kpi id="incompletas" etiqueta="Revisiones incompletas" valor={numero(m.revisionesIncompletas)} />
      <Kpi
        id="tendencia"
        etiqueta="Tendencia"
        valor={
          <span className={`tendencia tendencia--${m.tendencia ?? 'nula'}`}>
            <span aria-hidden="true">{t.simbolo}</span> {t.texto}
          </span>
        }
        detalle="primera frente a última auditoría con datos"
      />
    </div>
  );
}
