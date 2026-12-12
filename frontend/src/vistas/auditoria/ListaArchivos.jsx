import { useState } from 'react';
import { nombreArchivo, numero } from '../../utilidades/formato.js';
import { BloquesLog } from './BloquesLog.jsx';

function Archivo({ proyecto, auditoria, archivo, cache }) {
  const [abierto, setAbierto] = useState(false);
  const nombre = nombreArchivo(archivo.log) || nombreArchivo(archivo.origen);
  return (
    <li className="archivo">
      <button type="button" className="archivo__cabecera" aria-expanded={abierto} onClick={() => setAbierto((v) => !v)}>
        <span>
          <span className="archivo__nombre">{nombre}</span>
          <br />
          <span className="archivo__origen">Origen: {archivo.origen ?? 'desconocido'}</span>
        </span>
        <span className="archivo__datos">
          {numero(archivo.erroresUnicos)} errores · {numero(archivo.ocurrencias)} ocurrencias · revisión{' '}
          {archivo.estadoRevision ?? '—'}
        </span>
      </button>
      {abierto && archivo.origen && (
        <BloquesLog proyecto={proyecto} auditoria={auditoria} origen={archivo.origen} cache={cache} />
      )}
    </li>
  );
}

export function ListaArchivos({ proyecto, auditoria, archivos, cache }) {
  return (
    <ul className="tarjetas" style={{ listStyle: 'none', margin: 0, padding: 0 }} aria-label="Archivos .log auditados">
      {archivos.map((a) => (
        <Archivo key={a.log ?? a.origen} proyecto={proyecto} auditoria={auditoria} archivo={a} cache={cache} />
      ))}
    </ul>
  );
}
