// Pruebas del Módulo 3: consolidación histórica y filtros del Dashboard (docs/plan-modulo-3.md §3.D).
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { crearTmp } from '../helpers.js';
import { crearAuditoriaFicticia, crearConfig, levantar, resumenFicticio } from './apiHelpers.js';

const COMP = 'client\\src\\components\\app-test.log';
const WORK = 'server\\workers\\app-test.log';

/**
 * Historial del proyecto `app`:
 *  - 31/12/2025 23:59:59 EXITOSA: COMP (2 ERROR)
 *  - 02/02/2026 09:15:00 EXITOSA: COMP (1 ERROR) + WORK (3 FATAL)
 *  - 04/03/2026 08:00:00 EXITOSA: WORK (1 ERROR)        → COMP ausente = 0
 *  - 04/03/2026 18:30:00 FALLIDA: COMP (5 ERROR, incompleta) → WORK ausente = null
 *  - 05/03/2026 10:00:00 EXITOSA sin resumen → advertencia
 *  - 06/03/2026 10:00:00 EN_CURSO → excluida
 */
async function montar(t) {
  const tmp = await crearTmp(t);
  const outputBase = path.join(tmp, 'Deep Finder');
  const aud = (nombre, opciones) => crearAuditoriaFicticia(outputBase, 'app', nombre, opciones);
  await aud('Auditoria_235959_31122025_EXITOSA', {
    resumen: resumenFicticio({ hora: '235959', fecha: '31122025', archivos: [{ origen: COMP, errores: [{ patronId: 'ERROR', count: 2 }] }] }),
  });
  await aud('Auditoria_091500_02022026_EXITOSA', {
    resumen: resumenFicticio({
      hora: '091500',
      fecha: '02022026',
      archivos: [
        { origen: 'Client\\Src\\Components\\APP-TEST.log', errores: [{ patronId: 'ERROR', count: 1 }] },
        { origen: WORK, errores: [{ patronId: 'FATAL', count: 3 }] },
      ],
    }),
  });
  await aud('Auditoria_080000_04032026_EXITOSA', {
    resumen: resumenFicticio({ hora: '080000', fecha: '04032026', archivos: [{ origen: WORK, errores: [{ patronId: 'ERROR', count: 1 }] }] }),
  });
  await aud('Auditoria_183000_04032026_FALLIDA', {
    resumen: resumenFicticio({
      hora: '183000',
      fecha: '04032026',
      estado: 'FALLIDA',
      archivos: [{ origen: COMP, estadoRevision: 'incompleta', errores: [{ patronId: 'ERROR', count: 5 }] }],
    }),
  });
  await aud('Auditoria_100000_05032026_EXITOSA', {});
  await aud('Auditoria_100000_06032026_EN_CURSO', {});
  const { api } = await levantar(t, { outputBase, rutaConfig: await crearConfig(tmp) });
  return api;
}

const CLAVE_COMP = 'client/src/components/app-test.log';
const CLAVE_WORK = 'server/workers/app-test.log';
const q = (log, periodo) =>
  `/api/proyectos/app/dashboard?${new URLSearchParams({ ...(log ? { log } : {}), ...(periodo ? { periodo } : {}) })}`;

test('catálogo: logs únicos por ruta+nombre (sin mezclar homónimos) y fechas disponibles', async (t) => {
  const api = await montar(t);
  const r = await api('/api/proyectos/app/dashboard/catalogo');
  assert.equal(r.status, 200, r.texto);
  assert.deepEqual(r.json.logs.map((l) => l.clave), [CLAVE_COMP, CLAVE_WORK]);
  const comp = r.json.logs[0];
  assert.equal(comp.auditoriasConErrores, 3, 'el mismo log con mayúsculas distintas se agrupa');
  assert.equal(comp.ocurrenciasTotales, 8);
  assert.equal(comp.primeraVez, '2025-12-31T23:59:59');
  assert.equal(comp.ultimaVez, '2026-03-04T18:30:00');
  assert.deepEqual(r.json.fechas, {
    anios: ['2025', '2026'],
    meses: ['2025-12', '2026-02', '2026-03'],
    dias: ['2025-12-31', '2026-02-02', '2026-03-04'],
  });
  assert.deepEqual(r.json.rango, { desde: '2025-12-31T23:59:59', hasta: '2026-03-04T18:30:00' });
});

