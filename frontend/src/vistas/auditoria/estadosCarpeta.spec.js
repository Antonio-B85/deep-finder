import { describe, expect, it } from 'vitest';
import { accionesCarpeta, estadoCarpeta, ESTADOS_CARPETA } from './estadosCarpeta.js';

describe('estados de carpeta', () => {
  it('etiquetas en español para los 4 estados del Módulo 3', () => {
    expect(Object.fromEntries(Object.entries(ESTADOS_CARPETA).map(([k, v]) => [k, v.etiqueta]))).toEqual({
      pendiente: 'No procesado',
      procesando: 'En proceso',
      completado: 'Completado',
      fallido: 'Fallido',
    });
    expect(estadoCarpeta('desconocido')).toBe(ESTADOS_CARPETA.pendiente);
  });

  it('habilitación de botones', () => {
    expect(accionesCarpeta('pendiente', { hayHtml: false })).toEqual({ puedeProcesar: true, puedeAbrir: false });
    expect(accionesCarpeta('procesando', { hayHtml: true })).toEqual({ puedeProcesar: false, puedeAbrir: false });
    expect(accionesCarpeta('completado', { hayHtml: true })).toEqual({ puedeProcesar: true, puedeAbrir: true });
    expect(accionesCarpeta('fallido', { hayHtml: true })).toEqual({ puedeProcesar: true, puedeAbrir: false });
    expect(accionesCarpeta('pendiente', { otraTareaActiva: true }).puedeProcesar).toBe(false);
  });
});
