import { describe, expect, it } from 'vitest';
import { esAbortado, mapaConcurrente } from './concurrencia.js';

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

describe('mapaConcurrente', () => {
  it('conserva el orden aunque terminen desordenadas', async () => {
    const r = await mapaConcurrente([30, 5, 15, 1], 2, async (ms, i) => {
      await esperar(ms);
      return `r${i}`;
    });
    expect(r).toEqual(['r0', 'r1', 'r2', 'r3']);
  });

  it('nunca supera el límite de llamadas simultáneas', async () => {
    let enVuelo = 0;
    let maximo = 0;
    await mapaConcurrente(Array.from({ length: 10 }, (_, i) => i), 3, async () => {
      enVuelo++;
      maximo = Math.max(maximo, enVuelo);
      await esperar(5);
      enVuelo--;
    });
    expect(maximo).toBe(3);
  });

  it('lista vacía → [] sin llamar a la función', async () => {
    let llamadas = 0;
    expect(await mapaConcurrente([], 3, async () => llamadas++)).toEqual([]);
    expect(llamadas).toBe(0);
  });

  it('al abortar a mitad deja de despachar y rechaza con AbortError', async () => {
    const control = new AbortController();
    const iniciadas = [];
    const promesa = mapaConcurrente(
      Array.from({ length: 9 }, (_, i) => i),
      3,
      async (i) => {
        iniciadas.push(i);
        if (i === 1) control.abort();
        await esperar(5);
      },
      { signal: control.signal },
    );
    const error = await promesa.catch((e) => e);
    expect(esAbortado(error)).toBe(true);
    expect(iniciadas.length).toBeLessThanOrEqual(3);
  });

  it('una señal ya abortada no ejecuta nada', async () => {
    const control = new AbortController();
    control.abort();
    let llamadas = 0;
    const error = await mapaConcurrente([1, 2], 2, async () => llamadas++, { signal: control.signal }).catch((e) => e);
    expect(esAbortado(error)).toBe(true);
    expect(llamadas).toBe(0);
  });
});
