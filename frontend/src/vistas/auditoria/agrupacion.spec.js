import { describe, expect, it } from 'vitest';
import { detalle } from '../../pruebas/apiFalsa.js';
import { compararAuditoriaDesc, construirTarjetas, filtrarTarjetas, menorNombreLog } from './agrupacion.js';

const resumen = (tarjetas) => tarjetas.map((t) => `${t.auditoria.nombre}|${t.carpeta.rutaRelativa}`);

describe('agrupación y orden de tarjetas', () => {
  it('1. de más reciente a más antigua por timestamp', () => {
    const r = construirTarjetas([
      detalle({ nombre: 'Auditoria_100000_01122026_EXITOSA', timestamp: '2026-12-01T10:00:00', carpetas: [{ ruta: 'a' }] }),
      detalle({ nombre: 'Auditoria_090000_12122026_EXITOSA', timestamp: '2026-12-12T09:00:00', carpetas: [{ ruta: 'b' }] }),
      detalle({ nombre: 'Auditoria_235959_31122025_EXITOSA', timestamp: '2025-12-31T23:59:59', carpetas: [{ ruta: 'c' }] }),
    ]);
    expect(resumen(r)).toEqual(['Auditoria_090000_12122026_EXITOSA|b', 'Auditoria_100000_01122026_EXITOSA|a', 'Auditoria_235959_31122025_EXITOSA|c']);
  });

  it('2. misma fecha y hora → nombre de .log ascendente', () => {
    const r = construirTarjetas([
      detalle({
        nombre: 'Auditoria_143005_12122026_EXITOSA',
        timestamp: '2026-12-12T14:30:05',
        carpetas: [
          { ruta: 'aaa', archivos: ['zeta.log'] },
          { ruta: 'zzz', archivos: ['app.log', 'web.log'] },
          { ruta: 'mmm', archivos: ['api.log'] },
        ],
      }),
    ]);
    expect(r.map((t) => t.carpeta.rutaRelativa)).toEqual(['mmm', 'zzz', 'aaa']);
  });

  it('3. mismo nombre de .log → ruta normalizada ascendente, raíz primero', () => {
    const r = construirTarjetas([
      detalle({
        nombre: 'Auditoria_143005_12122026_EXITOSA',
        timestamp: '2026-12-12T14:30:05',
        carpetas: [{ ruta: 'server\\routes' }, { ruta: '' }, { ruta: 'client\\src' }],
      }),
    ]);
    expect(r.map((t) => t.carpeta.rutaRelativa)).toEqual(['', 'client\\src', 'server\\routes']);
  });

  it('4. empate exacto → auditoría descendente con sufijo numérico', () => {
    const d = (nombre) => detalle({ nombre, timestamp: '2026-12-12T14:30:05', carpetas: [{ ruta: 'x' }] });
    const r = construirTarjetas([d('Auditoria_143005_12122026_EXITOSA'), d('Auditoria_143005_12122026_EXITOSA_3'), d('Auditoria_143005_12122026_EXITOSA_2')]);
    expect(r.map((t) => t.auditoria.nombre)).toEqual([
      'Auditoria_143005_12122026_EXITOSA_3',
      'Auditoria_143005_12122026_EXITOSA_2',
      'Auditoria_143005_12122026_EXITOSA',
    ]);
    expect(compararAuditoriaDesc('Auditoria_143005_12122026_EXITOSA_10', 'Auditoria_143005_12122026_EXITOSA_9')).toBeLessThan(0);
  });

  it('mayúsculas ignoradas y comparación independiente del idioma', () => {
    const r = construirTarjetas([
      detalle({ nombre: 'A_EXITOSA', timestamp: '2026-12-12T14:30:05', carpetas: [{ ruta: 'Zeta', archivos: ['B.log'] }, { ruta: 'alfa', archivos: ['a.log'] }] }),
    ]);
    expect(r.map((t) => t.carpeta.rutaRelativa)).toEqual(['alfa', 'Zeta']);
    expect(menorNombreLog({ archivos: [{ origen: 'x\\Web.log' }, { origen: 'x\\api.LOG' }] })).toBe('api.LOG');
  });

  it('timestamp nulo al final', () => {
    const r = construirTarjetas([
      detalle({ nombre: 'Auditoria_sin_fecha_EXITOSA', timestamp: null, carpetas: [{ ruta: 'a' }] }),
      detalle({ nombre: 'Auditoria_010101_01012020_EXITOSA', timestamp: '2020-01-01T01:01:01', carpetas: [{ ruta: 'b' }] }),
    ]);
    expect(r.at(-1).auditoria.nombre).toBe('Auditoria_sin_fecha_EXITOSA');
  });

  it('barajar la entrada da siempre el mismo resultado; filtro por auditoría', () => {
    const ds = [
      detalle({ nombre: 'Auditoria_143005_12122026_EXITOSA', timestamp: '2026-12-12T14:30:05', carpetas: [{ ruta: '' }, { ruta: 'b' }, { ruta: 'a', archivos: ['b.log'] }] }),
      detalle({ nombre: 'Auditoria_143005_12122026_EXITOSA_2', timestamp: '2026-12-12T14:30:05', carpetas: [{ ruta: 'a' }] }),
      detalle({ nombre: 'Auditoria_120000_12122026_FALLIDA', timestamp: '2026-12-12T12:00:00', carpetas: [{ ruta: 'c' }] }),
    ];
    const base = resumen(construirTarjetas(ds));
    for (const orden of [[2, 1, 0], [1, 0, 2], [0, 2, 1]]) {
      expect(resumen(construirTarjetas(orden.map((i) => ds[i])))).toEqual(base);
    }
    expect(resumen(filtrarTarjetas(construirTarjetas(ds), 'Auditoria_120000_12122026_FALLIDA'))).toEqual(['Auditoria_120000_12122026_FALLIDA|c']);
    expect(filtrarTarjetas(construirTarjetas(ds), 'todas')).toHaveLength(5);
  });
});
