// Pruebas del Módulo 5: autodiagnóstico y portabilidad (WSL siempre simulado).
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { comprobarFrontend, comprobarNode, comprobarWsl, diagnosticarBase, formatear } from '../../src/operacion/diagnostico.js';
import { crearTmp } from '../helpers.js';

async function entorno(t, { wrapper = '@echo off\r\nwsl.exe -e /home/alguien/.local/bin/claude %*\r\n', config = {} } = {}) {
  const raiz = await crearTmp(t);
  const cmd = path.join(raiz, 'scripts', 'claude-wsl.cmd');
  await fs.mkdir(path.dirname(cmd), { recursive: true });
  if (wrapper) await fs.writeFile(cmd, wrapper);
  const outputBase = path.join(raiz, 'Deep Finder');
  await fs.mkdir(outputBase);
  const rutaConfig = path.join(raiz, 'config.json');
  await fs.writeFile(rutaConfig, JSON.stringify({ claude: { comando: cmd }, ...config }));
  return { raiz, cmd, outputBase, rutaConfig };
}

const niveles = (resultados) => Object.fromEntries(resultados.map((r) => [r.id, r.nivel]));

test('entorno completo: todo correcto', async (t) => {
  const e = await entorno(t);
  const { resultados, claude } = await diagnosticarBase(e);
  assert.deepEqual(niveles(resultados), { 'Node.js': 'ok', Configuración: 'ok', 'Carpeta de auditorías': 'ok', 'Claude CLI': 'ok' });
  const llamadas = [];
  const wsl = async (args) => {
    llamadas.push(args);
    return { codigo: 0 };
  };
  assert.equal((await comprobarWsl(claude, { wsl })).nivel, 'ok');
  assert.deepEqual(llamadas, [['-e', 'test', '-x', '/home/alguien/.local/bin/claude']]);
});

test('Node: 20 es válido, 18 es un error', () => {
  assert.equal(comprobarNode('20.0.0').nivel, 'ok');
  assert.equal(comprobarNode('18.20.1').nivel, 'error');
});

test('configuración: ausente o con patrones inválidos avisa; ilegible o puerto inválido es error', async (t) => {
  const e = await entorno(t);
  const nivel = async () => niveles((await diagnosticarBase(e)).resultados).Configuración;
  await fs.writeFile(e.rutaConfig, JSON.stringify({ patrones: [{ id: 'X', regex: '(' }] }));
  assert.equal(await nivel(), 'aviso');
  await fs.writeFile(e.rutaConfig, '{ roto');
  assert.equal(await nivel(), 'error');
  await fs.writeFile(e.rutaConfig, JSON.stringify({ servidor: { puerto: 99999 } }));
  assert.equal(await nivel(), 'error');
  await fs.rm(e.rutaConfig);
  assert.equal(await nivel(), 'aviso');
});

test('carpeta de auditorías inexistente: aviso y no se crea', async (t) => {
  const e = await entorno(t);
  await fs.rm(e.outputBase, { recursive: true });
  const { resultados } = await diagnosticarBase(e);
  assert.equal(niveles(resultados)['Carpeta de auditorías'], 'aviso');
  await assert.rejects(fs.access(e.outputBase));
});

test('claude.comando de otro PC: aviso con el valor exacto que funciona en esta copia', async (t) => {
  const e = await entorno(t, { config: { claude: { comando: 'C:\\Users\\otro\\deep-finder\\scripts\\claude-wsl.cmd' } } });
  const { resultados, claude } = await diagnosticarBase(e);
  const r = resultados.find((x) => x.id === 'Claude CLI');
  assert.equal(r.nivel, 'aviso');
  assert.match(r.sugerencia, /"comando": "scripts\\\\claude-wsl\.cmd"/);
  assert.match(formatear(r), /^\[AVISO\] Claude CLI: .*Se pueden consultar las auditorías/);
  assert.ok(resultados.every((x) => x.nivel !== 'error'));
  assert.equal(await comprobarWsl(claude, { wsl: assert.fail }), null);
});

test('WSL: ruta inexistente, no instalado, sin respuesta y otro fallo → avisos distintos', async (t) => {
  const { claude } = await diagnosticarBase(await entorno(t));
  const con = async (respuesta) => {
    const r = await comprobarWsl(claude, { wsl: async () => respuesta });
    assert.equal(r.nivel, 'aviso');
    return `${r.detalle} ${r.sugerencia}`;
  };
  assert.match(await con({ codigo: 1 }), /\/home\/alguien\/\.local\/bin\/claude no existe en WSL.*command -v claude/);
  assert.match(await con({ codigo: null, error: 'ENOENT' }), /no está instalado/);
  assert.match(await con({ codigo: null, agotado: true }), /no respondió en 15 s/);
  assert.match(await con({ codigo: 4294967295 }), /4294967295.*wsl\.exe -l -v/);
});

test('WSL: respeta la distribución del .cmd y no aplica a comandos sin WSL', async (t) => {
  const conDistro = await diagnosticarBase(await entorno(t, { wrapper: 'wsl.exe -d Ubuntu -e "/opt/claude" %*' }));
  let args;
  await comprobarWsl(conDistro.claude, { wsl: async (a) => ((args = a), { codigo: 0 }) });
  assert.deepEqual(args, ['-d', 'Ubuntu', '-e', 'test', '-x', '/opt/claude']);
  assert.equal(await comprobarWsl({ comando: process.execPath }, { wsl: assert.fail }), null);
});

test('interfaz web sin compilar: aviso con el comando', async (t) => {
  const e = await entorno(t);
  const r = await comprobarFrontend(e.raiz);
  assert.equal(r.nivel, 'aviso');
  assert.match(r.sugerencia, /npm --prefix frontend ci.*npm --prefix frontend run build/);
});
