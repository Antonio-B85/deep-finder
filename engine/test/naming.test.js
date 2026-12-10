import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import {
  baseNombreLog,
  formatFecha,
  formatHora,
  nombreCarpetaAuditoria,
  nombreLogSalida,
  nombreReporteMejora,
  sanitizeName,
} from '../src/naming/naming.js';
import { crearArchivoExclusivo, crearCarpetaExclusiva } from '../src/output/archivoExclusivo.js';
import { AHORA, crearTmp } from './helpers.js';

const VALIDO_WINDOWS = /^(?!(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$))[^<>:"/\\|?*\x00-\x1f]*[^<>:"/\\|?*\x00-\x1f. ]$/i;

test('formato de hora HHmmss y fecha DDMMAAAA sin ":"', () => {
  assert.equal(formatHora(AHORA), '143005');
  assert.equal(formatFecha(AHORA), '07122026');
  assert.equal(formatHora(new Date(2026, 0, 2, 3, 4, 5)), '030405');
  assert.equal(formatFecha(new Date(2026, 0, 2)), '02012026');
  assert.equal(nombreCarpetaAuditoria('143005', '07122026', 'EXITOSA'), 'Auditoria_143005_07122026_EXITOSA');
  assert.equal(nombreLogSalida('app', '143005', '07122026', 'incompleta'), 'app_143005_07122026_revision_incompleta.log');
});

test('T14 saneamiento: nombres válidos en Windows', () => {
  const casos = {
    'mi:App?': 'mi_App_',
    'a<b>c"d|e*f': 'a_b_c_d_e_f',
    'ruta/con\\barras': 'ruta_con_barras',
    CON: '_CON',
    'nul.txt': '_nul.txt',
    com1: '_com1',
    'LPT9.log': '_LPT9.log',
    'termina en punto.': 'termina en punto',
    'espacios   ': 'espacios',
    '': '_',
    'tab\there': 'tab_here',
    'normal-app_1.2': 'normal-app_1.2',
    console: 'console',
  };
  for (const [entrada, esperado] of Object.entries(casos)) {
    const s = sanitizeName(entrada);
    assert.equal(s, esperado, `sanitizeName(${JSON.stringify(entrada)})`);
    assert.match(s, VALIDO_WINDOWS, `"${s}" debe ser válido en Windows`);
  }
  assert.equal(baseNombreLog('app.log'), 'app');
  assert.equal(baseNombreLog('app.log.1'), 'app.log');
  assert.equal(baseNombreLog('aux.log'), '_aux');
  assert.equal(baseNombreLog('.env'), '.env');
});

test('T15 nombre de reporte MEJORA: solo la carpeta, en mayúsculas y con "_"', () => {
  assert.equal(nombreReporteMejora('config\\', '143210', '06122026', true), 'MEJORA_CONFIG_143210_06122026_COMPLETA.html');
  assert.equal(nombreReporteMejora('config', '143210', '06122026', true), 'MEJORA_CONFIG_143210_06122026_COMPLETA.html');
  assert.equal(
    nombreReporteMejora('client\\src\\lib\\', '143315', '06122026', true),
    'MEJORA_CLIENT_SRC_LIB_143315_06122026_COMPLETA.html',
  );
  assert.equal(
    nombreReporteMejora('client/src/lib', '143315', '06122026', true),
    'MEJORA_CLIENT_SRC_LIB_143315_06122026_COMPLETA.html',
  );
  assert.equal(nombreReporteMejora('', '143210', '06122026', true), 'MEJORA_RAIZ_143210_06122026_COMPLETA.html');
  assert.equal(nombreReporteMejora('.', '143210', '06122026', false), 'MEJORA_RAIZ_143210_06122026_INCOMPLETA.html');
  // Recibe la carpeta del log, nunca el nombre del archivo: el resultado no contiene "APP" ni "LOG".
  const carpetaDelLog = path.dirname(path.join('client', 'src', 'lib', 'app.log'));
  const nombre = nombreReporteMejora(carpetaDelLog, '143315', '06122026', true);
  assert.equal(nombre, 'MEJORA_CLIENT_SRC_LIB_143315_06122026_COMPLETA.html');
  assert.doesNotMatch(nombre, /APP|_LOG/);
});

test('T15 los reportes nunca sobrescriben un archivo existente', async (t) => {
  const tmp = await crearTmp(t);
  const nombre = nombreReporteMejora('config', '143210', '06122026', true);
  const primero = await crearArchivoExclusivo(tmp, nombre, 'original');
  const segundo = await crearArchivoExclusivo(tmp, nombre, 'nuevo');
  const tercero = await crearArchivoExclusivo(tmp, nombre, 'otro');
  assert.equal(path.basename(primero), 'MEJORA_CONFIG_143210_06122026_COMPLETA.html');
  assert.equal(path.basename(segundo), 'MEJORA_CONFIG_143210_06122026_COMPLETA_2.html');
  assert.equal(path.basename(tercero), 'MEJORA_CONFIG_143210_06122026_COMPLETA_3.html');
  assert.equal(await fs.readFile(primero, 'utf8'), 'original');
  assert.equal(await fs.readFile(segundo, 'utf8'), 'nuevo');

  const c1 = await crearCarpetaExclusiva(tmp, 'Auditoria_143005_07122026_EN_CURSO');
  const c2 = await crearCarpetaExclusiva(tmp, 'Auditoria_143005_07122026_EN_CURSO');
  assert.equal(path.basename(c2), 'Auditoria_143005_07122026_EN_CURSO_2');
  assert.notEqual(c1, c2);
});
