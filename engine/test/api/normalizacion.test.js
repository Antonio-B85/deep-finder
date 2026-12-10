// Pruebas del Módulo 3 (docs/plan-modulo-3.md §6): normalización de identidad y de tiempo.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  identidadDeArchivo,
  identidadDesdeLogReplicado,
  identidadDesdeOrigen,
  normalizarRutaRelativa,
} from '../../src/api/normalizacion/identidadLog.js';
import {
  bucketDe,
  componentesDesdeHoraFecha,
  enPeriodo,
  instanteAuditoria,
  parsearNombreAuditoria,
  parsearPeriodo,
} from '../../src/api/normalizacion/tiempo.js';

// ---------- Identidad ----------

test('identidad: separadores Windows/POSIX mezclados producen la misma ruta normalizada', () => {
  assert.equal(normalizarRutaRelativa('client\\src/components\\'), 'client/src/components');
  assert.equal(normalizarRutaRelativa('.\\a\\\\b'), 'a/b');
  assert.equal(normalizarRutaRelativa(''), '');
  assert.throws(() => normalizarRutaRelativa('a\\..\\b'), { code: 'RUTA_INVALIDA' });
});

test('identidad: mismo nombre en carpetas distintas nunca se mezcla', () => {
  const a = identidadDesdeOrigen('client\\src\\components\\app-test.log');
  const b = identidadDesdeOrigen('server/workers/app-test.log');
  assert.equal(a.ruta, 'client/src/components/app-test.log');
  assert.equal(a.carpeta, 'client/src/components');
  assert.equal(a.nombre, 'app-test.log');
  assert.notEqual(a.clave, b.clave);
});

test('identidad: el mismo log en dos auditorías (con mayúsculas distintas) comparte clave', () => {
  const a = identidadDesdeOrigen('Client\\Src\\app.log');
  const b = identidadDesdeOrigen('client/src/APP.log');
  assert.equal(a.clave, b.clave);
  assert.equal(a.ruta, 'Client/Src/app.log', 'la ruta mostrada conserva las mayúsculas originales');
});

test('identidad: raíz, varios puntos, rotados y extensiones distintas', () => {
  const raiz = identidadDesdeOrigen('raiz.log');
  assert.equal(raiz.carpeta, '');
  assert.equal(raiz.ruta, 'raiz.log');
  assert.equal(identidadDesdeOrigen('a/app.2026.log').nombre, 'app.2026.log');
  assert.notEqual(identidadDesdeOrigen('app.log').clave, identidadDesdeOrigen('app.log.1').clave);
  assert.notEqual(identidadDesdeOrigen('app.log').clave, identidadDesdeOrigen('app.txt').clave);
});

test('identidad: respaldo desde el .log replicado limpia sufijos temporales y de estado', () => {
  const id = identidadDesdeLogReplicado('client\\src\\components\\app-test_041756_08122026_revision_exitosa.log');
  assert.equal(id.ruta, 'client/src/components/app-test.log');
  assert.equal(id.inferida, true);
  assert.equal(identidadDesdeLogReplicado('raiz_143005_07122026_revision_incompleta_2.log').ruta, 'raiz.log');
  assert.equal(identidadDesdeLogReplicado('x/otro.log').ruta, 'x/otro.log', 'nombre no reconocido se conserva');
});

test('identidad: identidadDeArchivo prefiere origen y conserva la referencia al original', () => {
  const id = identidadDeArchivo({ origen: 'a\\b.txt', log: 'a\\b_143005_07122026_revision_exitosa.log' });
  assert.equal(id.ruta, 'a/b.txt');
  assert.equal(id.inferida, false);
  assert.equal(id.logReplicado, 'a\\b_143005_07122026_revision_exitosa.log');
  assert.equal(identidadDeArchivo({ log: 'a\\b_143005_07122026_revision_exitosa.log' }).ruta, 'a/b.log');
});

// ---------- Tiempo ----------

test('tiempo: nombre de auditoría válido, con sufijo, en curso e inválido', () => {
  assert.deepEqual(parsearNombreAuditoria('Auditoria_143005_07122026_EXITOSA'), {
    hora: '143005', fecha: '07122026', estado: 'EXITOSA', sufijo: null,
  });
  assert.equal(parsearNombreAuditoria('Auditoria_143005_07122026_FALLIDA_3').sufijo, 3);
  assert.equal(parsearNombreAuditoria('Auditoria_143005_07122026_EN_CURSO').estado, 'EN_CURSO');
  assert.equal(parsearNombreAuditoria('Auditoria_1430_07122026_EXITOSA'), null);
  assert.equal(parsearNombreAuditoria('otra'), null);
});

test('tiempo: fechas imposibles y bisiestos', () => {
  assert.equal(componentesDesdeHoraFecha('120000', '31022026'), null);
  assert.equal(componentesDesdeHoraFecha('250000', '01012026'), null);
  assert.equal(componentesDesdeHoraFecha('126000', '01012026'), null);
  assert.equal(componentesDesdeHoraFecha('120000', '29022026'), null);
  assert.ok(componentesDesdeHoraFecha('120000', '29022028'));
  assert.ok(componentesDesdeHoraFecha('235959', '31122026'));
});

const RESUMEN = { fechaHora: new Date(2026, 11, 7, 14, 30, 5).toISOString(), hora: '143005', fecha: '07122026' };
const NOMBRE = 'Auditoria_143005_07122026_EXITOSA';
const MTIME = new Date(2020, 0, 1, 8, 0, 0).getTime();

