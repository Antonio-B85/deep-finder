import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import {
  FECHA,
  HORA,
  auditar,
  carpetaAuditoria,
  crearArbol,
  crearTmp,
  existe,
  hashArbol,
  listarArbol,
  nombreLog,
} from './helpers.js';

const ERROR_SIMPLE = 'INFO arranque\nERROR Database connection failed\nINFO sigue\n';

async function appBasica(tmp) {
  const app = path.join(tmp, 'miApp');
  await crearArbol(app, {
    'src/logs/app.log': ERROR_SIMPLE,
    'src/logs/limpio.log': 'INFO todo bien\n',
    'raiz.log': 'FATAL no arranca\n',
    'limpio/ok.log': 'INFO todo bien\nDEBUG nada\n',
    'docs/readme.txt': 'Sin problemas.\n',
  });
  return app;
}

test('T1 árbol y nombres de salida', async (t) => {
  const tmp = await crearTmp(t);
  const app = await appBasica(tmp);
  const { resultado, outputBase } = await auditar(tmp, app);

  assert.equal(resultado.estado, 'EXITOSA');
  const dirAuditoria = carpetaAuditoria(outputBase, 'miApp', 'EXITOSA');
  assert.equal(resultado.rutaSalida, dirAuditoria);

  const esperado = path.join(dirAuditoria, 'src', 'logs', `app_${HORA}_${FECHA}_revision_exitosa.log`);
  assert.ok(await existe(esperado), `debe existir ${esperado}`);
  assert.ok(await existe(path.join(dirAuditoria, nombreLog('raiz'))), 'log de la raíz en la raíz de la auditoría');
  assert.ok(await existe(path.join(dirAuditoria, 'resumen_auditoria.json')));

  const arbol = await listarArbol(path.join(outputBase, 'miApp'));
  assert.deepEqual(arbol, [
    `Auditoria_${HORA}_${FECHA}_EXITOSA`,
    `Auditoria_${HORA}_${FECHA}_EXITOSA/raiz_${HORA}_${FECHA}_revision_exitosa.log`,
    `Auditoria_${HORA}_${FECHA}_EXITOSA/resumen_auditoria.json`,
    `Auditoria_${HORA}_${FECHA}_EXITOSA/src`,
    `Auditoria_${HORA}_${FECHA}_EXITOSA/src/logs`,
    `Auditoria_${HORA}_${FECHA}_EXITOSA/src/logs/app_${HORA}_${FECHA}_revision_exitosa.log`,
  ]);
  for (const rel of arbol) assert.ok(!rel.includes(':'), `sin ":" en ${rel}`);

  const contenido = await fsp.readFile(esperado, 'utf8');
  assert.match(contenido, /Archivo origen\s+: src[\\/]logs[\\/]app\.log/);
  assert.match(contenido, /> 2 \| ERROR Database connection failed/);

  const resumen = JSON.parse(await fsp.readFile(path.join(dirAuditoria, 'resumen_auditoria.json'), 'utf8'));
  assert.equal(resumen.estado, 'EXITOSA');
  assert.deepEqual(
    resumen.carpetasConErrores.map((c) => c.rutaRelativa),
    ['', path.join('src', 'logs')],
  );
  assert.equal(resumen.totales.archivosConErrores, 2);
});

test('T2 solo se replican carpetas con errores', async (t) => {
  const tmp = await crearTmp(t);
  const app = await appBasica(tmp);
  const { outputBase } = await auditar(tmp, app);
  const dir = carpetaAuditoria(outputBase, 'miApp', 'EXITOSA');
  assert.equal(await existe(path.join(dir, 'limpio')), false);
  assert.equal(await existe(path.join(dir, 'docs')), false);
  const enLogs = await fsp.readdir(path.join(dir, 'src', 'logs'));
  assert.deepEqual(enLogs, [nombreLog('app')], 'limpio.log no genera salida');
});

