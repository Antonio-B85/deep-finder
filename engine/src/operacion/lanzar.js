#!/usr/bin/env node
// Entrada del lanzador: bin\deep-finder.cmd o npm start. Comprueba Node antes de importar el resto del código.
if (Number.parseInt(process.versions.node, 10) < 20) {
  console.error(`Deep Finder necesita Node.js 20 o superior (versión actual: ${process.versions.node}).`);
  process.exit(1);
}
const { lanzar } = await import('./lanzador.js');
const { codigo } = await lanzar(process.argv.slice(2));
if (codigo !== undefined) process.exit(codigo);