test('histórico completo con todos los logs: serie, métricas y advertencias', async (t) => {
  const api = await montar(t);
  const r = await api(q());
  assert.equal(r.status, 200, r.texto);
  assert.deepEqual(r.json.filtro, { log: 'todos', periodo: { tipo: 'historico', valor: 'historico', desde: null, hasta: null } });
  assert.deepEqual(r.json.serie.map((p) => [p.timestamp, p.ocurrencias]), [
    ['2025-12-31T23:59:59', 2],
    ['2026-02-02T09:15:00', 4],
    ['2026-03-04T08:00:00', 1],
    ['2026-03-04T18:30:00', 5],
  ]);
  const m = r.json.metricas;
  assert.equal(m.auditorias, 4);
  assert.equal(m.exitosas, 3);
  assert.equal(m.fallidas, 1);
  assert.equal(m.ocurrencias, 12);
  assert.equal(m.promedioOcurrencias, 3);
  assert.deepEqual(m.porPatron, [{ patronId: 'ERROR', ocurrencias: 9 }, { patronId: 'FATAL', ocurrencias: 3 }]);
  assert.equal(m.topLogs[0].clave, CLAVE_COMP);
  assert.equal(m.revisionesIncompletas, 1);
  assert.equal(m.tendencia, 'sube');
  assert.deepEqual(r.json.agregado.map((b) => b.bucket), ['2025-12', '2026-02', '2026-03']);
  assert.ok(r.json.advertencias.some((a) => a.auditoria === 'Auditoria_100000_05032026_EXITOSA' && a.code === 'SIN_RESUMEN'));
  assert.ok(!r.json.serie.some((p) => p.auditoria.includes('EN_CURSO')));
});

test('log concreto: ausente en EXITOSA = 0, ausente en FALLIDA = null', async (t) => {
  const api = await montar(t);
  const comp = await api(q(CLAVE_COMP));
  assert.deepEqual(comp.json.serie.map((p) => [p.fecha, p.ocurrencias, p.presente]), [
    ['2025-12-31', 2, true],
    ['2026-02-02', 1, true],
    ['2026-03-04', 0, false],
    ['2026-03-04', 5, true],
  ]);
  assert.equal(comp.json.metricas.revisionesIncompletas, 1);

  const work = await api(q('server\\workers\\APP-TEST.log'));
  assert.equal(work.json.filtro.log, CLAVE_WORK, 'acepta ruta Windows y mayúsculas');
  assert.deepEqual(work.json.serie.map((p) => p.ocurrencias), [0, 3, 1, null]);
  assert.equal(work.json.metricas.ocurrencias, 4);
  assert.equal(work.json.metricas.promedioOcurrencias, 1.33, 'el punto null no cuenta en el promedio');
  assert.deepEqual(work.json.metricas.porCarpeta, [{ carpeta: 'server/workers', ocurrencias: 4, erroresUnicos: 2 }]);

  const no = await api(q('otro/log.log'));
  assert.equal(no.status, 404);
  assert.equal(no.json.error.code, 'LOG_NO_ENCONTRADO');
});

test('filtros por día, mes y año (independientes de la fecha actual) y cubos', async (t) => {
  const api = await montar(t);
  const dia = await api(q(null, '2026-03-04'));
  assert.deepEqual(dia.json.serie.map((p) => p.auditoria), ['Auditoria_080000_04032026_EXITOSA', 'Auditoria_183000_04032026_FALLIDA']);
  assert.deepEqual(dia.json.agregado.map((b) => [b.bucket, b.ocurrencias]), [['2026-03-04T08', 1], ['2026-03-04T18', 5]]);

  const mes = await api(q(null, '2026-02'));
  assert.equal(mes.json.serie.length, 1);
  assert.deepEqual(mes.json.filtro.periodo, { tipo: 'mes', valor: '2026-02', desde: '2026-02-01', hasta: '2026-02-28' });
  assert.deepEqual(mes.json.agregado.map((b) => b.bucket), ['2026-02-02']);

  const anio = await api(q(CLAVE_COMP, '2025'));
  assert.deepEqual(anio.json.serie.map((p) => p.ocurrencias), [2]);
  assert.deepEqual(anio.json.agregado.map((b) => b.bucket), ['2025-12']);

  const vacio = await api(q(null, '2024'));
  assert.equal(vacio.status, 200);
  assert.deepEqual(vacio.json.serie, []);
  assert.equal(vacio.json.metricas.tendencia, null);

  const malo = await api(q(null, '2026-02-30'));
  assert.equal(malo.status, 400);
  assert.equal(malo.json.error.code, 'PERIODO_INVALIDO');
  assert.equal((await api('/api/proyectos/noExiste/dashboard')).status, 404);
});
