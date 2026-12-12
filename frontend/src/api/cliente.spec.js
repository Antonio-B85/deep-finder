import { describe, expect, it } from 'vitest';
import { errorApi, instalarApiFalsa, SIN_RED } from '../pruebas/apiFalsa.js';
import { ApiError, fetchJson } from './cliente.js';

describe('cliente de la API', () => {
  it('devuelve el JSON en 2xx y envía Content-Type JSON con cuerpo', async () => {
    const { llamadas, fetch } = instalarApiFalsa(() => [202, { tarea: { id: 'x' } }]);
    const r = await fetchJson('/api/tareas/auditoria', { method: 'POST', body: { rutaAplicativo: 'C:\\a b' } });
    expect(r).toEqual({ tarea: { id: 'x' } });
    expect(llamadas[0].cuerpo).toEqual({ rutaAplicativo: 'C:\\a b' });
    expect(fetch.mock.calls[0][0]).toBe('http://127.0.0.1:4790/api/tareas/auditoria');
    expect(fetch.mock.calls[0][1].headers['Content-Type']).toBe('application/json');
  });

  it('traduce { error: { code, mensaje, detalle } } a ApiError', async () => {
    instalarApiFalsa(() => errorApi(409, 'TAREA_EN_CURSO', 'Ya hay una tarea en curso', { tareaActiva: { tipo: 'analisis' } }));
    const e = await fetchJson('/api/tareas/auditoria', { method: 'POST', body: {} }).catch((x) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect(e.status).toBe(409);
    expect(e.code).toBe('TAREA_EN_CURSO');
    expect(e.mensaje).toBe('Ya hay una tarea en curso');
    expect(e.detalle.tareaActiva.tipo).toBe('analisis');
  });

  it('red caída → SIN_CONEXION con mensaje en español', async () => {
    instalarApiFalsa(() => SIN_RED);
    const e = await fetchJson('/api/salud').catch((x) => x);
    expect(e.code).toBe('SIN_CONEXION');
    expect(e.esConexion).toBe(true);
    expect(e.mensaje).toMatch(/No se pudo conectar/);
  });

  it('5xx sin cuerpo → HTTP_500 y esServidor', async () => {
    instalarApiFalsa(() => [500, undefined]);
    const e = await fetchJson('/api/salud').catch((x) => x);
    expect(e.code).toBe('HTTP_500');
    expect(e.esServidor).toBe(true);
  });
});
