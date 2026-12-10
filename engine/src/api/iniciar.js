#!/usr/bin/env node
// Entrada del Módulo 3: npm run servidor -- [--salida <carpeta base>] [--config <json>] [--puerto <n>]
import { RUTA_CONFIG_POR_DEFECTO } from '../config/loadConfig.js';
import { leerConfigServidor } from './servicios/configServicio.js';
import { crearServidor } from './servidor.js';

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

const args = leerArgumentos(process.argv.slice(2));
const rutaConfig = args.rutaConfig ?? RUTA_CONFIG_POR_DEFECTO;
let servidorCfg;
try {
  servidorCfg = await leerConfigServidor(rutaConfig);
} catch (e) {
  console.error(`Configuración inválida: ${e.message}`);
  process.exit(1);
}
const puerto = Number.isInteger(args.puerto) ? args.puerto : servidorCfg.puerto;

const servidor = crearServidor({ outputBase: args.outputBase, rutaConfig, servidor: servidorCfg });
servidor.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `El puerto ${puerto} ya está en uso.` : `Error del servidor: ${e.message}`);
  process.exit(1);
});
servidor.listen(puerto, '127.0.0.1', () => {
  console.log(`Deep Finder API en http://127.0.0.1:${puerto}/api (salida: ${servidor.deepFinder.outputBase})`);
});

let cerrando = false;
process.on('SIGINT', async () => {
  if (cerrando) {
    console.log('Cierre forzado: una auditoría interrumpida queda como Auditoria_..._EN_CURSO.');
    process.exit(130);
  }
  cerrando = true;
  const gestor = servidor.deepFinder.gestor;
  if (gestor.activa) console.log('Esperando a que termine la tarea en curso (Ctrl+C otra vez para forzar)…');
  await gestor.esperarActiva();
  servidor.close(() => process.exit(0));
  servidor.closeAllConnections?.();
});
