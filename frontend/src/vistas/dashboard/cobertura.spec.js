import { describe, expect, it } from 'vitest';
import { detalle } from '../../pruebas/apiFalsa.js';
import { esAbortado } from '../../utilidades/concurrencia.js';
import { cargarCobertura, contarCobertura, porcentajeCobertura, resumenDetalle, textoPorcentaje } from './cobertura.js';
import { rangoPeriodo } from './periodo.js';

const A1 = 'Auditoria_100000_02022026_EXITOSA';
const A2 = 'Auditoria_080000_04032026_EXITOSA';
const VACIA = 'Auditoria_120000_15012026_EXITOSA';

const DETALLES = {
  [A1]: detalle({
    nombre: A1,
    timestamp: '2026-02-02T10:00:00',
    carpetas: [
      { ruta: 'client\\src\\components', archivos: ['app-test.log'], estado: 'completado' },
      { ruta: 'server\\jobs', archivos: ['app-estres.log'], estado: 'fallido' },
    ],
  }),
  [A2]: detalle({
    nombre: A2,
    timestamp: '2026-03-04T08:00:00',
    carpetas: [
      { ruta: 'client\\src\\components', archivos: ['app-test.log'], estado: 'pendiente' },
      { ruta: '', archivos: ['raiz.log'], estado: 'procesando' },
    ],
  }),
  [VACIA]: detalle({ nombre: VACIA, timestamp: '2026-01-15T12:00:00', carpetas: [] }),
};

const LISTA = [
  { nombre: 'Auditoria_090000_05032026_EN_CURSO', estado: 'EN_CURSO', resumenDisponible: false, fechaISO: '2026-03-05' },
  { nombre: A2, estado: 'EXITOSA', resumenDisponible: true, fechaISO: '2026-03-04' },
  { nombre: 'Auditoria_070000_04032026_FALLIDA', estado: 'FALLIDA', resumenDisponible: false, fechaISO: '2026-03-04' },
  { nombre: A1, estado: 'EXITOSA', resumenDisponible: true, fechaISO: '2026-02-02' },
  { nombre: VACIA, estado: 'EXITOSA', resumenDisponible: true, fechaISO: '2026-01-15' },
];

function dependencias({ retraso = 0 } = {}) {
  const pedidas = [];
  let enVuelo = 0;
  let maximo = 0;
  return {
    pedidas,
    maximo: () => maximo,
    listar: async () => ({ auditorias: LISTA }),
    detalle: async (_p, a, { signal } = {}) => {
      pedidas.push(a);
      enVuelo++;
      maximo = Math.max(maximo, enVuelo);
      await new Promise((r) => setTimeout(r, retraso));
      enVuelo--;
      if (signal?.aborted) {
        const e = new Error('abortado');
        e.name = 'AbortError';
        throw e;
      }
      return DETALLES[a];
    },
  };
}

