#!/usr/bin/env node
// Entrada manual del Módulo 2:
// node engine/src/analizar.js "<carpeta Auditoria_...>" [--carpeta <rel>] [--log <rel>] [--bloque <n>] [--config <json>]
import { runAnalisis } from './analysis/runAnalisis.js';

const USO =
  'Uso: node engine/src/analizar.js "<carpeta Auditoria_...>" [--carpeta <rel>] [--log <rel>] [--bloque <n>] [--config <json>]';

function leerArgumentos(argv) {
  const opciones = {};
  const posicionales = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--config') opciones.rutaConfig = argv[++i];
    else if (argv[i] === '--carpeta') opciones.carpeta = argv[++i] ?? '';
    else if (argv[i] === '--log') opciones.log = argv[++i];
    else if (argv[i] === '--bloque') opciones.bloque = Number(argv[++i]);
    else posicionales.push(argv[i]);
  }
  return { ...opciones, rutaAuditoria: posicionales[0] };
}

const opciones = leerArgumentos(process.argv.slice(2));
if (!opciones.rutaAuditoria || (opciones.bloque !== undefined && (!opciones.log || !Number.isInteger(opciones.bloque)))) {
  console.error(USO);
  console.error('--bloque requiere --log y un número entero.');
  process.exit(2);
}

try {
  const r = await runAnalisis(opciones);
  for (const rep of r.reportes) {
    console.log(`[${rep.estado}] ${rep.carpetaRelativa || 'RAIZ'} → ${rep.ruta}`);
    for (const m of rep.motivosIncompleta) console.log(`    - ${m}`);
  }
  const incompletas = r.reportes.filter((x) => x.estado !== 'COMPLETA').length;
  console.log(`Reportes: ${r.reportes.length} (${incompletas} incompletos)`);
  process.exitCode = incompletas ? 1 : 0;
} catch (e) {
  console.error(`Error: ${e.message}`);
  process.exitCode = 1;
}
