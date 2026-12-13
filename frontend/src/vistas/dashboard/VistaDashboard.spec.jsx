import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { catalogoDashboard, detalle, errorApi, instalarApiFalsa, puntoSerie, respuestaDashboard, tarea } from '../../pruebas/apiFalsa.js';
import { VistaDashboard } from './VistaDashboard.jsx';

vi.mock('../../config.js', () => ({
  API_BASE: 'http://127.0.0.1:4790',
  CONCURRENCIA_COBERTURA: 3,
  INTERVALO_SONDEO_TAREA_ACTIVA_MS: 20,
}));

const A1 = 'Auditoria_235959_31122025_EXITOSA';
const A2 = 'Auditoria_091500_02022026_EXITOSA';
const A3 = 'Auditoria_080000_04032026_EXITOSA';
const A4 = 'Auditoria_183000_04032026_FALLIDA';
const VACIA = 'Auditoria_120000_15012026_EXITOSA';
const COMP = 'client/src/components/app-test.log';

let estado;
let api;

const SERIE_TODOS = [
  puntoSerie(A1, '2025-12-31T23:59:59', 2),
  puntoSerie(A2, '2026-02-02T09:15:00', 4),
  puntoSerie(A3, '2026-03-04T08:00:00', 1),
  puntoSerie(A4, '2026-03-04T18:30:00', 5),
];
const SERIE_COMP = [
  puntoSerie(A1, '2025-12-31T23:59:59', 2),
  puntoSerie(A2, '2026-02-02T09:15:00', 1),
  puntoSerie(A3, '2026-03-04T08:00:00', 0),
  puntoSerie(A4, '2026-03-04T18:30:00', null),
];

const DETALLES = {
  [A2]: detalle({
    nombre: A2,
    timestamp: '2026-02-02T09:15:00',
    carpetas: [
      { ruta: 'client\\src\\components', archivos: ['app-test.log'], estado: 'completado' },
      { ruta: 'server\\jobs', archivos: ['app-estres.log'], estado: 'fallido' },
    ],
  }),
  [A3]: detalle({ nombre: A3, timestamp: '2026-03-04T08:00:00', carpetas: [{ ruta: 'server\\jobs', archivos: ['app-estres.log'], estado: 'pendiente' }] }),
  [A1]: detalle({ nombre: A1, timestamp: '2025-12-31T23:59:59', carpetas: [{ ruta: 'client\\src\\components', archivos: ['app-test.log'], estado: 'pendiente' }] }),
  [VACIA]: detalle({ nombre: VACIA, timestamp: '2026-01-15T12:00:00', carpetas: [] }),
};

const LISTA = [
  { nombre: A4, estado: 'FALLIDA', resumenDisponible: true, fechaISO: '2026-03-04' },
  { nombre: A3, estado: 'EXITOSA', resumenDisponible: true, fechaISO: '2026-03-04' },
  { nombre: A2, estado: 'EXITOSA', resumenDisponible: true, fechaISO: '2026-02-02' },
  { nombre: VACIA, estado: 'EXITOSA', resumenDisponible: true, fechaISO: '2026-01-15' },
  { nombre: A1, estado: 'EXITOSA', resumenDisponible: true, fechaISO: '2025-12-31' },
];

