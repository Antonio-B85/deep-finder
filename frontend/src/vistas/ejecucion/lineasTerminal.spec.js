import { describe, expect, it } from 'vitest';
import { tarea } from '../../pruebas/apiFalsa.js';
import { esExitosa, lineaComando, lineaErrorApi, lineaProgreso, lineasAceptada, lineasFinales } from './lineasTerminal.js';

describe('líneas del mini terminal', () => {
  it('comando, aceptación y progreso', () => {
    expect(lineaComando('14:30:05', 'C:\\Mis Apps\\demo')).toEqual({ hora: '14:30:05', tipo: 'cmd', texto: '> auditar "C:\\Mis Apps\\demo"' });
    const [a, f] = lineasAceptada('14:30:05', tarea());
    expect(a.texto).toBe('Tarea tarea-00… aceptada (Módulo 1)');
    expect(f.texto).toBe('Fase: escaneando');
    expect(lineaProgreso('14:30:09', tarea({ transcurridoMs: 4200 })).texto).toBe('Escaneando archivos… 4,2 s');
  });

  it('resultado EXITOSA con totales', () => {
    const t = tarea({
      estado: 'completada',
      transcurridoMs: 6100,
      resultado: { estado: 'EXITOSA', proyecto: 'demo', auditoria: 'Auditoria_143005_12122026_EXITOSA', totales: { archivosConErrores: 3, erroresUnicos: 5, ocurrencias: 1200 }, advertencias: 0, error: null },
    });
    const textos = lineasFinales('14:30:11', t).map((l) => l.texto);
    expect(textos).toEqual([
      'Tarea completada en 6,1 s',
      'Resultado: EXITOSA · proyecto demo · Auditoria_143005_12122026_EXITOSA',
      expect.stringMatching(/^Archivos con errores 3 · errores únicos 5 · ocurrencias 1[.\s ]?200 · advertencias 0$/),
    ]);
    expect(esExitosa(t)).toBe(true);
  });

  it('resultado FALLIDA del motor muestra el error con su etapa', () => {
    const t = tarea({ estado: 'completada', resultado: { estado: 'FALLIDA', totales: {}, error: { mensaje: 'EACCES', codigo: 'EACCES', etapa: 'crear_salida' } } });
    const ultima = lineasFinales('x', t).at(-1);
    expect(ultima).toMatchObject({ tipo: 'error', texto: 'Error EACCES: EACCES (etapa: crear_salida)' });
    expect(esExitosa(t)).toBe(false);
  });

  it('tarea fallida y error de API', () => {
    const t = tarea({ estado: 'fallida', transcurridoMs: 100, error: { code: 'ERROR_TAREA', mensaje: 'boom' } });
    expect(lineasFinales('x', t).map((l) => l.texto)).toEqual(['Tarea fallida tras 0,1 s', 'Error ERROR_TAREA: boom']);
    expect(lineaErrorApi('x', { code: 'TAREA_EN_CURSO', mensaje: 'Ya hay una tarea', detalle: { tareaActiva: { tipo: 'analisis' } } }).texto).toBe(
      'Error TAREA_EN_CURSO: Ya hay una tarea (tarea activa: análisis)',
    );
  });
});
