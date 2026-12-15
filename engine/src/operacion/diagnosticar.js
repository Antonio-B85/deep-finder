#!/usr/bin/env node
// npm run diagnostico -- [--salida <carpeta base>] [--config <json>]. Sale con 1 solo si algo impide arrancar.
import { comprobarFrontend, comprobarWsl, diagnosticarBase, formatear, RAIZ_REPO } from './diagnostico.js';

const opciones = {};
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--salida') opciones.outputBase = argv[++i];
  else if (argv[i] === '--config') opciones.rutaConfig = argv[++i];
  else {
    console.error('Uso: npm run diagnostico -- [--salida <carpeta base>] [--config <json>]');
    process.exit(2);
  }
}

console.log('Diagnóstico de Deep Finder\n');
const { resultados, claude } = await diagnosticarBase(opciones);
resultados.push(await comprobarFrontend(RAIZ_REPO));
if (claude) resultados.push(await comprobarWsl(claude));
const aplicables = resultados.filter(Boolean);
for (const r of aplicables) console.log(formatear(r));
process.exitCode = aplicables.some((r) => r.nivel === 'error') ? 1 : 0;
