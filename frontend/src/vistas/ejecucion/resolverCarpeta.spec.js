import { describe, expect, it } from 'vitest';
import { esRutaConocida, resolverNombreCarpeta } from './resolverCarpeta.js';

const CONOCIDAS = ['D:\\apps\\sistemaLeyProteccion-TEST', 'D:\\otros\\demo', 'E:\\copia\\demo'];

describe('resolverNombreCarpeta (selector nativo → solo nombre)', () => {
  it('coincidencia única → autocompleta con la ruta completa (sin distinguir mayúsculas)', () => {
    expect(resolverNombreCarpeta('sistemaleyproteccion-test', CONOCIDAS, '')).toEqual({ accion: 'autocompletar', ruta: 'D:\\apps\\sistemaLeyProteccion-TEST' });
  });

  it('varias coincidencias → lista para elegir', () => {
    expect(resolverNombreCarpeta('demo', CONOCIDAS, 'algo')).toEqual({ accion: 'elegir', opciones: ['D:\\otros\\demo', 'E:\\copia\\demo'] });
  });

  it('sin coincidencia y barra vacía → escribe el nombre + aviso', () => {
    const r = resolverNombreCarpeta('nueva', CONOCIDAS, '');
    expect(r).toMatchObject({ accion: 'conservar', ruta: 'nueva', sugerencia: null });
    expect(r.aviso).toMatch(/El navegador solo entregó el nombre de la carpeta \(«nueva»\)/);
  });

  it('sin coincidencia y barra con texto → conserva lo escrito y sugiere el nombre', () => {
    expect(resolverNombreCarpeta('nueva', CONOCIDAS, 'D:\\Mis Apps\\nueva')).toMatchObject({ accion: 'conservar', ruta: 'D:\\Mis Apps\\nueva', sugerencia: 'nueva' });
  });

  it('esRutaConocida', () => {
    expect(esRutaConocida(' d:\\otros\\DEMO ', CONOCIDAS)).toBe(true);
    expect(esRutaConocida('D:\\Mis Apps\\nueva carpeta', CONOCIDAS)).toBe(false);
  });
});
