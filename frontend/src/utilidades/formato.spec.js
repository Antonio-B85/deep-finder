import { describe, expect, it } from 'vitest';
import { fechaHora, listaLineas, mmss, nombreArchivo, rutaVisible, segundos } from './formato.js';

describe('formato', () => {
  it('fechaHora convierte el timestamp del Módulo 3 sin zona horaria', () => {
    expect(fechaHora('2026-12-12T14:30:05')).toBe('12/12/2026 14:30:05');
    expect(fechaHora('2026-01-02T00:00:09')).toBe('02/01/2026 00:00:09');
    expect(fechaHora(null)).toBe('Sin fecha');
    expect(fechaHora('basura')).toBe('Sin fecha');
  });

  it('mmss', () => {
    expect(mmss(0)).toBe('00:00');
    expect(mmss(999)).toBe('00:00');
    expect(mmss(61_000)).toBe('01:01');
    expect(mmss(102_500)).toBe('01:42');
    expect(mmss(3_725_000)).toBe('1:02:05');
    expect(mmss(-5)).toBe('00:00');
  });

  it('segundos con coma decimal', () => {
    expect(segundos(4200)).toBe('4,2 s');
  });

  it('rutaVisible y nombreArchivo', () => {
    expect(rutaVisible('')).toBe('(raíz)');
    expect(rutaVisible('client\\src')).toBe('client\\src');
    expect(nombreArchivo('client\\src\\app_143005_12122026_revision_exitosa.log')).toBe('app_143005_12122026_revision_exitosa.log');
    expect(nombreArchivo('C:/Mis Apps/demo/')).toBe('demo');
    expect(nombreArchivo('')).toBe('');
  });

  it('listaLineas', () => {
    expect(listaLineas([12, 40, 88])).toBe('12, 40, 88');
    expect(listaLineas([12, 40], true)).toBe('12, 40…');
  });
});
