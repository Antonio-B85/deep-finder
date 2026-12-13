import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import App from './App.jsx';
import { catalogoDashboard, configuracionFalsa, detalle, instalarApiFalsa, puntoSerie, respuestaDashboard, tarea } from './pruebas/apiFalsa.js';

vi.mock('./config.js', () => ({
  API_BASE: 'http://127.0.0.1:4790',
  INTERVALO_SONDEO_AUDITORIA_MS: 10,
  INTERVALO_SONDEO_ANALISIS_MS: 10,
  FALLOS_SONDEO_PERMITIDOS: 3,
  CONCURRENCIA_DETALLES: 4,
  CONCURRENCIA_COBERTURA: 3,
  INTERVALO_SONDEO_TAREA_ACTIVA_MS: 10,
}));

const PESTANAS = ['Ejecución', 'Auditoría', 'Dashboard', 'Configuración'];
const AUD = 'Auditoria_143005_12122026_EXITOSA';

function montar() {
  const estado = { terminada: false, activa: null };
  const api = instalarApiFalsa((p) => {
    if (p.pathname === '/api/tareas/actual') return [200, { tarea: estado.activa }];
    if (p.pathname === '/api/proyectos') return [200, { proyectos: [{ nombre: 'demo' }, { nombre: 'nuevo' }] }];
    if (/^\/api\/proyectos\/(demo|nuevo)\/auditorias$/.test(p.pathname)) {
      return [200, { auditorias: [{ nombre: AUD, estado: 'EXITOSA', resumenDisponible: true, fechaISO: '2026-12-12', timestamp: '2026-12-12T14:30:05' }] }];
    }
    if (/^\/api\/proyectos\/(demo|nuevo)\/auditorias\/[^/]+$/.test(p.pathname)) {
      return [200, detalle({ nombre: AUD, timestamp: '2026-12-12T14:30:05', carpetas: [{ ruta: 'client', estado: 'completado' }] })];
    }
    if (/\/dashboard\/catalogo$/.test(p.pathname)) return [200, catalogoDashboard()];
    if (/\/dashboard$/.test(p.pathname)) return [200, respuestaDashboard({ serie: [puntoSerie(AUD, '2026-12-12T14:30:05', 3)] })];
    if (p.pathname === '/api/config') return [200, configuracionFalsa()];
    if (p.metodo === 'POST' && p.pathname === '/api/tareas/auditoria') {
      estado.activa = tarea({ parametros: { rutaAplicativo: 'C:\\apps\\nuevo', proyecto: 'nuevo' } });
      return [202, { tarea: estado.activa }];
    }
    if (p.pathname === `/api/tareas/${tarea().id}`) {
      if (!estado.terminada) return [200, { tarea: estado.activa }];
      return [
        200,
        {
          tarea: tarea({
            estado: 'completada',
            transcurridoMs: 1500,
            parametros: { rutaAplicativo: 'C:\\apps\\nuevo', proyecto: 'nuevo' },
            resultado: { estado: 'EXITOSA', proyecto: 'nuevo', auditoria: AUD, totales: { archivosConErrores: 1, erroresUnicos: 2, ocurrencias: 3 }, advertencias: 0, error: null },
          }),
        },
      ];
    }
    return undefined;
  });
  const user = userEvent.setup();
  render(<App />);
  return { api, estado, user };
}

const nav = () => screen.getByRole('navigation', { name: 'Secciones de Deep Finder' });
const ir = (user, nombre) => user.click(screen.getByRole('button', { name: nombre }));

describe('App: navegación lateral', () => {
  it('4 pestañas en español, Ejecución activa por defecto y cada vista real con su título y aria-current', async () => {
    const { user } = montar();
    expect([...nav().querySelectorAll('button')].map((b) => b.textContent)).toEqual(PESTANAS);
    expect(screen.getByRole('button', { name: 'Ejecución' })).toHaveAttribute('aria-current', 'page');
    const titulos = { Auditoría: 'Auditoría de Hallazgos', Dashboard: 'Dashboard', Configuración: 'Configuración', Ejecución: 'Ejecución' };
    for (const nombre of ['Auditoría', 'Dashboard', 'Configuración', 'Ejecución']) {
      await ir(user, nombre);
      expect(await screen.findByRole('heading', { level: 1, name: titulos[nombre] })).toBeInTheDocument();
      for (const otra of PESTANAS) {
        const boton = screen.getByRole('button', { name: otra });
        if (otra === nombre) expect(boton).toHaveAttribute('aria-current', 'page');
        else expect(boton).not.toHaveAttribute('aria-current');
      }
    }
    expect(screen.queryByText('Disponible en la Etapa B')).toBeNull();
  });

  it('no regresión entre pestañas: una auditoría en curso sigue al recorrer Auditoría → Dashboard → Configuración y vuelve a Ejecución', async () => {
    const { api, estado, user } = montar();
    await user.type(screen.getByLabelText('Ruta del proyecto'), 'C:\\apps\\nuevo');
    await user.click(screen.getByRole('button', { name: 'Auditar' }));
    expect(await screen.findByTestId('mini-terminal')).toHaveTextContent('> auditar "C:\\apps\\nuevo"');

    await ir(user, 'Auditoría');
    expect(await screen.findByText('Hay una auditoría en curso en Ejecución: espera a que termine para procesar.')).toBeInTheDocument();
    await ir(user, 'Dashboard');
    await screen.findByTestId('dashboard');
    await ir(user, 'Configuración');
    expect(await screen.findByTestId('aviso-bloqueo')).toHaveTextContent('Hay una auditoría en curso');
    expect(screen.getByRole('button', { name: 'Guardar configuración' })).toBeDisabled();
    expect(screen.getByLabelText('Tamaño máximo de archivo (MB)')).toBeDisabled();

    await ir(user, 'Ejecución');
    expect(screen.getByLabelText('Ruta del proyecto')).toHaveValue('C:\\apps\\nuevo');
    expect(screen.getByTestId('mini-terminal')).toBeInTheDocument();

    estado.terminada = true;
    estado.activa = null;
    expect(await screen.findByText('Auditoría Exitosa')).toBeInTheDocument();
    expect(api.llamadas.filter((l) => l.metodo === 'POST')).toHaveLength(1);

    // el proyecto recién auditado llega como inicial a Auditoría y al Dashboard
    await user.click(screen.getByRole('button', { name: 'Ir a Auditoría' }));
    await waitFor(() => expect(screen.getByLabelText('Proyecto')).toHaveValue('nuevo'));
    expect(await screen.findByTestId('lista-tarjetas')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Procesar/ })).toBeInTheDocument();
    await ir(user, 'Dashboard');
    await waitFor(() => expect(screen.getByLabelText('Proyecto')).toHaveValue('nuevo'));

    await ir(user, 'Configuración');
    await waitFor(() => expect(screen.queryByTestId('aviso-bloqueo')).toBeNull());
    expect(screen.getByLabelText('Tamaño máximo de archivo (MB)')).not.toBeDisabled();

    // Ejecución tras una auditoría exitosa: el terminal se oculta al salir y la ruta se conserva
    await ir(user, 'Ejecución');
    expect(screen.queryByTestId('mini-terminal')).toBeNull();
    expect(screen.getByLabelText('Ruta del proyecto')).toHaveValue('C:\\apps\\nuevo');
  });
});