test('T3 exclusión de node_modules, .git, dist y build', async (t) => {
  const tmp = await crearTmp(t);
  const app = path.join(tmp, 'miApp');
  await crearArbol(app, {
    'node_modules/pkg/error.log': 'ERROR en dependencia\n',
    '.git/logs/HEAD.log': 'ERROR git\n',
    'dist/salida.log': 'ERROR dist\n',
    'build/salida.log': 'ERROR build\n',
    'src/node_modules/x/e.log': 'ERROR anidado\n',
    'Build/mayus.log': 'ERROR mayúsculas\n',
    'src/app.log': 'ERROR real\n',
  });
  const { resultado, outputBase } = await auditar(tmp, app);
  assert.equal(resultado.estado, 'EXITOSA');
  assert.deepEqual(
    resultado.archivos.map((a) => a.origen),
    [path.join('src', 'app.log')],
  );
  const arbol = await listarArbol(carpetaAuditoria(outputBase, 'miApp', 'EXITOSA'));
  for (const excluida of ['node_modules', '.git', 'dist', 'build', 'Build']) {
    assert.ok(!arbol.some((r) => r.split('/').includes(excluida)), `${excluida} no debe aparecer`);
  }
});

test('T4 binarios y extensiones no válidas no se inspeccionan; logs rotados sí', async (t) => {
  const tmp = await crearTmp(t);
  const app = path.join(tmp, 'miApp');
  await crearArbol(app, {
    'imagen.png': 'ERROR dentro de png\n',
    'herramienta.exe': 'ERROR dentro de exe\n',
    'codigo.js': 'console.log("ERROR en código");\n',
    'binario.log': Buffer.concat([Buffer.from('ERROR binario\n'), Buffer.from([0, 1, 2, 0])]),
    'app.log.1': 'ERROR rotado\n',
    'app.log.2026-12-06': 'ERROR rotado por fecha\n',
    'salida.out': 'ERR algo\n',
  });
  const { resultado, outputBase } = await auditar(tmp, app);
  assert.deepEqual(resultado.archivos.map((a) => a.origen).sort(), ['app.log.1', 'app.log.2026-12-06', 'salida.out']);
  assert.equal(resultado.totales.omitidosPorExtension, 3);
  assert.equal(resultado.totales.omitidosBinarios, 1);
  const dir = carpetaAuditoria(outputBase, 'miApp', 'EXITOSA');
  assert.ok(await existe(path.join(dir, nombreLog('app.log'))));
});

test('T5 ciclos de symlink/junction no generan bucles', async (t) => {
  const tmp = await crearTmp(t);
  const app = path.join(tmp, 'miApp');
  const externa = path.join(tmp, 'externa');
  await crearArbol(app, { 'sub/e.log': 'ERROR dentro de sub\n' });
  await crearArbol(externa, { 'fuera.log': 'ERROR fuera de la carpeta auditada\n' });
  try {
    await fsp.symlink(app, path.join(app, 'sub', 'ciclo'), 'junction');
    await fsp.symlink(externa, path.join(app, 'enlace_externo'), 'junction');
  } catch (e) {
    t.skip(`el sistema no permite crear enlaces (${e.code})`);
    return;
  }
  const { resultado, outputBase } = await auditar(tmp, app);
  assert.equal(resultado.estado, 'EXITOSA');
  assert.deepEqual(
    resultado.archivos.map((a) => a.origen),
    [path.join('sub', 'e.log')],
    'cada log se revisa una sola vez y no se sale de la carpeta',
  );
  assert.ok(resultado.advertencias.some((a) => a.tipo === 'ciclo_de_enlace_omitido'));
  assert.ok(resultado.advertencias.some((a) => a.tipo === 'enlace_fuera_de_la_carpeta'));
  const arbol = await listarArbol(carpetaAuditoria(outputBase, 'miApp', 'EXITOSA'));
  assert.ok(!arbol.some((r) => r.includes('ciclo')));
});

test('T6 tamaño máximo: se inspecciona solo el tramo permitido y queda incompleta', async (t) => {
  const tmp = await crearTmp(t);
  const app = path.join(tmp, 'miApp');
  const relleno = 'INFO relleno de prueba para superar el límite de tamaño\n'.repeat(100);
  await crearArbol(app, { 'grande.log': `ERROR temprano\n${relleno}ERROR tardío\n` });
  const { resultado, outputBase } = await auditar(tmp, app, { motor: { tamanoMaximoArchivoMB: 1 / 1024 } });

  assert.equal(resultado.estado, 'EXITOSA');
  const ruta = path.join(carpetaAuditoria(outputBase, 'miApp', 'EXITOSA'), nombreLog('grande', 'incompleta'));
  const contenido = await fsp.readFile(ruta, 'utf8');
  assert.match(contenido, /ERROR temprano/);
  assert.doesNotMatch(contenido, /ERROR tardío/);
  assert.match(contenido, /Estado revisión\s+: incompleta/);
  assert.match(contenido, /supera el máximo/);
});