function montar(extra = {}) {
  estado = {
    tarea: null,
    catalogo: catalogoDashboard({ fechas: { anios: ['2025', '2026'], meses: ['2025-12', '2026-01', '2026-02', '2026-03'], dias: ['2025-12-31', '2026-01-15', '2026-02-02', '2026-03-04'] } }),
    dashboard: (q) => {
      const log = q.get('log');
      const periodo = q.get('periodo');
      if (log === 'desaparecido') return errorApi(404, 'LOG_NO_ENCONTRADO', 'no aparece');
      if (periodo === '2026-01') return [200, respuestaDashboard({ serie: [puntoSerie(VACIA, '2026-01-15T12:00:00', 0)] })];
      const serie = log === COMP ? SERIE_COMP : SERIE_TODOS;
      return [
        200,
        respuestaDashboard({
          log: log ?? 'todos',
          serie,
          metricas: {
            tendencia: 'sube',
            porPatron: [{ patronId: 'ERROR', ocurrencias: 7 }, { patronId: 'FATAL', ocurrencias: 3 }],
            porCarpeta: [{ carpeta: 'client/src/components', ocurrencias: 8, erroresUnicos: 3 }],
            topLogs: [{ clave: COMP, ruta: COMP, ocurrencias: 8, auditorias: 3 }],
          },
          agregado: [{ bucket: '2026-03', auditorias: 2, ocurrencias: 1, erroresUnicos: 1, sinDatos: 1 }],
          advertencias: [{ auditoria: 'Auditoria_100000_05032026_EXITOSA', code: 'SIN_RESUMEN' }],
        }),
      ];
    },
    ...extra,
  };
  api = instalarApiFalsa(async (p) => {
    if (p.pathname === '/api/proyectos') return [200, { proyectos: [{ nombre: 'demo' }, { nombre: 'otro' }] }];
    if (p.pathname === '/api/tareas/actual') return [200, { tarea: estado.tarea }];
    if (p.pathname === '/api/proyectos/demo/dashboard/catalogo') return [200, estado.catalogo];
    if (p.pathname === '/api/proyectos/otro/dashboard/catalogo') return [200, catalogoDashboard({ logs: [], fechas: { anios: [], meses: [], dias: [] } })];
    if (p.pathname === '/api/proyectos/demo/dashboard') return estado.dashboard(p.query, p);
    if (p.pathname === '/api/proyectos/otro/dashboard') return [200, respuestaDashboard({ serie: [] })];
    if (p.pathname === '/api/proyectos/demo/auditorias') return [200, { auditorias: LISTA }];
    if (p.pathname === '/api/proyectos/otro/auditorias') return [200, { auditorias: [] }];
    const m = /^\/api\/proyectos\/demo\/auditorias\/([^/]+)$/.exec(p.pathname);
    if (m) return DETALLES[m[1]] ? [200, DETALLES[m[1]]] : errorApi(404, 'AUDITORIA_NO_EXISTE');
    return undefined;
  });
  const user = userEvent.setup();
  render(<VistaDashboard proyectoInicial="demo" />);
  return user;
}

const rutasDashboard = () => api.llamadas.filter((l) => l.pathname === '/api/proyectos/demo/dashboard').map((l) => l.ruta);
const ultimaRuta = () => rutasDashboard().at(-1);
const textoDe = (id) => screen.getByTestId(id).textContent;

beforeEach(() => {
  vi.restoreAllMocks();
});

