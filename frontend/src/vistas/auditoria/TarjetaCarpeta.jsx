// Tarjeta colapsable de una carpeta con errores dentro de una auditoría.
import { useState } from 'react';
import { IconoDestellos } from '../../componentes/IconoDestellos.jsx';
import { IconoEnlaceExterno } from '../../componentes/IconoEnlaceExterno.jsx';
import { Insignia } from '../../componentes/Insignia.jsx';
import { fechaHora, mmss, numero, rutaVisible } from '../../utilidades/formato.js';
import { accionesCarpeta, estadoCarpeta } from './estadosCarpeta.js';
import { ListaArchivos } from './ListaArchivos.jsx';

export function TarjetaCarpeta({ tarjeta, estado, transcurridoMs, motivo, alerta, otraTareaActiva, cache, alProcesar, alAbrir }) {
  const [abierta, setAbierta] = useState(false);
  const { auditoria, carpeta } = tarjeta;
  const desc = estadoCarpeta(estado);
  const { puedeProcesar, puedeAbrir } = accionesCarpeta(estado, { hayHtml: Boolean(carpeta.claude?.html?.url), otraTareaActiva });
  const idCuerpo = `cuerpo-${tarjeta.clave.replace(/[^a-z0-9]+/gi, '-')}`;
  const ruta = rutaVisible(carpeta.rutaRelativa);

  return (
    <article className={`tarjeta ${desc.clase}`} data-testid="tarjeta-carpeta" data-clave={tarjeta.clave} aria-label={`Carpeta ${ruta}`}>
      <div className="tarjeta__cabecera">
        <button type="button" className="tarjeta__alternar" aria-expanded={abierta} aria-controls={idCuerpo} onClick={() => setAbierta((v) => !v)}>
          <span className="tarjeta__ruta" data-testid="tarjeta-ruta">
            {ruta}
          </span>
          <span className="tarjeta__meta" data-testid="tarjeta-fecha">
            FECHA HORA {fechaHora(auditoria.timestamp)}
          </span>
          <span className="tarjeta__meta tarjeta__meta--recorte" title={auditoria.nombre}>
            {auditoria.nombre}
          </span>
          <span className="tarjeta__recuentos">
            {numero(carpeta.totales?.archivos)} archivos .log · {numero(carpeta.totales?.erroresUnicos)} errores únicos ·{' '}
            {numero(carpeta.totales?.ocurrencias)} ocurrencias
          </span>
        </button>
        <div className="tarjeta__acciones">
          <span className="tarjeta__estado">
            <span className="tarjeta__estado-etiqueta">
              Estado
            </span>
            <span data-testid="estado-carpeta">
              <Insignia clase={desc.clase} pulso={estado === 'procesando'}>
                {desc.etiqueta}
                {estado === 'procesando' && transcurridoMs != null && <span data-testid="transcurrido"> · {mmss(transcurridoMs)}</span>}
              </Insignia>
            </span>
          </span>
          <button type="button" className="boton boton--primario" disabled={!puedeProcesar} onClick={alProcesar}>
            <IconoDestellos />
            {estado === 'procesando' ? 'Procesando…' : 'Procesar'}
          </button>
          <button type="button" className="boton" disabled={!puedeAbrir} onClick={alAbrir}>
            Abrir HTML
            <IconoEnlaceExterno />
          </button>
        </div>
      </div>
      {estado === 'fallido' && motivo && (
        <p className="tarjeta__motivo" data-testid="motivo">
          Motivo: {motivo}
        </p>
      )}
      {alerta && (
        <p className="tarjeta__alerta" role="alert">
          {alerta}
        </p>
      )}
      {abierta && (
        <div id={idCuerpo} className="tarjeta__cuerpo">
          <ListaArchivos proyecto={auditoria.proyecto} auditoria={auditoria.nombre} archivos={carpeta.archivos ?? []} cache={cache} />
        </div>
      )}
    </article>
  );
}
