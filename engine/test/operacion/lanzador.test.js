// Pruebas del Módulo 5: flujo del lanzador con navegador, compilador y WSL inyectados, y el .cmd real.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { abrirNavegador } from '../../src/operacion/abrirNavegador.js';
import { RAIZ_REPO } from '../../src/operacion/diagnostico.js';
import { lanzar, leerArgumentos } from '../../src/operacion/lanzador.js';
import { crearTmp } from '../helpers.js';
import { crearConfig } from '../api/apiHelpers.js';

async function montar(t, { compilacion = 0 } = {}) {
  const raiz = await crearTmp(t);
  const f = (...p) => path.join(raiz, 'frontend', ...p);
  await fs.mkdir(f('node_modules'), { recursive: true });
  await fs.mkdir(f('src'));
  const rutaConfig = await crearConfig(raiz);
  const abiertos = [];
  const mensajes = [];
  const fallos = [];
  const d = {
    raiz,
    proceso: new EventEmitter(),
    log: (m) => mensajes.push(m),
    errores: (m) => fallos.push(m),
    abrir: async (url) => abiertos.push(url) > 0,
    comprobarWsl: async () => null,
    compilar: async () => {
      await fs.mkdir(f('dist', 'assets'), { recursive: true });
      await fs.writeFile(f('dist', 'assets', 'a.js'), 'x');
      await fs.writeFile(f('dist', 'index.html'), '<script src="/assets/a.js"></script>');
      return compilacion;
    },
  };
  const args = ['--salida', path.join(raiz, 'Deep Finder'), '--config', rutaConfig, '--puerto', '0'];
  const abrir = async (extra = [], cambios = {}) => {
    const r = await lanzar([...args, ...extra], { ...d, ...cambios });
    if (r.servidor) {
      t.after(() => {
        r.servidor.closeAllConnections();
        r.servidor.close();
      });
    }
    return r;
  };
  return { abrir, abiertos, mensajes, fallos };
}

test('argumentos: válidos, incompletos y desconocidos', () => {
  assert.deepEqual(leerArgumentos(['--puerto', '4800', '--sin-navegador']), { navegador: false, puerto: 4800 });
  for (const malos of [['--puerto'], ['--puerto', 'abc'], ['--otro', 'x']]) assert.equal(leerArgumentos(malos), null);
});

test('compila si falta, arranca, sirve la interfaz y abre el navegador en la URL unificada', async (t) => {
  const { abrir, abiertos } = await montar(t);
  const r = await abrir();
  const url = `http://127.0.0.1:${r.puerto}`;
  assert.deepEqual(abiertos, [url]);
  assert.equal((await fetch(url)).status, 200);
  assert.equal((await fetch(`${url}/api/salud`)).status, 200);

  // Segunda apertura con el servidor en marcha: solo abre el navegador.
  const otra = await abrir(['--puerto', String(r.puerto)], { compilar: assert.fail });
  assert.deepEqual(otra, { codigo: 0 });
  assert.deepEqual(abiertos, [url, url]);
});

test('compilación fallida: código 1, sin servidor ni navegador', async (t) => {
  const { abrir, abiertos, fallos } = await montar(t, { compilacion: 1 });
  assert.deepEqual(await abrir(), { codigo: 1 });
  assert.deepEqual(abiertos, []);
  assert.match(fallos[0], /No se pudo compilar la interfaz/);
});

test('avisos de Claude y de WSL no impiden abrir; sin navegador muestra la URL', async (t) => {
  const { abrir, mensajes } = await montar(t);
  const r = await abrir([], {
    abrir: async () => false,
    comprobarWsl: async () => ({ id: 'Claude en WSL', nivel: 'aviso', detalle: 'no existe', sugerencia: null }),
  });
  await r.wsl;
  assert.ok(r.servidor.listening);
  const texto = mensajes.join('\n');
  assert.match(texto, /\[AVISO\] Claude CLI/);
  assert.match(texto, /\[AVISO\] Claude en WSL/);
  assert.ok(texto.includes(`No se pudo abrir el navegador. Abre esta dirección: http://127.0.0.1:${r.puerto}`));
});

test('puerto ocupado por otro programa: lo explica y no abre nada', async (t) => {
  const ajeno = http.createServer((_q, s) => s.end('otro'));
  await new Promise((r) => ajeno.listen(0, '127.0.0.1', r));
  t.after(() => ajeno.close());
  const { abrir, abiertos, fallos } = await montar(t);
  assert.deepEqual(await abrir(['--puerto', String(ajeno.address().port)]), { codigo: 1 });
  assert.match(fallos[0], /otro programa.*--puerto/);
  assert.deepEqual(abiertos, []);
});

test('navegador: rundll32 sin shell; si no se puede lanzar devuelve false', async () => {
  const simular = (evento) => {
    const llamada = {};
    const spawnFn = (archivo, args, opciones) => {
      Object.assign(llamada, { archivo, args, opciones });
      const hijo = Object.assign(new EventEmitter(), { unref() {} });
      process.nextTick(() => hijo.emit(evento, new Error('x')));
      return hijo;
    };
    return { llamada, resultado: abrirNavegador('http://127.0.0.1:1', { spawnFn, plataforma: 'win32' }) };
  };
  const bien = simular('spawn');
  assert.equal(await bien.resultado, true);
  assert.match(bien.llamada.archivo, /rundll32\.exe$/);
  assert.deepEqual(bien.llamada.args, ['url.dll,FileProtocolHandler', 'http://127.0.0.1:1']);
  assert.equal(bien.llamada.opciones.shell, false);
  assert.equal(await simular('error').resultado, false);
});

test('bin\\deep-finder.cmd ejecuta el lanzador desde cualquier carpeta y propaga el código', async (t) => {
  const tmp = await crearTmp(t);
  const cmd = path.join(RAIZ_REPO, 'bin', 'deep-finder.cmd');
  const contenido = await fs.readFile(cmd);
  assert.ok(contenido.every((b) => b < 128), 'solo ASCII');
  // Configuración ilegible: recorre .cmd → node → lanzador y termina sin compilar ni abrir nada.
  const rutaConfig = path.join(tmp, 'mala config.json');
  await fs.writeFile(rutaConfig, '{ roto');
  const hijo = spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `""${cmd}" --sin-navegador --config "${rutaConfig}""`], {
    cwd: tmp,
    windowsHide: true,
    windowsVerbatimArguments: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let salida = '';
  hijo.stdout.on('data', (c) => (salida += c));
  hijo.stderr.on('data', (c) => (salida += c));
  const codigo = await new Promise((r) => hijo.once('close', r));
  assert.equal(codigo, 1, salida);
  assert.match(salida, /Configuración inválida/);
  assert.match(salida, /Deep Finder no pudo continuar \(codigo 1\)/);
});