test('tiempo: prioridad 1a — la marca de la entrada gana a todo', () => {
  const entrada = { fechaHora: new Date(2026, 11, 7, 14, 30, 20).toISOString() };
  const r = instanteAuditoria({ nombreCarpeta: NOMBRE, resumen: RESUMEN, entrada, mtimeMs: MTIME });
  assert.equal(r.fuente, 'resumen_entrada');
  assert.equal(r.timestamp, '2026-12-07T14:30:20');
  assert.deepEqual(r.advertencias, []);
});

test('tiempo: prioridad 1b — sin entrada se usa resumen.fechaHora (en hora local)', () => {
  const r = instanteAuditoria({ nombreCarpeta: NOMBRE, resumen: RESUMEN, mtimeMs: MTIME });
  assert.equal(r.fuente, 'resumen_fechaHora');
  assert.equal(r.timestamp, '2026-12-07T14:30:05');
  assert.equal(r.fecha, '2026-12-07');
  assert.deepEqual([r.anio, r.mes, r.dia], [2026, 12, 7]);
});

test('tiempo: prioridad 1c — fechaHora corrupta cae a resumen.hora/fecha', () => {
  const r = instanteAuditoria({ nombreCarpeta: NOMBRE, resumen: { ...RESUMEN, fechaHora: 'no-es-fecha' }, mtimeMs: MTIME });
  assert.equal(r.fuente, 'resumen_horaFecha');
  assert.equal(r.timestamp, '2026-12-07T14:30:05');
  assert.deepEqual(r.advertencias, [{ code: 'FECHA_INVALIDA', fuente: 'resumen_fechaHora' }]);
});

test('tiempo: prioridad 2 — resumen sin datos válidos usa el nombre de carpeta', () => {
  const r = instanteAuditoria({
    nombreCarpeta: 'Auditoria_091500_02022026_FALLIDA',
    resumen: { hora: '999999', fecha: '00000000' },
    mtimeMs: MTIME,
  });
  assert.equal(r.fuente, 'nombre_carpeta');
  assert.equal(r.timestamp, '2026-02-02T09:15:00');
  assert.equal(instanteAuditoria({ nombreCarpeta: 'Auditoria_091500_02022026_FALLIDA' }).fuente, 'nombre_carpeta');
});

test('tiempo: prioridad 3 — nombre imposible o irreconocible cae a mtime', () => {
  const r = instanteAuditoria({ nombreCarpeta: 'Auditoria_250000_31022026_EXITOSA', mtimeMs: MTIME });
  assert.equal(r.fuente, 'mtime');
  assert.equal(r.timestamp, '2020-01-01T08:00:00');
  assert.deepEqual(r.advertencias, [{ code: 'FECHA_INVALIDA', fuente: 'nombre_carpeta' }]);
  assert.equal(instanteAuditoria({ nombreCarpeta: 'cualquier', mtimeMs: MTIME }).fuente, 'mtime');
  assert.equal(instanteAuditoria({ nombreCarpeta: 'cualquier' }), null);
});

test('tiempo: resumen y nombre discrepantes → se usa el resumen y se avisa', () => {
  const r = instanteAuditoria({ nombreCarpeta: 'Auditoria_100000_07122026_EXITOSA', resumen: RESUMEN });
  assert.equal(r.fuente, 'resumen_fechaHora');
  assert.deepEqual(r.advertencias, [{ code: 'FECHA_INCONSISTENTE', fuente: 'resumen_fechaHora' }]);
});

test('tiempo: períodos día/mes/año/histórico y sus límites', () => {
  assert.deepEqual(parsearPeriodo(undefined), { tipo: 'historico', valor: 'historico', desde: null, hasta: null });
  assert.equal(parsearPeriodo('historico').tipo, 'historico');
  assert.deepEqual(parsearPeriodo('2026'), { tipo: 'anio', valor: '2026', desde: '2026-01-01', hasta: '2026-12-31' });
  assert.equal(parsearPeriodo('2026-02').hasta, '2026-02-28');
  assert.equal(parsearPeriodo('2028-02').hasta, '2028-02-29');
  assert.deepEqual(parsearPeriodo('2026-02-02'), { tipo: 'dia', valor: '2026-02-02', desde: '2026-02-02', hasta: '2026-02-02' });

  const feb = parsearPeriodo('2026-02');
  assert.equal(enPeriodo('2026-02-28', feb), true);
  assert.equal(enPeriodo('2026-03-01', feb), false);
  assert.equal(enPeriodo('1999-01-01', parsearPeriodo('historico')), true);

  for (const malo of ['2026-13', '2026-02-30', '26', '2026/02', 'ayer', '0000']) {
    assert.throws(() => parsearPeriodo(malo), { code: 'PERIODO_INVALIDO', status: 400 }, malo);
  }
});

test('tiempo: cubos de agregación según el período', () => {
  const i = instanteAuditoria({ nombreCarpeta: 'Auditoria_091500_04032026_EXITOSA' });
  assert.equal(bucketDe(i, 'dia'), '2026-03-04T09');
  assert.equal(bucketDe(i, 'mes'), '2026-03-04');
  assert.equal(bucketDe(i, 'anio'), '2026-03');
  assert.equal(bucketDe(i, 'historico'), '2026-03');
});
