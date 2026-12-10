// Decide qué archivos se inspeccionan: extensión de log válida y contenido de texto.
import fs from 'node:fs/promises';
import path from 'node:path';

const BYTES_DETECCION_BINARIO = 8192;
// app.log.1, app.log.20261207, app.log.2026-12-07
const SUFIJO_ROTACION = /^(.+)\.(\d+|\d{4}-\d{2}-\d{2})$/;

/** true si la extensión es de log (o es un log rotado de una extensión válida). */
export function esExtensionValida(nombreArchivo, config) {
  const nombre = nombreArchivo.toLowerCase();
  if (config.extensionesValidas.includes(path.extname(nombre))) return true;
  if (config.aceptarLogsRotados) {
    const m = SUFIJO_ROTACION.exec(nombre);
    if (m && config.extensionesValidas.includes(path.extname(m[1]))) return true;
  }
  return false;
}

/** true si los primeros 8 KB contienen un byte 0x00. */
export async function esBinario(ruta) {
  const fh = await fs.open(ruta, 'r');
  try {
    const buffer = Buffer.alloc(BYTES_DETECCION_BINARIO);
    const { bytesRead } = await fh.read(buffer, 0, BYTES_DETECCION_BINARIO, 0);
    return buffer.subarray(0, bytesRead).includes(0);
  } finally {
    await fh.close();
  }
}
