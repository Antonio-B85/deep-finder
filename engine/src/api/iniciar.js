#!/usr/bin/env node
// Entrada del Módulo 3: npm run servidor -- [--salida <carpeta base>] [--config <json>] [--puerto <n>]
import { arrancarServidor, instalarCierre } from './arranque.js';

const USO = 'Uso: npm run servidor -- [--salida <carpeta base>] [--config <json>] [--puerto <n>]';

function leerArgumentos(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--salida') o.outputBase = argv[++i];
    else if (argv[i] === '--config') o.rutaConfig = argv[++i];
    else if (argv[i] === '--puerto') o.puerto = Number(argv[++i]);
    else {
      console.error(USO);
      process.exit(2);
    }
  }
  return o;
}

try {
  const { servidor, rastreador, puerto } = await arrancarServidor(leerArgumentos(process.argv.slice(2)));
  instalarCierre({ servidor, rastreador });
  console.log(`Deep Finder API en http://127.0.0.1:${puerto}/api (salida: ${servidor.deepFinder.outputBase})`);
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