describe('cobertura de Claude (frontend)', () => {
  it('recuento por estado y porcentaje sobre carpetas con errores', () => {
    const c = contarCobertura([resumenDetalle(DETALLES[A1]), resumenDetalle(DETALLES[A2])]);
    expect(c).toEqual({ completado: 1, procesando: 1, fallido: 1, pendiente: 1, total: 4 });
    expect(porcentajeCobertura(c)).toBe(25);
    expect(textoPorcentaje(25)).toBe('25 %');
  });

  it('filtro por log: solo cuentan las carpetas que contienen ese log', () => {
    const resumenes = [resumenDetalle(DETALLES[A1]), resumenDetalle(DETALLES[A2])];
    expect(contarCobertura(resumenes, { claveLog: 'client/src/components/app-test.log' })).toMatchObject({ completado: 1, pendiente: 1, total: 2 });
    expect(contarCobertura(resumenes, { claveLog: 'server/jobs/app-estres.log' })).toMatchObject({ fallido: 1, total: 1 });
    expect(contarCobertura(resumenes, { claveLog: 'todos' }).total).toBe(4);
  });

  it('borde 0/0: auditoría EXITOSA sin carpetas → total 0, porcentaje null y texto "—" (nunca NaN)', () => {
    const c = contarCobertura([resumenDetalle(DETALLES[VACIA])]);
    expect(c).toEqual({ completado: 0, procesando: 0, fallido: 0, pendiente: 0, total: 0 });
    expect(porcentajeCobertura(c)).toBeNull();
    expect(textoPorcentaje(porcentajeCobertura(c))).toBe('—');
    expect(porcentajeCobertura(null)).toBeNull();
    expect(`${textoPorcentaje(porcentajeCobertura(contarCobertura([])))}`).not.toMatch(/NaN|Infinity/);
  });

  it('un análisis activo marca su carpeta como "procesando" al vuelo', () => {
    const tarea = { tipo: 'analisis', estado: 'ejecutando', parametros: { proyecto: 'DEMO', auditoria: A2, carpeta: 'Client/Src/Components' } };
    const c = contarCobertura([resumenDetalle(DETALLES[A2])], { proyecto: 'demo', tareaActiva: tarea });
    expect(c).toMatchObject({ procesando: 2, pendiente: 0 });
    // otra auditoría u otro proyecto: no cambia nada
    expect(contarCobertura([resumenDetalle(DETALLES[A2])], { proyecto: 'otro', tareaActiva: tarea })).toMatchObject({ pendiente: 1 });
  });

  it('cargarCobertura: solo finalizadas con resumen y dentro del período', async () => {
    const d = dependencias();
    const r = await cargarCobertura({ proyecto: 'demo', rango: rangoPeriodo('2026-03'), listar: d.listar, detalle: d.detalle });
    expect(d.pedidas).toEqual([A2]);
    expect(r.consideradas).toBe(1);
    const todo = await cargarCobertura({ proyecto: 'demo', rango: rangoPeriodo('historico'), listar: d.listar, detalle: d.detalle });
    expect(todo.consideradas).toBe(3);
  });

  it('cargarCobertura: concurrencia máxima 3, caché reutilizada y omitidas contadas', async () => {
    const lista = Array.from({ length: 8 }, (_, i) => ({ nombre: `Auditoria_10000${i}_02022026_EXITOSA`, estado: 'EXITOSA', resumenDisponible: true, fechaISO: '2026-02-02' }));
    let enVuelo = 0;
    let maximo = 0;
    const detalleLento = async (_p, a) => {
      enVuelo++;
      maximo = Math.max(maximo, enVuelo);
      await new Promise((r) => setTimeout(r, 5));
      enVuelo--;
      if (a.endsWith('7_02022026_EXITOSA')) {
        const e = new Error('roto');
        e.code = 'RESUMEN_ILEGIBLE';
        throw e;
      }
      return detalle({ nombre: a, timestamp: '2026-02-02T10:00:00', carpetas: [{ ruta: 'x', estado: 'completado' }] });
    };
    const cache = new Map();
    const r = await cargarCobertura({ proyecto: 'demo', rango: rangoPeriodo('historico'), cache, listar: async () => ({ auditorias: lista }), detalle: detalleLento, concurrencia: 3 });
    expect(maximo).toBe(3);
    expect(r.resumenes).toHaveLength(7);
    expect(r.omitidas).toEqual([{ auditoria: 'Auditoria_100007_02022026_EXITOSA', code: 'RESUMEN_ILEGIBLE' }]);
    expect(cache.size).toBe(7);

    let segundas = 0;
    await cargarCobertura({ proyecto: 'demo', rango: rangoPeriodo('historico'), cache, listar: async () => ({ auditorias: lista }), detalle: async (...a) => (segundas++, detalleLento(...a)) });
    expect(segundas).toBe(1); // solo la que falló
  });

  it('cargarCobertura: al abortar se rechaza con AbortError y no despacha más detalles', async () => {
    const d = dependencias({ retraso: 20 });
    const control = new AbortController();
    const promesa = cargarCobertura({ proyecto: 'demo', rango: rangoPeriodo('historico'), signal: control.signal, listar: d.listar, detalle: d.detalle, concurrencia: 1 });
    await new Promise((r) => setTimeout(r, 5));
    control.abort();
    const e = await promesa.catch((x) => x);
    expect(esAbortado(e)).toBe(true);
    expect(d.pedidas).toHaveLength(1);
  });
});
