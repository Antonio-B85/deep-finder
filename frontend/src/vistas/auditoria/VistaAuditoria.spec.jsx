import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { detalle, errorApi, instalarApiFalsa, tarea } from '../../pruebas/apiFalsa.js';
import { VistaAuditoria } from './VistaAuditoria.jsx';

vi.mock('../../config.js', () => ({
  API_BASE: 'http://127.0.0.1:4790',
  INTERVALO_SONDEO_AUDITORIA_MS: 10,
  INTERVALO_SONDEO_ANALISIS_MS: 10,
  FALLOS_SONDEO_PERMITIDOS: 3,
  CONCURRENCIA_DETALLES: 4,
}));

const A1 = 'Auditoria_150000_12122026_EXITOSA';
const A2 = 'Auditoria_143005_12122026_EXITOSA';
const URL_HTML = `/api/reportes/demo/${A1}/client/src/components/claude_response/MEJORA_CLIENT_SRC_COMPONENTS_150500_12122026_COMPLETA.html`;

let api;
let estados;
let analisisTerminado;
let resultadoAnalisis;
let respuestaPost;
let inicioPost = 0;

function detalles() {
  const html = (estado) => (estado === 'completado' || estado === 'fallido' ? { nombre: 'MEJORA_X.html', url: URL_HTML } : null);
  return {
    [A1]: detalle({
      nombre: A1,
      timestamp: '2026-12-12T15:00:00',
      carpetas: [
        { ruta: '', archivos: ['server.log'], estado: estados.raiz, html: html(estados.raiz) },
        { ruta: 'client\\src\\components', archivos: ['app.log'], estado: estados.comp, html: html(estados.comp) },
      ],
    }),
    [A2]: detalle({ nombre: A2, timestamp: '2026-12-12T14:30:05', carpetas: [{ ruta: 'server\\routes', archivos: ['api.log'], estado: estados.rutas, html: html(estados.rutas) }] }),
  };
}

function montar() {
  api = instalarApiFalsa(async (p) => {
    if (p.pathname === '/api/proyectos') return [200, { proyectos: [{ nombre: 'demo' }, { nombre: 'otro' }] }];
    if (p.pathname === '/api/tareas/actual') return [200, { tarea: null }];
    if (p.pathname === '/api/proyectos/demo/auditorias') {
      return [
        200,
        {
          auditorias: [
            { nombre: A1, estado: 'EXITOSA', resumenDisponible: true },
            { nombre: 'Auditoria_160000_12122026_EN_CURSO', estado: 'EN_CURSO', resumenDisponible: false },
            { nombre: A2, estado: 'EXITOSA', resumenDisponible: true },
          ],
        },
      ];
    }
    if (p.pathname === '/api/proyectos/otro/auditorias') return [200, { auditorias: [] }];
    const m = /^\/api\/proyectos\/demo\/auditorias\/([^/]+)(\/bloques)?$/.exec(p.pathname);
    if (m && m[2]) {
      return [
        200,
        {
          origen: p.query.get('log'),
          errores: [{ n: 1, patronId: 'ERROR', count: 2, lineasOcurrencia: [3, 9], masOcurrencias: false, truncado: false, bloque: [{ numero: 3, texto: 'ERROR conexión rechazada a la base', disparadora: true }] }],
        },
      ];
    }
    if (m) return [200, detalles()[m[1]]];
    if (p.metodo === 'POST' && p.pathname === '/api/tareas/analisis') {
      inicioPost = Date.now();
      return respuestaPost(p);
    }
    if (p.pathname === '/api/tareas/an-1') {
      const fin = analisisTerminado();
      if (fin) {
        if (resultadoAnalisis.resultado?.estado === 'COMPLETA') estados.comp = 'completado';
        return [200, { tarea: tarea({ id: 'an-1', tipo: 'analisis', ...resultadoAnalisis }) }];
      }
      // el backend informa el tiempo real transcurrido (empieza en 61 s para comprobar el formato mm:ss)
      return [200, { tarea: tarea({ id: 'an-1', tipo: 'analisis', fase: 'consultando_claude', transcurridoMs: 61_000 + (Date.now() - inicioPost) }) }];
    }
    return undefined;
  });
  const user = userEvent.setup();
  render(<VistaAuditoria proyectoInicial="demo" />);
  return user;
}

