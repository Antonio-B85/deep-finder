import { describe, expect, it } from 'vitest';
import { etiquetaBucket, maximoEje, puntosGrafico, textoTendencia, textoValor, unidadAgregado } from './serie.js';

const CAJA = { ancho: 100, alto: 60, margen: { arriba: 0, derecha: 0, abajo: 10, izquierda: 0 } };
const p = (ocurrencias, i) => ({ auditoria: `A${i}`, timestamp: `2026-01-0${i + 1}T10:00:00`, ocurrencias, estado: ocurrencias === null ? 'FALLIDA' : 'EXITOSA' });

describe('serie del gráfico de evolución', () => {
  it('null corta la línea (hueco sin interpolar) y 0 es un punto real en la base', () => {
    const { puntos, segmentos, base } = puntosGrafico([p(4, 0), p(0, 1), p(null, 2), p(2, 3)], CAJA);
    expect(puntos.map((x) => x.sinDatos)).toEqual([false, false, true, false]);
    expect(puntos[1].y).toBe(base); // 0 → en la base
    expect(puntos[2].y).toBeNull(); // null → sin coordenada
    expect(segmentos.map((s) => s.map((x) => x.indice))).toEqual([[0, 1], [3]]);
  });

  it('solo valores null → ningún segmento y eje mínimo 1 (sin NaN)', () => {
    const r = puntosGrafico([p(null, 0), p(null, 1)], CAJA);
    expect(r.segmentos).toEqual([]);
    expect(r.tope).toBe(1);
    expect(r.ticks.every((t) => Number.isFinite(t.valor) && Number.isFinite(t.y))).toBe(true);
  });

  it('un único punto queda centrado; serie vacía → sin puntos', () => {
    expect(puntosGrafico([p(3, 0)], CAJA).puntos[0].x).toBe(50);
    expect(puntosGrafico([], CAJA).puntos).toEqual([]);
  });

  it('textos: valor, eje, buckets, unidad y tendencia', () => {
    expect(textoValor(null)).toBe('Sin datos');
    expect(textoValor(0)).toBe('0');
    expect(maximoEje(7)).toBe(10);
    expect(maximoEje(0)).toBe(1);
    expect(maximoEje(120)).toBe(200);
    expect(etiquetaBucket('2026-03-04T18')).toBe('04/03 18:00');
    expect(etiquetaBucket('2026-03-04')).toBe('04/03/2026');
    expect(etiquetaBucket('2026-03')).toBe('03/2026');
    expect(unidadAgregado('dia')).toBe('por hora');
    expect(unidadAgregado('mes')).toBe('por día');
    expect(unidadAgregado('anio')).toBe('por mes');
    expect(unidadAgregado('historico')).toBe('por mes');
    expect(textoTendencia('sube').texto).toBe('Sube');
    expect(textoTendencia(null).texto).toBe('Sin datos suficientes');
  });
});
