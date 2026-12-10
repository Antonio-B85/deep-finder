// Escritura de la carpeta de auditoría (CLAUDE.md §4).
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  baseNombreLog,
  nombreCarpetaAuditoria,
  nombreLogSalida,
  rutaRelativaSegura,
  sanitizeName,
} from '../naming/naming.js';
import { crearArchivoExclusivo, crearCarpetaExclusiva, renombrarSinSobrescribir } from './archivoExclusivo.js';

const SEPARADOR = '='.repeat(72);
const SEPARADOR_BLOQUE = '-'.repeat(72);
export const NOMBRE_RESUMEN = 'resumen_auditoria.json';

export class EscritorAuditoria {
  #nombresUsados = new Map(); // carpeta de salida → Set de nombres base usados

  constructor({ outputBase, nombrePrograma, hora, fecha }) {
    this.outputBase = outputBase;
    this.nombrePrograma = nombrePrograma;
    this.hora = hora;
    this.fecha = fecha;
    this.dirPrograma = path.join(outputBase, nombrePrograma);
    this.dirTrabajo = null;
  }

  /** Crea `<base>\<programa>\Auditoria_<HORA>_<FECHA>_EN_CURSO`. */
  async iniciar() {
    await fs.mkdir(this.dirPrograma, { recursive: true });
    this.dirTrabajo = await crearCarpetaExclusiva(
      this.dirPrograma,
      nombreCarpetaAuditoria(this.hora, this.fecha, 'EN_CURSO'),
    );
    return this.dirTrabajo;
  }

  /** Escribe el .log de un archivo con errores y devuelve su ruta relativa a la auditoría. */
  async escribirLog({ archivo, resultado, cabecera }) {
    const carpetaRelativa = rutaRelativaSegura(path.dirname(archivo.rutaRelativa));
    const dir = path.join(this.dirTrabajo, carpetaRelativa);
    await fs.mkdir(dir, { recursive: true });

    const nombreBase = this.#nombreBaseUnico(dir, archivo.nombre);
    const nombre = nombreLogSalida(nombreBase, this.hora, this.fecha, resultado.estado);
    const ruta = await crearArchivoExclusivo(dir, nombre, formatearLog({ archivo, resultado, cabecera }));
    return path.relative(this.dirTrabajo, ruta);
  }

  async escribirResumen(resumen) {
    const ruta = await crearArchivoExclusivo(this.dirTrabajo, NOMBRE_RESUMEN, `${JSON.stringify(resumen, null, 2)}\n`);
    return path.relative(this.dirTrabajo, ruta);
  }

  /** Renombra la carpeta de trabajo a `_EXITOSA` / `_FALLIDA` y devuelve la ruta final. */
  async finalizar(estado) {
    const final = await renombrarSinSobrescribir(
      this.dirTrabajo,
      this.dirPrograma,
      nombreCarpetaAuditoria(this.hora, this.fecha, estado),
    );
    this.dirTrabajo = final;
    return final;
  }

  // app.log y app.txt en la misma carpeta → "app" y "app_txt".
  #nombreBaseUnico(dir, nombreArchivo) {
    const clave = dir.toLowerCase();
    if (!this.#nombresUsados.has(clave)) this.#nombresUsados.set(clave, new Set());
    const usados = this.#nombresUsados.get(clave);
    let base = baseNombreLog(nombreArchivo);
    if (usados.has(base.toLowerCase())) {
      const ext = path.extname(nombreArchivo).replace(/^\./, '');
      base = sanitizeName(ext ? `${base}_${ext}` : `${base}_dup`);
      for (let i = 2; usados.has(base.toLowerCase()); i++) base = `${base.replace(/_\d+$/, '')}_${i}`;
    }
    usados.add(base.toLowerCase());
    return base;
  }
}

export function formatearLog({ archivo, resultado, cabecera }) {
  const ocurrencias = resultado.errores.reduce((total, e) => total + e.count, 0);
  const lineas = [
    SEPARADOR,
    'DEEP FINDER — Revisión de log',
    SEPARADOR,
    `Programa          : ${cabecera.programa}`,
    `Archivo origen    : ${archivo.rutaRelativa}`,
    `Ruta absoluta     : ${archivo.rutaAbsoluta}`,
    `Fecha auditoría   : ${cabecera.fechaLegible}`,
    `Estado revisión   : ${resultado.estado}`,
  ];
  if (resultado.motivoIncompleta) lineas.push(`Motivo            : ${resultado.motivoIncompleta}`);
  lineas.push(
    `Líneas leídas     : ${resultado.lineasLeidas}`,
    `Patrones activos  : ${cabecera.patronesActivos.join(', ')}`,
    `Parámetros        : ${Object.entries(cabecera.parametros)
      .map(([k, v]) => `${k}=${v}`)
      .join(', ')}`,
    `Errores únicos    : ${resultado.errores.length} (ocurrencias totales: ${ocurrencias})`,
    SEPARADOR,
    '',
  );

  let mayorNumero = 0;
  for (const e of resultado.errores) for (const l of e.primerBloque.lineas) mayorNumero = Math.max(mayorNumero, l.numero);
  const ancho = String(mayorNumero).length;
  resultado.errores.forEach((error, i) => {
    const masLineas = error.count > error.lineasOcurrencia.length ? ', …' : '';
    lineas.push(
      `[#${i + 1}] patrón: ${error.patronId} | count: ${error.count} | líneas: ${error.lineasOcurrencia.join(', ')}${masLineas}`,
      SEPARADOR_BLOQUE,
    );
    const { lineas: lineasBloque, indiceDisparadora, truncado } = error.primerBloque;
    lineasBloque.forEach((l, j) => {
      const marca = j === indiceDisparadora ? '>' : ' ';
      lineas.push(`${marca} ${String(l.numero).padStart(ancho)} | ${l.texto}`);
    });
    if (truncado) lineas.push(`  [bloque truncado a ${lineasBloque.length} líneas (maxLineasBloque)]`);
    lineas.push('');
  });
  return `${lineas.join('\n')}\n`;
}
