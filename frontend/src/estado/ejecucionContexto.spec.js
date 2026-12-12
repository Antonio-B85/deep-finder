import { describe, expect, it } from 'vitest';
import { tarea } from '../pruebas/apiFalsa.js';
import { ESTADO_INICIAL, reducerEjecucion, rutaParaEnviar } from './ejecucionContexto.jsx';

const r = (estado, accion) => reducerEjecucion(estado, { hora: '00:00:00', ...accion });

describe('máquina de estados de Ejecución', () => {
  it('inactivo → ejecutando → exitosa → inactivo, conservando la ruta', () => {
    let s = r(ESTADO_INICIAL, { tipo: 'RUTA', valor: 'D:\\Mis Apps\\nueva carpeta' });
    s = r(s, { tipo: 'INICIAR', ruta: 'D:\\Mis Apps\\nueva carpeta' });
    expect(s.fase).toBe('ejecutando');
    s = r(s, { tipo: 'ACEPTADA', tarea: tarea() });
    s = r(s, { tipo: 'TERMINADA', tarea: tarea({ estado: 'completada', resultado: { estado: 'EXITOSA', totales: {} } }) });
    expect(s.fase).toBe('exitosa');
    s = r(s, { tipo: 'OCULTAR' });
    expect(s).toMatchObject({ fase: 'inactivo', lineas: [], ruta: 'D:\\Mis Apps\\nueva carpeta' });
  });

  it('FALLIDA del motor, tarea fallida y error de API → fallida', () => {
    const base = r(ESTADO_INICIAL, { tipo: 'INICIAR', ruta: 'x' });
    expect(r(base, { tipo: 'TERMINADA', tarea: tarea({ estado: 'completada', resultado: { estado: 'FALLIDA', totales: {} } }) }).fase).toBe('fallida');
    expect(r(base, { tipo: 'TERMINADA', tarea: tarea({ estado: 'fallida', error: { code: 'X', mensaje: 'y' } }) }).fase).toBe('fallida');
    const f = r(base, { tipo: 'FALLO', error: { code: 'RUTA_INVALIDA', mensaje: 'No existe la carpeta' } });
    expect(f.fase).toBe('fallida');
    expect(f.lineas.at(-1)).toMatchObject({ tipo: 'error', texto: 'Error RUTA_INVALIDA: No existe la carpeta' });
  });

  it('un cambio de fase añade una línea; el progreso no', () => {
    let s = r(r(ESTADO_INICIAL, { tipo: 'INICIAR', ruta: 'x' }), { tipo: 'ACEPTADA', tarea: tarea() });
    const n = s.lineas.length;
    s = r(s, { tipo: 'PROGRESO', tarea: tarea({ transcurridoMs: 900 }) });
    expect(s.lineas.length).toBe(n);
    expect(s.tarea.transcurridoMs).toBe(900);
  });

  it('rutaParaEnviar limpia solo una copia: extremos y comillas envolventes', () => {
    expect(rutaParaEnviar('  "D:\\Mis Apps\\nueva carpeta"  ')).toBe('D:\\Mis Apps\\nueva carpeta');
    expect(rutaParaEnviar("'C:\\a b'")).toBe('C:\\a b');
    expect(rutaParaEnviar('relativa\\carpeta')).toBe('relativa\\carpeta');
    expect(rutaParaEnviar('   ')).toBe('');
  });
});
