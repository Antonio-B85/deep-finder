// Qué hacer con el nombre de carpeta que entrega el selector nativo del navegador (función pura).
import { nombreArchivo } from '../../utilidades/formato.js';

export const avisoSoloNombre = (nombre) =>
  `El navegador solo entregó el nombre de la carpeta («${nombre}»). Completa o verifica la ruta absoluta en disco si el servidor la requiere.`;

/**
 * @param {string} nombre nombre de la carpeta elegida
 * @param {string[]} rutasConocidas rutas absolutas ya auditadas (del Módulo 3)
 * @param {string} rutaActual texto actual de la barra
 * @returns {{ accion: 'autocompletar', ruta: string }
 *         | { accion: 'elegir', opciones: string[] }
 *         | { accion: 'conservar', ruta: string, aviso: string, sugerencia: string|null }}
 */
export function resolverNombreCarpeta(nombre, rutasConocidas = [], rutaActual = '') {
  const buscado = String(nombre ?? '').trim().toLowerCase();
  const coincidencias = buscado ? rutasConocidas.filter((r) => nombreArchivo(r).toLowerCase() === buscado) : [];
  if (coincidencias.length === 1) return { accion: 'autocompletar', ruta: coincidencias[0] };
  if (coincidencias.length > 1) return { accion: 'elegir', opciones: coincidencias };
  const hayTexto = String(rutaActual ?? '').trim() !== '';
  return {
    accion: 'conservar',
    ruta: hayTexto ? rutaActual : nombre,
    aviso: avisoSoloNombre(nombre),
    sugerencia: hayTexto && rutaActual !== nombre ? nombre : null,
  };
}

/** ¿La ruta escrita figura (sin distinguir mayúsculas) entre las ya auditadas? */
export const esRutaConocida = (ruta, rutasConocidas = []) =>
  rutasConocidas.some((r) => r.toLowerCase() === String(ruta ?? '').trim().toLowerCase());
