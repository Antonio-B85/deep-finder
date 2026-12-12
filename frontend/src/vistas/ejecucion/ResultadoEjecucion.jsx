// Mensaje final de la auditoría (Módulo 1). Colores desde tokens.css vía clases estado--*.
export function ResultadoEjecucion({ fase, alIrAuditoria, alAceptar }) {
  if (fase === 'exitosa') {
    return (
      <div className="resultado estado--completado" role="status">
        <p className="resultado__titulo" data-testid="resultado-titulo">
          Auditoría Exitosa
        </p>
        <button type="button" className="boton boton--primario" onClick={alIrAuditoria}>
          Ir a Auditoría
        </button>
      </div>
    );
  }
  if (fase === 'fallida') {
    return (
      <div className="resultado estado--fallido" role="alert">
        <p className="resultado__titulo" data-testid="resultado-titulo">
          Auditoría Fallida
        </p>
        <p>Por favor vuelva a intentarlo</p>
        <button type="button" className="boton" onClick={alAceptar} aria-label="Aceptar y cerrar el resultado">
          Aceptar
        </button>
      </div>
    );
  }
  return null;
}
