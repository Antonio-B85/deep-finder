#!/usr/bin/env node
// Entrada manual del motor: node engine/src/cli.js "<carpeta>" [--config <json>] [--salida <carpeta base>]
import { runAudit } from './audit/runAudit.js';

function leerArgumentos(argv) {
  const opciones = {};
  const posicionales = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--config') opciones.rutaConfig = argv[++i];
    else if (argv[i] === '--salida') opciones.outputBase = argv[++i];
    else posicionales.push(argv[i]);
  }
  return { ...opciones, rutaAplicativo: posicionales[0] };
}

const opciones = leerArgumentos(process.argv.slice(2));
if (!opciones.rutaAplicativo) {
  console.error('Uso: node engine/src/cli.js "<carpeta del aplicativo>" [--config <json>] [--salida <carpeta base>]');
  process.exit(2);
}

const r = await runAudit(opciones);
const t = r.totales;
console.log(`Auditoría ${r.estado}: ${r.rutaSalida ?? '(sin carpeta de salida)'}`);
console.log(
  `Archivos: ${t.archivosEncontrados} encontrados, ${t.archivosRevisados} revisados, ` +
    `${t.archivosConErrores} con errores, ${t.revisionesIncompletas} incompletos`,
);
console.log(`Errores: ${t.erroresUnicos} únicos, ${t.ocurrencias} ocurrencias`);
if (r.advertencias.length) console.log(`Advertencias: ${r.advertencias.length} (ver resumen_auditoria.json)`);
if (r.error) console.error(`Error: ${r.error.mensaje}`);
process.exitCode = r.estado === 'EXITOSA' ? 0 : 1;
