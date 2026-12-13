// Advertencias del histórico (`advertencias[]` del Módulo 3), mostradas de forma discreta.
const TEXTOS = {
  SIN_RESUMEN: 'sin resumen_auditoria.json (no cuenta en el histórico)',
  SIN_FECHA: 'sin fecha válida (no cuenta en el histórico)',
  IDENTIDAD_INVALIDA: 'un log con ruta no válida se omitió',
  NOMBRE_NO_RECONOCIDO: 'nombre de carpeta no reconocido',
  FECHA_INVALIDA: 'una fecha del resumen no es válida (se usó otra fuente)',
  FECHA_INCONSISTENTE: 'la fecha del resumen no coincide con el nombre de la carpeta',
};

export function AvisosHistorico({ advertencias }) {
  if (!advertencias?.length) return null;
  return (
    <details className="avisos" data-testid="avisos-historico">
      <summary className="pista pista--aviso">Avisos del histórico ({advertencias.length})</summary>
      <ul className="avisos__lista">
        {advertencias.map((a, i) => (
          <li key={`${a.auditoria}-${a.code}-${i}`} className="pista">
            <span className="avisos__codigo">{a.code}</span> · {a.auditoria ?? 'proyecto'}: {TEXTOS[a.code] ?? 'aviso sin descripción'}
          </li>
        ))}
      </ul>
    </details>
  );
}
