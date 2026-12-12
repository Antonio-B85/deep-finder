import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/cliente.js';
import { sondearTarea } from './sondeoTarea.js';

const ejecutando = { id: 't', estado: 'ejecutando', transcurridoMs: 0 };
const sinRed = () => new ApiError({ code: 'SIN_CONEXION', mensaje: 'sin red' });

describe('sondearTarea (sin timeout de cliente)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('una tarea ejecutando 10 minutos sigue sondeándose cada 2,5 s sin fallar', async () => {
    const obtener = vi.fn(async () => ({ tarea: ejecutando }));
    const alFallar = vi.fn();
    const alTerminar = vi.fn();
    const cancelar = sondearTarea({ id: 't', intervaloMs: 2500, obtener, alFallar, alTerminar });
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
    expect(obtener.mock.calls.length).toBe(1 + (10 * 60 * 1000) / 2500);
    expect(alFallar).not.toHaveBeenCalled();
    expect(alTerminar).not.toHaveBeenCalled();
    cancelar();
  });

  it('termina cuando el backend dice completada', async () => {
    let n = 0;
    const obtener = vi.fn(async () => ({ tarea: ++n < 3 ? ejecutando : { ...ejecutando, estado: 'completada' } }));
    const alTerminar = vi.fn();
    const alActualizar = vi.fn();
    sondearTarea({ id: 't', intervaloMs: 2500, obtener, alTerminar, alActualizar });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(alActualizar).toHaveBeenCalledTimes(3);
    expect(alTerminar).toHaveBeenCalledWith(expect.objectContaining({ estado: 'completada' }));
    expect(obtener).toHaveBeenCalledTimes(3);
  });

  it('1–2 fallos de red seguidos y luego respuesta correcta → sigue en proceso', async () => {
    const respuestas = [sinRed(), sinRed(), null, sinRed(), sinRed(), null];
    const obtener = vi.fn(async () => {
      const r = respuestas.shift();
      if (r) throw r;
      return { tarea: ejecutando };
    });
    const alFallar = vi.fn();
    const cancelar = sondearTarea({ id: 't', intervaloMs: 2500, obtener, alFallar, fallosPermitidos: 3 });
    await vi.advanceTimersByTimeAsync(2500 * 6);
    expect(alFallar).not.toHaveBeenCalled();
    cancelar();
  });

  it('3 fallos de red seguidos → SIN_CONEXION', async () => {
    const obtener = vi.fn(async () => {
      throw sinRed();
    });
    const alFallar = vi.fn();
    sondearTarea({ id: 't', intervaloMs: 2500, obtener, alFallar, fallosPermitidos: 3 });
    await vi.advanceTimersByTimeAsync(2500 * 5);
    expect(alFallar).toHaveBeenCalledTimes(1);
    expect(alFallar.mock.calls[0][0].code).toBe('SIN_CONEXION');
    expect(obtener).toHaveBeenCalledTimes(3);
  });

  it('5xx → fallo inmediato', async () => {
    const obtener = vi.fn(async () => {
      throw new ApiError({ status: 500, code: 'ERROR_INTERNO', mensaje: 'x' });
    });
    const alFallar = vi.fn();
    sondearTarea({ id: 't', intervaloMs: 2500, obtener, alFallar });
    await vi.advanceTimersByTimeAsync(0);
    expect(alFallar).toHaveBeenCalledTimes(1);
  });

  it('cancelar detiene el sondeo', async () => {
    const obtener = vi.fn(async () => ({ tarea: ejecutando }));
    const cancelar = sondearTarea({ id: 't', intervaloMs: 2500, obtener });
    await vi.advanceTimersByTimeAsync(0);
    cancelar();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(obtener).toHaveBeenCalledTimes(1);
  });
});
