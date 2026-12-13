import { describe, expect, it } from 'vitest';
import { configuracionFalsa } from '../../pruebas/apiFalsa.js';
import { crearBorrador, diferencias, errorExtension, errorRegex, hayErrores, normalizarExtension, patronNuevo, soloLecturaVisible, validarBorrador } from './borrador.js';

const original = () => configuracionFalsa().editable;

describe('borrador de configuración', () => {
  it('sin cambios → parcial vacío y sin errores', () => {
    const b = crearBorrador(original());
    expect(diferencias(original(), b)).toEqual({});
    expect(hayErrores(validarBorrador(b))).toBe(false);
  });

  it('diferencias: solo las claves editables que cambiaron, con números como número', () => {
    const b = crearBorrador(original());
    b.tamanoMaximoArchivoMB = '12.5';
    b.maxLineasBloque = '80';
    expect(diferencias(original(), b)).toEqual({ tamanoMaximoArchivoMB: 12.5, maxLineasBloque: 80 });

    const b2 = crearBorrador(original());
    b2.extensionesValidas = ['.log'];
    b2.patrones[1].activo = false;
    const p = diferencias(original(), b2);
    expect(Object.keys(p)).toEqual(['extensionesValidas', 'patrones']);
    expect(p.patrones).toEqual([
      { id: 'ERROR', regex: '\\bERROR\\b', flags: '', activo: true },
      { id: 'FATAL', regex: '\\bFATAL\\b', flags: '', activo: false },
    ]);
    expect(JSON.stringify(p)).not.toMatch(/soloLectura|clave|claude/);
  });

  it('límites del motor iguales a los del Módulo 3', () => {
    const casos = [
      ['tamanoMaximoArchivoMB', '0', 'Debe ser mayor que 0'],
      ['tamanoMaximoArchivoMB', '10241', 'No puede superar 10240'],
      ['tamanoMaximoArchivoMB', '', 'Escribe un número'],
      ['lineasContextoPrevio', '-1', 'Debe ser como mínimo 0'],
      ['lineasContextoPrevio', '2.5', 'Debe ser un número entero'],
      ['lineasContextoPrevio', '1001', 'No puede superar 1000'],
      ['maxLineasBloque', '0', 'Debe ser como mínimo 1'],
      ['maxLineasBloque', '10001', 'No puede superar 10000'],
    ];
    for (const [clave, valor, error] of casos) {
      const b = crearBorrador(original());
      b[clave] = valor;
      expect(validarBorrador(b).motor[clave], `${clave}=${valor}`).toBe(error);
    }
    const ok = crearBorrador(original());
    ok.lineasContextoPrevio = '0';
    ok.tamanoMaximoArchivoMB = '0.5';
    expect(hayErrores(validarBorrador(ok))).toBe(false);
  });

  it('extensiones: normalización, formato, duplicadas y lista vacía', () => {
    expect(normalizarExtension(' LOG ')).toBe('.log');
    expect(errorExtension('txt', ['.log'])).toBeNull();
    expect(errorExtension('.log', ['.log'])).toMatch(/ya está en la lista/);
    expect(errorExtension('lo g', ['.log'])).toMatch(/no válida/);
    expect(errorExtension('a'.repeat(17), [])).toMatch(/no válida/);
    expect(errorExtension('', [])).toMatch(/Escribe una extensión/);
    const b = crearBorrador(original());
    b.extensionesValidas = [];
    expect(validarBorrador(b).extensiones).toBe('Debe quedar al menos una extensión');
  });

  it('patrones: regex inválida, flags, id vacío o repetido (sin distinguir mayúsculas) y al menos uno activo', () => {
    expect(errorRegex('(', '')).toMatch(/Expresión no válida/);
    expect(errorRegex('a', 'gx')).toMatch(/Flags no válidos/);
    expect(errorRegex('a', 'gi')).toMatch(/Flags no válidos/);
    expect(errorRegex('a', 'i')).toBeNull();
    const b = crearBorrador(original());
    b.patrones[0].regex = '(sin cerrar';
    b.patrones[1].id = 'error';
    b.patrones.push({ ...patronNuevo(), id: '', regex: 'x', flags: 'q' });
    const e = validarBorrador(b);
    expect(e.patrones[b.patrones[0].clave].regex).toMatch(/Expresión no válida/);
    expect(e.patrones[b.patrones[1].clave].id).toBe('Identificador repetido: error');
    expect(e.patrones[b.patrones[2].clave]).toMatchObject({ id: 'El identificador es obligatorio', flags: 'Solo d, i, m, s, u, v' });

    const inactivos = crearBorrador(original());
    inactivos.patrones.forEach((p) => {
      p.activo = false;
    });
    expect(validarBorrador(inactivos).general).toEqual(['Debe quedar al menos un patrón activo']);
    const vacio = crearBorrador(original());
    vacio.patrones = [];
    expect(validarBorrador(vacio).general).toEqual(['Debe quedar al menos un patrón']);
  });

  it('solo lectura: lista blanca (nunca la sección interna)', () => {
    const v = soloLecturaVisible(configuracionFalsa().soloLectura);
    expect(v).toEqual({ carpetasExcluidas: ['node_modules', '.git'], aceptarLogsRotados: true });
    expect(JSON.stringify(v)).not.toMatch(/claude|comando|modelo|timeout/i);
  });
});
