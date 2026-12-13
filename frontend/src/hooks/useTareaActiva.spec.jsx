import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { instalarApiFalsa, SIN_RED, tarea } from '../pruebas/apiFalsa.js';
import { useTareaActiva } from './useTareaActiva.js';

function Sonda({ intervalo = 1000 }) {
  const { tarea: t, cargada, sinConexion } = useTareaActiva(intervalo);
  return <p data-testid="sonda">{`${cargada ? 'cargada' : 'cargando'}|${t ? `${t.tipo}:${t.id}` : 'ninguna'}|${sinConexion ? 'sin-conexion' : 'ok'}`}</p>;
}

const texto = () => screen.getByTestId('sonda').textContent;
const avanzar = async (ms) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

afterEach(() => {
  vi.useRealTimers();
});

describe('useTareaActiva', () => {
  it('consulta al montar, sondea cada intervalo y deja de hacerlo al desmontar', async () => {
    vi.useFakeTimers();
    let actual = null;
    const api = instalarApiFalsa((p) => (p.pathname === '/api/tareas/actual' ? [200, { tarea: actual }] : undefined));
    const { unmount } = render(<Sonda />);
    await avanzar(0);
    expect(texto()).toBe('cargada|ninguna|ok');
    actual = tarea({ id: 'an-9', tipo: 'analisis' });
    await avanzar(1000);
    expect(texto()).toBe('cargada|analisis:an-9|ok');
    const n = api.llamadas.length;
    unmount();
    await avanzar(5000);
    expect(api.llamadas.length).toBe(n);
  });

  it('sin conexión conserva la última tarea conocida y se recupera al volver la red', async () => {
    vi.useFakeTimers();
    let red = true;
    instalarApiFalsa((p) => {
      if (p.pathname !== '/api/tareas/actual') return undefined;
      return red ? [200, { tarea: tarea({ id: 'au-1' }) }] : SIN_RED;
    });
    render(<Sonda />);
    await avanzar(0);
    expect(texto()).toBe('cargada|auditoria:au-1|ok');
    red = false;
    await avanzar(1000);
    expect(texto()).toBe('cargada|auditoria:au-1|sin-conexion');
    red = true;
    await avanzar(1000);
    expect(texto()).toBe('cargada|auditoria:au-1|ok');
  });
});
