// Lectura de una carpeta de auditoría generada por el Módulo 1.
import fs from 'node:fs/promises';
import path from 'node:path';
import { NOMBRE_RESUMEN } from '../output/auditWriter.js';

const NOMBRE_AUDITORIA = /^Auditoria_(\d{6})_(\d{8})_(EXITOSA|FALLIDA|EN_CURSO)(?:_\d+)?$/;

export class AuditoriaInvalidaError extends Error {
  constructor(mensaje, code = 'AUDITORIA_INVALIDA') {
    super(mensaje);
    this.name = 'AuditoriaInvalidaError';
    this.code = code;
  }
}

/**
 * Valida la carpeta y lee `resumen_auditoria.json`.
 * Devuelve `{ rutaAuditoria, nombreCarpeta, estadoCarpeta, resumen }`.
 */
export async function leerAuditoria(rutaAuditoria) {
  const ruta = path.resolve(String(rutaAuditoria ?? ''));
  const nombreCarpeta = path.basename(ruta);
  const m = NOMBRE_AUDITORIA.exec(nombreCarpeta);
  if (m?.[3] === 'EN_CURSO') {
    throw new AuditoriaInvalidaError(`La auditoría sigue en curso o quedó interrumpida: ${ruta}`, 'AUDITORIA_EN_CURSO');
  }

  let st;
  try {
    st = await fs.stat(ruta);
  } catch (e) {
    throw new AuditoriaInvalidaError(`No existe la carpeta de auditoría: ${ruta} (${e.code ?? e.message})`, 'AUDITORIA_NO_EXISTE');
  }
  if (!st.isDirectory()) throw new AuditoriaInvalidaError(`No es una carpeta: ${ruta}`, 'AUDITORIA_NO_EXISTE');

  const rutaResumen = path.join(ruta, NOMBRE_RESUMEN);
  let texto;
  try {
    texto = await fs.readFile(rutaResumen, 'utf8');
  } catch (e) {
    throw new AuditoriaInvalidaError(`Falta ${NOMBRE_RESUMEN} en ${ruta} (${e.code ?? e.message})`, 'SIN_RESUMEN');
  }
  let resumen;
  try {
    resumen = JSON.parse(texto.replace(/^﻿/, ''));
  } catch (e) {
    throw new AuditoriaInvalidaError(`${NOMBRE_RESUMEN} no es JSON válido: ${e.message}`, 'SIN_RESUMEN');
  }
  if (!Array.isArray(resumen?.carpetasConErrores)) {
    throw new AuditoriaInvalidaError(`${NOMBRE_RESUMEN} no contiene "carpetasConErrores"`, 'SIN_RESUMEN');
  }
  return { rutaAuditoria: ruta, nombreCarpeta, estadoCarpeta: m?.[3] ?? resumen.estado ?? null, resumen };
}