const tarjetaDe = (ruta) => screen.getAllByTestId('tarjeta-carpeta').find((t) => within(t).getByTestId('tarjeta-ruta').textContent === ruta);
const estadoDe = (ruta) => within(tarjetaDe(ruta)).getByTestId('estado-carpeta').textContent;
const boton = (ruta, nombre) => within(tarjetaDe(ruta)).getByRole('button', { name: nombre });

beforeEach(() => {
  estados = { raiz: 'completado', comp: 'pendiente', rutas: 'fallido' };
  analisisTerminado = () => true;
  resultadoAnalisis = { estado: 'completada', resultado: { estado: 'COMPLETA', motivo: null, motivosIncompleta: [] } };
  respuestaPost = () => [202, { tarea: tarea({ id: 'an-1', tipo: 'analisis', fase: 'consultando_claude' }) }];
  window.open = vi.fn();
});

describe('Auditoría', () => {
  it('título, selector de proyecto y tarjetas ordenadas (más reciente primero, desempate documentado)', async () => {
    montar();
    expect(screen.getByRole('heading', { name: 'Auditoría de Hallazgos' })).toBeInTheDocument();
    await screen.findAllByTestId('tarjeta-carpeta');
    expect(screen.getByLabelText('Proyecto')).toHaveValue('demo');
    // A1 (15:00) antes que A2 (14:30); dentro de A1: app.log < server.log → components antes que raíz
    expect(screen.getAllByTestId('tarjeta-ruta').map((n) => n.textContent)).toEqual(['client\\src\\components', '(raíz)', 'server\\routes']);
    expect(within(tarjetaDe('server\\routes')).getByTestId('tarjeta-fecha')).toHaveTextContent('FECHA HORA 12/12/2026 14:30:05');
    expect(within(tarjetaDe('(raíz)')).getByTestId('tarjeta-fecha')).toHaveTextContent('FECHA HORA 12/12/2026 15:00:00');
    expect(tarjetaDe('(raíz)')).toHaveTextContent('1 archivos .log · 2 errores únicos · 3 ocurrencias');
    // la auditoría EN_CURSO no se pide
    expect(api.llamadas.some((l) => l.pathname.includes('EN_CURSO'))).toBe(false);
  });

  it('filtro de auditoría', async () => {
    const user = montar();
    await screen.findAllByTestId('tarjeta-carpeta');
    await user.selectOptions(screen.getByLabelText('Auditoría'), A2);
    expect(screen.getAllByTestId('tarjeta-ruta').map((n) => n.textContent)).toEqual(['server\\routes']);
  });

  it('estados y colores centralizados: No procesado, Completado, Fallido', async () => {
    montar();
    await screen.findAllByTestId('tarjeta-carpeta');
    expect(estadoDe('client\\src\\components')).toBe('No procesado');
    expect(tarjetaDe('client\\src\\components')).toHaveClass('estado--pendiente');
    expect(estadoDe('(raíz)')).toBe('Completado');
    expect(tarjetaDe('(raíz)')).toHaveClass('estado--completado');
    expect(estadoDe('server\\routes')).toBe('Fallido');
    expect(tarjetaDe('server\\routes')).toHaveClass('estado--fallido');
    expect(boton('client\\src\\components', 'Abrir HTML')).toBeDisabled();
    expect(boton('server\\routes', 'Abrir HTML')).toBeDisabled();
    expect(boton('server\\routes', 'Procesar')).toBeEnabled();
  });

  it('desplegar: archivos .log replicados y detalle real de bloques', async () => {
    const user = montar();
    await screen.findAllByTestId('tarjeta-carpeta');
    await user.click(within(tarjetaDe('server\\routes')).getByRole('button', { name: /server\\routes/ }));
    const archivo = await screen.findByRole('button', { name: /api_143005_12122026_revision_exitosa\.log/ });
    expect(archivo).toHaveTextContent('Origen: server\\routes\\api.log');
    expect(archivo).toHaveTextContent('2 errores · 3 ocurrencias');
    await user.click(archivo);
    const bloques = await screen.findByTestId('bloques');
    expect(bloques).toHaveTextContent('[#1] patrón: ERROR | count: 2 | líneas: 3, 9');
    expect(bloques).toHaveTextContent('ERROR conexión rechazada a la base');
    const pedido = api.llamadas.find((l) => l.pathname.endsWith('/bloques'));
    expect(pedido.query.get('log')).toBe('server\\routes\\api.log');
  });

  it('Abrir HTML abre el informe del Módulo 3 en una pestaña nueva', async () => {
    const user = montar();
    await screen.findAllByTestId('tarjeta-carpeta');
    await user.click(boton('(raíz)', 'Abrir HTML'));
    expect(window.open).toHaveBeenCalledWith(`http://127.0.0.1:4790${URL_HTML}`, '_blank', 'noopener');
  });

  it('botones con ícono (sin cambiar su nombre accesible), insignia de Estado y filtros en una fila con Actualizar debajo', async () => {
    montar();
    await screen.findAllByTestId('tarjeta-carpeta');
    const procesar = boton('client\\src\\components', 'Procesar');
    const abrir = boton('client\\src\\components', 'Abrir HTML');
    expect(procesar.firstElementChild?.tagName.toLowerCase()).toBe('svg');
    expect(procesar.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(abrir.lastElementChild?.tagName.toLowerCase()).toBe('svg');
    expect(abrir.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    const tarjeta = tarjetaDe('client\\src\\components');
    expect(within(tarjeta).getByText('Estado')).toBeInTheDocument();
    const insignia = within(tarjeta).getByTestId('estado-carpeta').firstElementChild;
    expect(insignia).toHaveClass('insignia');
    expect(insignia.tagName.toLowerCase()).toBe('span');
    expect(insignia.closest('button')).toBeNull();
    const fila = screen.getByLabelText('Proyecto').closest('.filtros__fila');
    expect(fila).toContainElement(screen.getByLabelText('Auditoría'));
    const actualizar = screen.getByRole('button', { name: 'Actualizar' });
    expect(fila).not.toContainElement(actualizar);
    expect(actualizar.parentElement).toBe(fila.parentElement);
    expect(fila.nextElementSibling).toBe(actualizar);
  });

  it('Procesar: No procesado → En proceso (indicador + mm:ss, resto bloqueado) → Completado', async () => {
    let fin = false;
    analisisTerminado = () => fin;
    const user = montar();
    await screen.findAllByTestId('tarjeta-carpeta');
    await user.click(boton('client\\src\\components', 'Procesar'));
    await waitFor(() => expect(estadoDe('client\\src\\components')).toMatch(/^En proceso · 01:0\d$/));
    expect(tarjetaDe('client\\src\\components')).toHaveClass('estado--procesando');
    expect(boton('client\\src\\components', 'Procesando…')).toBeDisabled();
    expect(boton('client\\src\\components', 'Abrir HTML')).toBeDisabled();
    expect(boton('server\\routes', 'Procesar')).toBeDisabled();
    const post = api.llamadas.find((l) => l.metodo === 'POST');
    expect(post.cuerpo).toEqual({ proyecto: 'demo', auditoria: A1, carpeta: 'client\\src\\components' });
    // el contador avanza mientras sigue en proceso (sin timeout de cliente)
    const antes = within(tarjetaDe('client\\src\\components')).getByTestId('transcurrido').textContent;
    await new Promise((r) => setTimeout(r, 1100));
    expect(within(tarjetaDe('client\\src\\components')).getByTestId('transcurrido').textContent).not.toBe(antes);
    fin = true;
    await waitFor(() => expect(estadoDe('client\\src\\components')).toBe('Completado'));
    expect(boton('client\\src\\components', 'Abrir HTML')).toBeEnabled();
    expect(boton('server\\routes', 'Procesar')).toBeEnabled();
  });

  it('INCOMPLETA → Fallido con motivo y Procesar habilitado para reintentar', async () => {
    resultadoAnalisis = { estado: 'completada', resultado: { estado: 'INCOMPLETA', motivo: 'CLI_NO_ENCONTRADO', motivosIncompleta: [] } };
    const user = montar();
    await screen.findAllByTestId('tarjeta-carpeta');
    await user.click(boton('client\\src\\components', 'Procesar'));
    await waitFor(() => expect(estadoDe('client\\src\\components')).toBe('Fallido'));
    expect(within(tarjetaDe('client\\src\\components')).getByTestId('motivo')).toHaveTextContent('Motivo: CLI_NO_ENCONTRADO');
    expect(boton('client\\src\\components', 'Procesar')).toBeEnabled();
    resultadoAnalisis = { estado: 'completada', resultado: { estado: 'COMPLETA' } };
    await user.click(boton('client\\src\\components', 'Procesar'));
    await waitFor(() => expect(estadoDe('client\\src\\components')).toBe('Completado'));
    expect(api.llamadas.filter((l) => l.metodo === 'POST')).toHaveLength(2);
  });

  it('tarea fallida o caída real de la API durante el sondeo → Fallido', async () => {
    resultadoAnalisis = { estado: 'fallida', error: { code: 'ERROR_TAREA', mensaje: 'explotó' } };
    const user = montar();
    await screen.findAllByTestId('tarjeta-carpeta');
    await user.click(boton('client\\src\\components', 'Procesar'));
    await waitFor(() => expect(estadoDe('client\\src\\components')).toBe('Fallido'));
    expect(within(tarjetaDe('client\\src\\components')).getByTestId('motivo')).toHaveTextContent('ERROR_TAREA: explotó');
  });

  it.each([
    ['409 TAREA_EN_CURSO', errorApi(409, 'TAREA_EN_CURSO', 'Ya hay una tarea en curso')],
    ['422 CARPETA_SIN_HALLAZGOS', errorApi(422, 'CARPETA_SIN_HALLAZGOS', 'La carpeta no tiene errores')],
  ])('%s al lanzar → alerta en la tarjeta, sin pasar a Fallido', async (_n, resp) => {
    respuestaPost = () => resp;
    const user = montar();
    await screen.findAllByTestId('tarjeta-carpeta');
    await user.click(boton('client\\src\\components', 'Procesar'));
    expect(await within(tarjetaDe('client\\src\\components')).findByRole('alert')).toHaveTextContent(resp[1].error.code);
    expect(estadoDe('client\\src\\components')).toBe('No procesado');
    expect(boton('client\\src\\components', 'Procesar')).toBeEnabled();
  });

  it('5xx al lanzar → Fallido', async () => {
    respuestaPost = () => errorApi(500, 'ERROR_INTERNO', 'Error interno');
    const user = montar();
    await screen.findAllByTestId('tarjeta-carpeta');
    await user.click(boton('client\\src\\components', 'Procesar'));
    await waitFor(() => expect(estadoDe('client\\src\\components')).toBe('Fallido'));
  });

  it('proyecto sin auditorías → estado vacío', async () => {
    const user = montar();
    await screen.findAllByTestId('tarjeta-carpeta');
    await user.selectOptions(screen.getByLabelText('Proyecto'), 'otro');
    expect(await screen.findByText('Sin carpetas con errores')).toBeInTheDocument();
  });
});