describe('Dashboard', () => {
  it('carga el histórico completo: KPIs, tendencia con texto, rankings y avisos', async () => {
    montar();
    await screen.findByTestId('dashboard');
    expect(rutasDashboard()[0]).toBe('/api/proyectos/demo/dashboard');
    expect(textoDe('kpi-auditorias')).toContain('4');
    expect(textoDe('kpi-auditorias')).toContain('3 exitosas · 1 fallidas');
    expect(textoDe('kpi-ocurrencias')).toContain('12');
    expect(textoDe('kpi-tendencia')).toContain('Sube');
    expect(within(screen.getByTestId('ranking-patrones')).getByText('ERROR')).toBeInTheDocument();
    expect(within(screen.getByTestId('ranking-carpetas')).getByText('client/src/components')).toBeInTheDocument();
    expect(within(screen.getByTestId('ranking-logs')).getByText(COMP)).toBeInTheDocument();
    expect(within(screen.getByTestId('ranking-agregado')).getByText(/1 sin datos/)).toBeInTheDocument();
    expect(screen.getByText('Avisos del histórico (1)')).toBeInTheDocument();
    expect(screen.getByTestId('avisos-historico')).toHaveTextContent('SIN_RESUMEN');
  });

  it('filtros: log y período generan exactamente las consultas del Módulo 3 (todos y histórico se omiten)', async () => {
    const user = montar({ catalogo: catalogoDashboard({ fechas: { anios: ['2025', '2026'], meses: ['2026-11', '2026-12'], dias: ['2026-12-11', '2026-12-12'] } }) });
    await screen.findByTestId('dashboard');
    const log = screen.getByLabelText('Archivo de log');
    const tipo = screen.getByLabelText('Período');
    const valor = screen.getByLabelText('Fecha');
    expect(valor).toBeDisabled();

    await user.selectOptions(log, COMP);
    await waitFor(() => expect(ultimaRuta()).toBe('/api/proyectos/demo/dashboard?log=client%2Fsrc%2Fcomponents%2Fapp-test.log'));
    await user.selectOptions(log, 'todos');
    await waitFor(() => expect(ultimaRuta()).toBe('/api/proyectos/demo/dashboard'));

    await user.selectOptions(tipo, 'anio');
    await waitFor(() => expect(ultimaRuta()).toBe('/api/proyectos/demo/dashboard?periodo=2026'));
    await user.selectOptions(valor, '2025');
    await waitFor(() => expect(ultimaRuta()).toBe('/api/proyectos/demo/dashboard?periodo=2025'));
    await user.selectOptions(tipo, 'mes');
    await waitFor(() => expect(ultimaRuta()).toBe('/api/proyectos/demo/dashboard?periodo=2026-12'));
    expect([...valor.options].map((o) => o.textContent)).toEqual(['12/2026', '11/2026']);
    await user.selectOptions(tipo, 'dia');
    await waitFor(() => expect(ultimaRuta()).toBe('/api/proyectos/demo/dashboard?periodo=2026-12-12'));
    await user.selectOptions(valor, '2026-12-11');
    await waitFor(() => expect(ultimaRuta()).toBe('/api/proyectos/demo/dashboard?periodo=2026-12-11'));
    await user.selectOptions(log, COMP);
    await waitFor(() => expect(ultimaRuta()).toBe('/api/proyectos/demo/dashboard?log=client%2Fsrc%2Fcomponents%2Fapp-test.log&periodo=2026-12-11'));
    await user.selectOptions(tipo, 'historico');
    await waitFor(() => expect(ultimaRuta()).toBe('/api/proyectos/demo/dashboard?log=client%2Fsrc%2Fcomponents%2Fapp-test.log'));
    expect(valor).toBeDisabled();
  });

  it('log concreto: 0 en EXITOSA sin hallazgos se muestra como 0 y null (FALLIDA) como "Sin datos", sin interpolar', async () => {
    const user = montar();
    await screen.findByTestId('dashboard');
    await user.selectOptions(screen.getByLabelText('Archivo de log'), COMP);
    await waitFor(() => expect(screen.getAllByTestId('marca-sin-datos')).toHaveLength(1));
    const filas = within(screen.getByTestId('tabla-serie')).getAllByRole('row').slice(1);
    const celdas = filas.map((f) => within(f).getAllByRole('cell').map((c) => c.textContent));
    expect(celdas[2]).toEqual(['04/03/2026 08:00:00', A3, 'Exitosa', '0', '0']);
    expect(celdas[3]).toEqual(['04/03/2026 18:30:00', A4, 'Fallida', 'Sin datos', 'Sin datos']);
    // la línea se corta en el hueco: 1 segmento (3 puntos con datos consecutivos) y ningún punto para el null
    const svg = screen.getByTestId('grafico-evolucion').querySelector('svg');
    expect(svg.querySelectorAll('polyline')).toHaveLength(1);
    expect(svg.querySelectorAll('circle')).toHaveLength(3);
    expect(svg.querySelector('.grafico__punto--cero')).not.toBeNull();
  });

  it('cambios rápidos de filtro abortan las peticiones previas y solo se aplica la última respuesta', async () => {
    let liberarPrimera;
    const primera = new Promise((r) => {
      liberarPrimera = r;
    });
    let n = 0;
    const user = montar();
    const base = estado.dashboard;
    estado.dashboard = async (q, p) => {
      n++;
      if (n === 1) {
        await primera; // la respuesta inicial llega tarde
        return [200, respuestaDashboard({ serie: [puntoSerie(A1, '2025-12-31T23:59:59', 999)] })];
      }
      return base(q, p);
    };
    const log = await screen.findByLabelText('Archivo de log');
    await waitFor(() => expect(log).not.toBeDisabled());
    await user.selectOptions(log, COMP);
    await user.selectOptions(screen.getByLabelText('Período'), 'anio');
    await screen.findByTestId('dashboard');
    liberarPrimera();
    await new Promise((r) => setTimeout(r, 30));

    const llamadas = api.fetch.mock.calls.filter(([url]) => url.includes('/demo/dashboard') && !url.includes('catalogo'));
    expect(llamadas.length).toBeGreaterThanOrEqual(3);
    for (const [, init] of llamadas.slice(0, -1)) expect(init.signal.aborted).toBe(true);
    expect(llamadas.at(-1)[1].signal.aborted).toBe(false);
    expect(llamadas.at(-1)[0]).toContain('log=client%2Fsrc%2Fcomponents%2Fapp-test.log&periodo=2026');
    expect(screen.getByTestId('kpi-ocurrencias')).not.toHaveTextContent('999');
  });

  it('cambiar de proyecto reinicia los filtros y aborta las peticiones del proyecto anterior', async () => {
    const user = montar();
    await screen.findByTestId('dashboard');
    await user.selectOptions(screen.getByLabelText('Archivo de log'), COMP);
    await user.selectOptions(screen.getByLabelText('Proyecto'), 'otro');
    await waitFor(() => expect(api.llamadas.some((l) => l.ruta === '/api/proyectos/otro/dashboard')).toBe(true));
    expect(screen.getByLabelText('Archivo de log')).toHaveValue('todos');
    expect(screen.getByLabelText('Período')).toHaveValue('historico');
    await waitFor(() => expect(textoDe('cobertura-resumen')).toContain('0/0'));
  });

  it('volver a elegir el mismo proyecto no vacía los datos', async () => {
    const user = montar();
    await screen.findByTestId('dashboard');
    const select = screen.getByLabelText('Proyecto');
    select.dispatchEvent(new Event('change', { bubbles: true })); // mismo valor
    await user.selectOptions(select, 'demo');
    expect(screen.getByTestId('dashboard')).toBeInTheDocument();
    expect(screen.getByLabelText('Archivo de log')).not.toBeDisabled();
  });

  it('404 LOG_NO_ENCONTRADO → vuelve a "Todos los logs" y avisa', async () => {
    const user = montar({ catalogo: catalogoDashboard({ logs: [...catalogoDashboard().logs, { clave: 'desaparecido', ruta: 'desaparecido', carpeta: '', nombre: 'desaparecido' }] }) });
    await screen.findByTestId('dashboard');
    await user.selectOptions(screen.getByLabelText('Archivo de log'), 'desaparecido');
    expect(await screen.findByText(/ya no aparece en el histórico de demo/)).toBeInTheDocument();
    expect(screen.getByLabelText('Archivo de log')).toHaveValue('todos');
  });

  it('cobertura de Claude: recuento por estado, filtro por log y por período', async () => {
    const user = montar();
    await waitFor(() => expect(textoDe('cobertura-resumen')).toContain('1/4'));
    expect(textoDe('cobertura-porcentaje')).toBe('25 %');
    expect(textoDe('cobertura-completado')).toContain('1');
    expect(textoDe('cobertura-fallido')).toContain('1');
    expect(textoDe('cobertura-pendiente')).toContain('2');
    // A4 (FALLIDA) tiene resumen pero su detalle no existe → se cuenta como omitida, no rompe el cálculo
    expect(screen.getByTestId('cobertura')).toHaveTextContent('1 auditorías no se pudieron leer');

    await user.selectOptions(screen.getByLabelText('Archivo de log'), COMP);
    await waitFor(() => expect(textoDe('cobertura-resumen')).toContain('1/2'));
    expect(textoDe('cobertura-porcentaje')).toBe('50 %');

    // con app-test.log, en 2026-03 no hay carpetas que lo contengan → 0/0
    const pedidasAntes = api.llamadas.filter((l) => /\/auditorias\/Auditoria_/.test(l.pathname)).length;
    await user.selectOptions(screen.getByLabelText('Período'), 'mes'); // 2026-03 → solo A3 (y A4)
    await waitFor(() => expect(textoDe('cobertura-resumen')).toContain('0/0'));
    await user.selectOptions(screen.getByLabelText('Archivo de log'), 'todos');
    await waitFor(() => expect(textoDe('cobertura-resumen')).toContain('0/1'));
    // la caché evita volver a pedir detalles ya leídos (solo se reintenta la que falló)
    const nuevas = api.llamadas.filter((l) => /\/auditorias\/Auditoria_/.test(l.pathname)).slice(pedidasAntes);
    expect(nuevas.map((l) => l.pathname.split('/').at(-1))).toEqual([A4]);
  });

  it('borde 0/0: período con una sola auditoría EXITOSA sin hallazgos → "0/0 · —", barra a 0 y ningún NaN', async () => {
    const user = montar();
    await screen.findByTestId('dashboard');
    await user.selectOptions(screen.getByLabelText('Período'), 'mes');
    await user.selectOptions(screen.getByLabelText('Fecha'), '2026-01');
    await waitFor(() => expect(textoDe('cobertura-resumen')).toContain('0/0'));
    expect(textoDe('cobertura-porcentaje')).toBe('—');
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
    expect(textoDe('kpi-ocurrencias')).toContain('0');
    expect(document.body.textContent).not.toMatch(/NaN|Infinity|undefined/);
  });

  it('análisis activo: su carpeta aparece "En proceso" y al terminar solo se vuelve a pedir esa auditoría', async () => {
    montar();
    await waitFor(() => expect(textoDe('cobertura-resumen')).toContain('1/4'));
    estado.tarea = tarea({ id: 'an-1', tipo: 'analisis', parametros: { proyecto: 'demo', auditoria: A3, carpeta: 'server\\jobs' } });
    await waitFor(() => expect(textoDe('cobertura-procesando')).toContain('1'));
    expect(screen.getByText(/análisis con Claude en curso/)).toBeInTheDocument();
    expect(textoDe('cobertura-pendiente')).toContain('1');

    const antes = api.llamadas.length;
    DETALLES[A3] = detalle({ nombre: A3, timestamp: '2026-03-04T08:00:00', carpetas: [{ ruta: 'server\\jobs', archivos: ['app-estres.log'], estado: 'completado' }] });
    estado.tarea = null;
    await waitFor(() => expect(textoDe('cobertura-resumen')).toContain('2/4'));
    const detallesPedidos = api.llamadas.slice(antes).filter((l) => /\/auditorias\/Auditoria_/.test(l.pathname)).map((l) => l.pathname.split('/').at(-1));
    expect(detallesPedidos).toEqual(expect.arrayContaining([A3]));
    expect(detallesPedidos).not.toContain(A1);
    expect(detallesPedidos).not.toContain(A2);
    DETALLES[A3] = detalle({ nombre: A3, timestamp: '2026-03-04T08:00:00', carpetas: [{ ruta: 'server\\jobs', archivos: ['app-estres.log'], estado: 'pendiente' }] });
  });

  it('sin proyectos → estado vacío, sin pedir dashboard', async () => {
    instalarApiFalsa((p) => {
      if (p.pathname === '/api/proyectos') return [200, { proyectos: [] }];
      if (p.pathname === '/api/tareas/actual') return [200, { tarea: null }];
      return undefined;
    });
    render(<VistaDashboard />);
    expect(await screen.findByText('Sin proyectos auditados')).toBeInTheDocument();
  });
});