test('T7/T8 límites de bloque y contexto reflejados en el log de salida', async (t) => {
  const tmp = await crearTmp(t);
  const app = path.join(tmp, 'miApp');
  const stack = ['previa 1', 'previa 2', 'previa 3', 'java.lang.IllegalStateException: boom'];
  for (let i = 0; i < 200; i++) stack.push(`\tat com.app.C.m${i}(C.java:${i})`);
  await crearArbol(app, { 'stack.log': `${stack.join('\n')}\nINFO fin\n` });
  const { outputBase } = await auditar(tmp, app, { motor: { maxLineasBloque: 10, lineasContextoPrevio: 2 } });
  const contenido = await fsp.readFile(
    path.join(carpetaAuditoria(outputBase, 'miApp', 'EXITOSA'), nombreLog('stack')),
    'utf8',
  );
  const lineasBloque = contenido.split('\n').filter((l) => /^[> ] +\d+ \| /.test(l));
  assert.equal(lineasBloque.length, 10);
  assert.match(lineasBloque[0], /previa 2/);
  assert.match(lineasBloque[2], /^> +4 \| java\.lang\.IllegalStateException/);
  assert.match(contenido, /bloque truncado a 10 líneas/);
  assert.equal((contenido.match(/^\[#/gm) ?? []).length, 1);
});

test('T9 count en el log: recurrente con count 3 y único con count 1', async (t) => {
  const tmp = await crearTmp(t);
  const app = path.join(tmp, 'miApp');
  await crearArbol(app, {
    'api.log': [
      '2026-12-07 10:00:01 ERROR Timeout calling /orders id=101 after 3000ms',
      '2026-12-07 10:00:02 INFO ok',
      '2026-12-07 10:01:13 ERROR Timeout calling /orders id=202 after 3010ms',
      '2026-12-07 10:02:27 ERROR Timeout calling /orders id=303 after 2990ms',
      '2026-12-07 10:03:00 CRITICAL Disk full on /var',
    ].join('\n'),
  });
  const { resultado, outputBase } = await auditar(tmp, app);
  const contenido = await fsp.readFile(
    path.join(carpetaAuditoria(outputBase, 'miApp', 'EXITOSA'), nombreLog('api')),
    'utf8',
  );
  assert.match(contenido, /\[#1\] patrón: ERROR \| count: 3 \| líneas: 1, 3, 4/);
  assert.match(contenido, /\[#2\] patrón: CRITICAL \| count: 1 \| líneas: 5/);
  assert.equal(resultado.totales.erroresUnicos, 2);
  assert.equal(resultado.totales.ocurrencias, 4);
});

test('T12 FALLIDA: carpeta inexistente', async (t) => {
  const tmp = await crearTmp(t);
  const { resultado, outputBase } = await auditar(tmp, path.join(tmp, 'noExiste'));
  assert.equal(resultado.estado, 'FALLIDA');
  assert.equal(resultado.error.codigo, 'ENOENT');
  const dir = carpetaAuditoria(outputBase, 'noExiste', 'FALLIDA');
  assert.equal(resultado.rutaSalida, dir);
  const resumen = JSON.parse(await fsp.readFile(path.join(dir, 'resumen_auditoria.json'), 'utf8'));
  assert.equal(resumen.estado, 'FALLIDA');
  const arbol = await listarArbol(outputBase);
  assert.ok(!arbol.some((r) => r.includes('EN_CURSO')), 'no queda carpeta _EN_CURSO');
});

test('T12 FALLIDA: configuración inválida', async (t) => {
  const tmp = await crearTmp(t);
  const app = await appBasica(tmp);
  const { resultado, outputBase } = await auditar(tmp, app, { patrones: [{ id: 'Roto', regex: '(' }] });
  assert.equal(resultado.estado, 'FALLIDA');
  assert.equal(resultado.error.codigo, 'CONFIG_INVALIDA');
  assert.ok(await existe(carpetaAuditoria(outputBase, 'miApp', 'FALLIDA')));
});

test('T12 FALLIDA: salida no escribible', async (t) => {
  const tmp = await crearTmp(t);
  const app = await appBasica(tmp);
  // "Deep Finder" existe como archivo: no se puede crear la carpeta de salida.
  await fsp.writeFile(path.join(tmp, 'Deep Finder'), 'no soy una carpeta');
  const { resultado } = await auditar(tmp, app);
  assert.equal(resultado.estado, 'FALLIDA');
  assert.equal(resultado.rutaSalida, null);
  assert.equal(resultado.error.etapa, 'crear_salida');
});

test('T12 EXITOSA y sin carpeta _EN_CURSO tras un recorrido normal; auditorías repetidas no se sobrescriben', async (t) => {
  const tmp = await crearTmp(t);
  const app = await appBasica(tmp);
  const primera = await auditar(tmp, app);
  const segunda = await auditar(tmp, app);
  assert.equal(primera.resultado.estado, 'EXITOSA');
  assert.equal(segunda.resultado.estado, 'EXITOSA');
  assert.notEqual(primera.resultado.rutaSalida, segunda.resultado.rutaSalida);
  assert.match(segunda.resultado.rutaSalida, /_EXITOSA_2$/);
  const arbol = await listarArbol(primera.outputBase);
  assert.ok(!arbol.some((r) => r.includes('EN_CURSO')));
});

test('T13 revisión exitosa vs incompleta por error de lectura simulado', async (t) => {
  const tmp = await crearTmp(t);
  const app = path.join(tmp, 'miApp');
  await crearArbol(app, { 'ok.log': '﻿ERROR normal con BOM\n','falla.log': 'ERROR antes del fallo\nERROR después\n' });

  const crearStream = (ruta, opciones) => {
    if (path.basename(ruta) !== 'falla.log') return fs.createReadStream(ruta, opciones);
    let enviado = false;
    return new Readable({
      read() {
        if (!enviado) {
          enviado = true;
          this.push('ERROR antes del fallo\n');
        } else {
          this.destroy(Object.assign(new Error('fallo de E/S simulado'), { code: 'EIO' }));
        }
      },
    });
  };

  const { resultado, outputBase } = await auditar(tmp, app, {}, { crearStream });
  assert.equal(resultado.estado, 'EXITOSA');
  const dir = carpetaAuditoria(outputBase, 'miApp', 'EXITOSA');
  const ok = await fsp.readFile(path.join(dir, nombreLog('ok', 'exitosa')), 'utf8');
  assert.match(ok, /> 1 \| ERROR normal con BOM/, 'el BOM no se copia a la salida');
  const ruta = path.join(dir, nombreLog('falla', 'incompleta'));
  const contenido = await fsp.readFile(ruta, 'utf8');
  assert.match(contenido, /ERROR antes del fallo/);
  assert.match(contenido, /error de lectura: EIO/);
  assert.equal(resultado.totales.revisionesIncompletas, 1);
});

test('T16 la carpeta auditada queda intacta (solo lectura)', async (t) => {
  const tmp = await crearTmp(t);
  const app = await appBasica(tmp);
  await crearArbol(app, { 'grande.log': `ERROR x\n${'INFO y\n'.repeat(500)}` });
  const antes = await hashArbol(app);
  await auditar(tmp, app, { motor: { tamanoMaximoArchivoMB: 1 / 1024 } });
  assert.equal(await hashArbol(app), antes);
});

test('la salida dentro de la carpeta auditada no se re-escanea', async (t) => {
  const tmp = await crearTmp(t);
  const app = await appBasica(tmp);
  const outputBase = path.join(app, 'Deep Finder');
  const { runAudit } = await import('../src/audit/runAudit.js');
  await runAudit({ rutaAplicativo: app, config: {}, outputBase });
  const r2 = await runAudit({ rutaAplicativo: app, config: {}, outputBase });
  assert.ok(r2.archivos.every((a) => !a.origen.startsWith('Deep Finder')));
});
