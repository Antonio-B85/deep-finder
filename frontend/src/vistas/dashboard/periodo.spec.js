import { describe, expect, it } from 'vitest';
import { enPeriodo, etiquetaPeriodo, opcionesPeriodo, periodoDisponible, rangoPeriodo, tipoPeriodo, valorPorDefecto } from './periodo.js';

const FECHAS = { anios: ['2025', '2026'], meses: ['2025-12', '2026-02', '2026-03'], dias: ['2025-12-31', '2026-02-02', '2026-03-04'] };

describe('período del Dashboard (mismas reglas que parsearPeriodo/enPeriodo del Módulo 3)', () => {
  it('tipo de cada formato', () => {
    expect(tipoPeriodo('historico')).toBe('historico');
    expect(tipoPeriodo('')).toBe('historico');
    expect(tipoPeriodo('2026')).toBe('anio');
    expect(tipoPeriodo('2026-12')).toBe('mes');
    expect(tipoPeriodo('2026-12-12')).toBe('dia');
    expect(tipoPeriodo('12/2026')).toBeNull();
  });

  it('rangos: año, mes (fin de mes y bisiesto), día e histórico', () => {
    expect(rangoPeriodo('historico')).toEqual({ tipo: 'historico', valor: 'historico', desde: null, hasta: null });
    expect(rangoPeriodo('2026')).toMatchObject({ desde: '2026-01-01', hasta: '2026-12-31' });
    expect(rangoPeriodo('2026-12')).toMatchObject({ desde: '2026-12-01', hasta: '2026-12-31' });
    expect(rangoPeriodo('2028-02')).toMatchObject({ desde: '2028-02-01', hasta: '2028-02-29' });
    expect(rangoPeriodo('2026-02')).toMatchObject({ hasta: '2026-02-28' });
    expect(rangoPeriodo('2026-12-12')).toMatchObject({ tipo: 'dia', desde: '2026-12-12', hasta: '2026-12-12' });
    expect(rangoPeriodo('2026-13')).toBeNull();
  });

  it('enPeriodo compara fechas AAAA-MM-DD incluyendo los bordes', () => {
    const mes = rangoPeriodo('2026-02');
    expect(enPeriodo('2026-02-01', mes)).toBe(true);
    expect(enPeriodo('2026-02-28', mes)).toBe(true);
    expect(enPeriodo('2026-03-01', mes)).toBe(false);
    expect(enPeriodo('2026-01-31', mes)).toBe(false);
    expect(enPeriodo(null, mes)).toBe(false);
    expect(enPeriodo(null, rangoPeriodo('historico'))).toBe(true);
  });

  it('opciones del catálogo, de la más reciente a la más antigua, con etiquetas en español', () => {
    expect(opcionesPeriodo(FECHAS, 'mes')).toEqual([
      { valor: '2026-03', etiqueta: '03/2026' },
      { valor: '2026-02', etiqueta: '02/2026' },
      { valor: '2025-12', etiqueta: '12/2025' },
    ]);
    expect(opcionesPeriodo(FECHAS, 'dia')[0]).toEqual({ valor: '2026-03-04', etiqueta: '04/03/2026' });
    expect(opcionesPeriodo(undefined, 'anio')).toEqual([]);
    expect(valorPorDefecto(FECHAS, 'anio')).toBe('2026');
    expect(valorPorDefecto({ anios: [], meses: [], dias: [] }, 'dia')).toBe('historico');
    expect(etiquetaPeriodo('historico')).toBe('Todo el histórico');
  });

  it('periodoDisponible: solo valores del catálogo (el histórico siempre)', () => {
    expect(periodoDisponible(FECHAS, 'historico')).toBe(true);
    expect(periodoDisponible(FECHAS, '2026-02')).toBe(true);
    expect(periodoDisponible(FECHAS, '2026-01')).toBe(false);
    expect(periodoDisponible(FECHAS, 'basura')).toBe(false);
  });
});
