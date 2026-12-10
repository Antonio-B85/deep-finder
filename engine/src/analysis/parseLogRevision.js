// Parser por stream de los .log que escribe el Módulo 1 (formato de `formatearLog` en output/auditWriter.js).
import fs from 'node:fs';
import readline from 'node:readline';

const CABECERA = /^([^:|]+?)\s*:\s(.*)$/;
const ENCABEZADO_ERROR = /^\[#(\d+)\] patrón: (.*) \| count: (\d+) \| líneas: (.*)$/;
const LINEA_BLOQUE = /^([> ]) +(\d+) \| ?(.*)$/;
const MARCA_TRUNCADO = /^\s+\[bloque truncado/;
const SEPARADOR_BLOQUE = /^-{10,}$/;
const SEPARADOR = /^={10,}$/;

/**
 * Lee un .log de revisión línea a línea y devuelve
 * `{ cabecera: { clave: valor }, errores: [{ n, patronId, count, lineasOcurrencia, masOcurrencias, bloque: [{ numero, texto, disparadora }], truncado }] }`.
 */
export async function parseLogRevision(ruta, { crearStream = fs.createReadStream } = {}) {
  const stream = crearStream(ruta, { encoding: 'utf8' });
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  const resultado = { cabecera: {}, errores: [] };
  let separadores = 0;
  let actual = null;

  try {
    for await (const linea of rl) {
      if (separadores < 3) {
        if (SEPARADOR.test(linea)) separadores++;
        else if (separadores === 2) {
          const m = CABECERA.exec(linea);
          if (m) resultado.cabecera[m[1].trim()] = m[2];
        }
        continue;
      }
      const enc = ENCABEZADO_ERROR.exec(linea);
      if (enc) {
        const lineas = enc[4].replace(/, …$/, '');
        actual = {
          n: Number(enc[1]),
          patronId: enc[2],
          count: Number(enc[3]),
          lineasOcurrencia: lineas ? lineas.split(', ').map(Number) : [],
          masOcurrencias: enc[4].endsWith(', …'),
          bloque: [],
          truncado: false,
        };
        resultado.errores.push(actual);
        continue;
      }
      if (!actual || SEPARADOR_BLOQUE.test(linea)) continue;
      if (MARCA_TRUNCADO.test(linea)) {
        actual.truncado = true;
        continue;
      }
      const lb = LINEA_BLOQUE.exec(linea);
      if (lb) actual.bloque.push({ numero: Number(lb[2]), texto: lb[3], disparadora: lb[1] === '>' });
    }
  } finally {
    rl.close();
    stream.destroy?.();
  }

  if (separadores < 3) throw Object.assign(new Error(`Formato de log de revisión no reconocido: ${ruta}`), { code: 'LOG_INVALIDO' });
  return resultado;
}
