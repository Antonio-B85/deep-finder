// Pruebas del Módulo 5: arranque compartido y cierre (SIGINT, SIGTERM, SIGHUP) con procesos reales del Claude falso.
// En Windows no se puede enviar un Ctrl+C real a otro proceso: las señales se emiten sobre un `proceso` inyectado.
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { arrancarServidor, instalarCierre } from '../../src/api/arranque.js';
import { crearTmp } from '../helpers.js';
import { crearConfig } from './apiHelpers.js';

const FAKE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../fixtures/fake-claude.mjs');

const LENTO = `
process.stdin.resume();
setTimeout(() => {
  process.stdout.write(JSON.stringify({ type: 'result', is_error: false, result: '## Listo' }));
  process.exit(0);
}, 1500);
`;

const vivo = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

async function esperarA(condicion, que, ms = 10_000) {
  const fin = Date.now() + ms;
  while (!condicion()) {
    if (Date.now() > fin) throw new Error(`Tiempo agotado: ${que}`);
    await new Promise((r) => setTimeout(r, 20));
  }
}

async function montar(t, argumentosPrevios) {
  const tmp = await crearTmp(t);
  const app = path.join(tmp, 'app');
  await fs.mkdir(app);
  await fs.writeFile(path.join(app, 'a.log'), 'INFO x\nERROR fallo\n');
  await fs.writeFile(path.join(tmp, 'lento.mjs'), LENTO);
  const previos = argumentosPrevios === 'lento' ? [path.join(tmp, 'lento.mjs')] : [FAKE, '--modo', 'colgado'];
  const rutaConfig = await crearConfig(tmp, { claude: { comando: process.execPath, argumentosPrevios: previos, timeoutSegundos: 60 } });
  const { servidor, rastreador, puerto } = await arrancarServidor({ outputBase: path.join(tmp, 'salida'), rutaConfig, puerto: 0 });
  t.after(async () => {
    await rastreador.terminarPendientes();
    await servidor.deepFinder.gestor.esperarActiva();
    servidor.closeAllConnections();
    servidor.close();
  });

  const proceso = new EventEmitter();
  const salidas = [];
  const mensajes = [];
  instalarCierre({ servidor, rastreador, proceso, salir: (c) => salidas.push(c), log: (m) => mensajes.push(m) });

  const { gestor } = servidor.deepFinder;
  const post = async (ruta, body) => {
    const r = await fetch(`http://127.0.0.1:${puerto}${ruta}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    assert.equal(r.status, 202);
    return (await r.json()).tarea;
  };
  /** Audita, lanza un análisis y devuelve la tarea y el PID real del Claude falso. */
  const analizar = async () => {
    const aud = await post('/api/tareas/auditoria', { rutaAplicativo: app });
    await gestor.esperarActiva();
    const { proyecto, auditoria } = gestor.obtener(aud.id).resultado;
    const tarea = await post('/api/tareas/analisis', { proyecto, auditoria, carpeta: '' });
    await esperarA(() => rastreador.activos.size === 1, 'Claude falso en marcha');
    return { id: tarea.id, pid: [...rastreador.activos][0].pid };
  };
  return { servidor, proceso, salidas, mensajes, gestor, analizar, rutaConfig };
}

for (const senal of ['SIGINT', 'SIGTERM']) {
  test(`${senal} sin tarea: cierra el servidor y sale con 0`, async (t) => {
    const { servidor, proceso, salidas } = await montar(t);
    proceso.emit(senal);
    await esperarA(() => salidas.length, 'salida');
    assert.deepEqual(salidas, [0]);
    assert.equal(servidor.listening, false);
  });

  test(`${senal} con un análisis en curso: no toca al hijo y espera a que termine COMPLETA`, async (t) => {
    const { servidor, proceso, salidas, mensajes, gestor, analizar } = await montar(t, 'lento');
    const { id, pid } = await analizar();
    proceso.emit(senal);
    if (senal === 'SIGTERM') proceso.emit(senal); // repetido: no fuerza
    await new Promise((r) => setTimeout(r, 300));
    assert.ok(vivo(pid), 'el proceso de Claude sigue vivo');
    assert.equal(servidor.listening, true);
    assert.deepEqual(salidas, []);
    assert.match(mensajes[0], /Esperando a que termine la tarea/);
    await esperarA(() => salidas.length, 'salida');
    assert.deepEqual(salidas, [0]);
    assert.equal(gestor.obtener(id).resultado.estado, 'COMPLETA');
    assert.equal(servidor.listening, false);
  });
}

test('segundo SIGINT: termina el proceso de Claude y sale con 130', async (t) => {
  const { proceso, salidas, analizar } = await montar(t);
  const { pid } = await analizar();
  proceso.emit('SIGINT');
  await new Promise((r) => setTimeout(r, 100));
  assert.ok(vivo(pid));
  proceso.emit('SIGINT');
  proceso.emit('SIGINT'); // repetido: no duplica la salida
  await esperarA(() => salidas.length, 'salida');
  assert.equal(vivo(pid), false);
  await new Promise((r) => setTimeout(r, 200));
  assert.deepEqual(salidas, [130]);
});

test('SIGHUP (ventana cerrada): termina el proceso de Claude y sale sin esperar a la tarea', async (t) => {
  const { proceso, salidas, analizar } = await montar(t);
  const { pid } = await analizar();
  proceso.emit('SIGHUP');
  await esperarA(() => salidas.length, 'salida', 5000);
  assert.equal(vivo(pid), false);
  assert.deepEqual(salidas, [129]);
});

test('arranque: puerto ocupado y configuración ilegible → ErrorArranque con mensaje claro', async (t) => {
  const { servidor, rutaConfig } = await montar(t);
  const { port } = servidor.address();
  await assert.rejects(arrancarServidor({ rutaConfig, puerto: port }), { code: 'EADDRINUSE', message: `El puerto ${port} ya está en uso.` });
  await fs.writeFile(rutaConfig, '{ roto');
  await assert.rejects(arrancarServidor({ rutaConfig, puerto: 0 }), { code: 'CONFIG_INVALIDA', message: /^Configuración inválida: / });
});
