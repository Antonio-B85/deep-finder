import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../../App.jsx';
import { detalle, errorApi, instalarApiFalsa, tarea } from '../../pruebas/apiFalsa.js';

vi.mock('../../config.js', () => ({
  API_BASE: 'http://127.0.0.1:4790',
  INTERVALO_SONDEO_AUDITORIA_MS: 10,
  INTERVALO_SONDEO_ANALISIS_MS: 10,
  FALLOS_SONDEO_PERMITIDOS: 3,
  CONCURRENCIA_DETALLES: 4,
  CONCURRENCIA_COBERTURA: 3,
  INTERVALO_SONDEO_TAREA_ACTIVA_MS: 10,
}));

const RUTA_CONOCIDA = 'C:\\apps\\demo';
const EXITOSA = tarea({
  estado: 'completada',
  transcurridoMs: 1500,
  resultado: { estado: 'EXITOSA', proyecto: 'demo', auditoria: 'Auditoria_143005_12122026_EXITOSA', totales: { archivosConErrores: 1, erroresUnicos: 2, ocurrencias: 3 }, advertencias: 0, error: null },
});

let api;

/** Monta App con una API falsa; `extra(p)` puede responder antes que los valores por defecto. */
function montar(extra = () => undefined) {
  api = instalarApiFalsa(async (p) => {
    const r = await extra(p);
    if (r !== undefined) return r;
    if (p.pathname === '/api/tareas/actual') return [200, { tarea: null }];
    if (p.pathname === '/api/proyectos') return [200, { proyectos: [{ nombre: 'demo', auditorias: 1 }] }];
    if (p.pathname === '/api/proyectos/demo/auditorias') {
      return [200, { auditorias: [{ nombre: 'Auditoria_143005_12122026_EXITOSA', estado: 'EXITOSA', resumenDisponible: true, rutaAplicativo: RUTA_CONOCIDA, timestamp: '2026-12-12T14:30:05' }] }];
    }
    if (p.pathname === '/api/proyectos/demo/auditorias/Auditoria_143005_12122026_EXITOSA') {
      return [200, detalle({ nombre: 'Auditoria_143005_12122026_EXITOSA', timestamp: '2026-12-12T14:30:05', carpetas: [{ ruta: 'client' }] })];
    }
    if (p.metodo === 'POST' && p.pathname === '/api/tareas/auditoria') return [202, { tarea: tarea() }];
    if (p.pathname === `/api/tareas/${tarea().id}`) return [200, { tarea: EXITOSA }];
    return undefined;
  });
  const user = userEvent.setup();
  render(<App />);
  return user;
}

const barra = () => screen.getByLabelText('Ruta del proyecto');
const botonAuditar = () => screen.getByRole('button', { name: /^Audit(ar|ando…)$/ });
const terminal = () => screen.queryByTestId('mini-terminal');
const postsAuditoria = () => api.llamadas.filter((l) => l.metodo === 'POST' && l.pathname === '/api/tareas/auditoria');

async function escribir(user, texto) {
  await user.clear(barra());
  await user.type(barra(), texto);
}

afterEach(() => {
  // Ejecución jamás llama al Módulo 2 ni a Claude.
  expect(api.llamadas.some((l) => l.pathname.includes('/tareas/analisis') || l.pathname.includes('/sistema/claude'))).toBe(false);
  delete window.showDirectoryPicker;
});

describe('Ejecución', () => {
  it('Auditar está deshabilitado con la barra vacía', async () => {
    montar();
    expect(botonAuditar()).toBeDisabled();
    expect(terminal()).toBeNull();
  });

  it('bloquea al instante, un solo POST ante doble envío, terminal en vivo y fin exitoso', async () => {
    let soltar;
    const user = montar((p) => {
      if (p.metodo === 'POST' && p.pathname === '/api/tareas/auditoria') return new Promise((res) => (soltar = () => res([202, { tarea: tarea() }])));
      return undefined;
    });
    await escribir(user, RUTA_CONOCIDA);
    const form = barra().closest('form');
    act(() => {
      fireEvent.submit(form);
      fireEvent.submit(form);
    });
    expect(barra()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Buscar carpeta' })).toBeDisabled();
    expect(botonAuditar()).toBeDisabled();
    expect(terminal()).toHaveTextContent(`> auditar "${RUTA_CONOCIDA}"`);
    await waitFor(() => expect(postsAuditoria()).toHaveLength(1));
    await act(async () => soltar());

    const titulo = await screen.findByText('Auditoría Exitosa');
    expect(titulo.closest('.estado--completado')).not.toBeNull();
    expect(terminal()).toHaveTextContent(/Tarea \S+… aceptada/);
    expect(terminal()).not.toHaveTextContent(/m[oó]dulo/i);
    expect(terminal()).toHaveTextContent('Resultado: EXITOSA · proyecto demo');
    expect(postsAuditoria()).toHaveLength(1);
    expect(postsAuditoria()[0].cuerpo).toEqual({ rutaAplicativo: RUTA_CONOCIDA });
  });

  it('"Ir a Auditoría" navega y oculta el terminal hasta una nueva ejecución', async () => {
    const user = montar();
    await escribir(user, RUTA_CONOCIDA);
    await user.click(botonAuditar());
    await user.click(await screen.findByRole('button', { name: 'Ir a Auditoría' }));
    expect(screen.getByRole('button', { name: 'Auditoría' })).toHaveAttribute('aria-current', 'page');
    expect(await screen.findByRole('heading', { name: 'Auditoría de Hallazgos' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ejecución' }));
    expect(terminal()).toBeNull();
    expect(barra()).toHaveValue(RUTA_CONOCIDA);
  });

  it('cambiar de pestaña tras una auditoría exitosa también oculta el terminal', async () => {
    const user = montar();
    await escribir(user, RUTA_CONOCIDA);
    await user.click(botonAuditar());
    await screen.findByText('Auditoría Exitosa');
    await user.click(screen.getByRole('button', { name: 'Dashboard' }));
    await user.click(screen.getByRole('button', { name: 'Ejecución' }));
    expect(terminal()).toBeNull();
  });

  const variantesFallo = [
    ['400 RUTA_INVALIDA', (p) => (p.metodo === 'POST' ? errorApi(400, 'RUTA_INVALIDA', 'No existe la carpeta') : undefined), /RUTA_INVALIDA/],
    [
      '409 TAREA_EN_CURSO',
      (p) => (p.metodo === 'POST' ? errorApi(409, 'TAREA_EN_CURSO', 'Ya hay una tarea en curso', { tareaActiva: { tipo: 'analisis' } }) : undefined),
      /TAREA_EN_CURSO.*tarea activa: análisis/,
    ],
    ['tarea fallida', (p) => (p.pathname.startsWith('/api/tareas/tarea') ? [200, { tarea: tarea({ estado: 'fallida', error: { code: 'ERROR_TAREA', mensaje: 'boom' } }) }] : undefined), /ERROR_TAREA: boom/],
    [
      'resultado FALLIDA',
      (p) =>
        p.pathname.startsWith('/api/tareas/tarea')
          ? [200, { tarea: tarea({ estado: 'completada', resultado: { estado: 'FALLIDA', totales: {}, error: { codigo: 'EACCES', mensaje: 'sin permiso' } } }) }]
          : undefined,
      /Resultado: FALLIDA[\s\S]*EACCES/,
    ],
  ];

  it.each(variantesFallo)('fallo (%s) → rojo + "Por favor vuelva a intentarlo" + Aceptar oculta', async (_n, extra, esperado) => {
    const user = montar(extra);
    await escribir(user, RUTA_CONOCIDA);
    await user.click(botonAuditar());
    const titulo = await screen.findByText('Auditoría Fallida');
    expect(titulo.closest('.estado--fallido')).not.toBeNull();
    expect(screen.getByText('Por favor vuelva a intentarlo')).toBeInTheDocument();
    expect(terminal().textContent).toMatch(esperado);
    // cambiar de pestaña NO oculta un fallo: solo Aceptar
    await user.click(screen.getByRole('button', { name: 'Dashboard' }));
    await user.click(screen.getByRole('button', { name: 'Ejecución' }));
    expect(terminal()).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Aceptar y cerrar el resultado' }));
    expect(terminal()).toBeNull();
    expect(barra()).toHaveValue(RUTA_CONOCIDA);
    expect(barra()).toBeEnabled();
  });

  it('ruta libre con espacios no conocida: pista informativa y se envía tal cual', async () => {
    const user = montar();
    const ruta = 'D:\\Mis Apps\\nueva carpeta';
    await screen.findByRole('button', { name: 'Auditar' });
    await escribir(user, ruta);
    expect(await screen.findByTestId('pista-ruta')).toHaveTextContent('Esta ruta no figura entre las auditadas; se enviará tal cual al servidor.');
    expect(botonAuditar()).toBeEnabled();
    await user.click(botonAuditar());
    await screen.findByText('Auditoría Exitosa');
    expect(postsAuditoria()[0].cuerpo).toEqual({ rutaAplicativo: ruta });
  });

  it('ruta relativa: muestra la pista y aun así se envía (valida el servidor)', async () => {
    const user = montar((p) => (p.metodo === 'POST' ? errorApi(400, 'RUTA_INVALIDA', 'La ruta del aplicativo debe ser absoluta') : undefined));
    await escribir(user, 'relativa\\carpeta');
    expect(await screen.findByTestId('pista-ruta')).toBeInTheDocument();
    await user.click(botonAuditar());
    await screen.findByText('Auditoría Fallida');
    expect(postsAuditoria()[0].cuerpo).toEqual({ rutaAplicativo: 'relativa\\carpeta' });
  });

  it('carpeta creada después: misma cadena exacta en el reintento, que termina exitoso', async () => {
    let existe = false;
    const ruta = 'D:\\Mis Apps\\aun no existe';
    const user = montar((p) => (p.metodo === 'POST' && !existe ? errorApi(400, 'RUTA_INVALIDA', `No existe la carpeta: ${ruta}`) : undefined));
    await escribir(user, ruta);
    await user.click(botonAuditar());
    await screen.findByText('Auditoría Fallida');
    await user.click(screen.getByRole('button', { name: 'Aceptar y cerrar el resultado' }));
    expect(barra()).toHaveValue(ruta);
    existe = true;
    await user.click(botonAuditar());
    await screen.findByText('Auditoría Exitosa');
    expect(postsAuditoria().map((l) => l.cuerpo.rutaAplicativo)).toEqual([ruta, ruta]);
  });

  it('lupa: rutas conocidas rellenan la barra', async () => {
    const user = montar();
    await user.click(screen.getByRole('button', { name: 'Buscar carpeta' }));
    const lista = await screen.findByRole('list', { name: 'Rutas ya auditadas' });
    await user.click(within(lista).getByRole('button', { name: RUTA_CONOCIDA }));
    expect(barra()).toHaveValue(RUTA_CONOCIDA);
    expect(screen.queryByTestId('pista-ruta')).toBeNull();
    // el panel de rutas conocidas se cierra solo y el foco vuelve a la lupa
    expect(screen.queryByRole('list', { name: 'Rutas ya auditadas' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Buscar carpeta' })).toHaveFocus();
  });

  it('lupa + selector nativo: el nombre coincide con una ruta conocida → autocompleta', async () => {
    window.showDirectoryPicker = vi.fn(async () => ({ name: 'DEMO' }));
    const user = montar();
    await user.click(screen.getByRole('button', { name: 'Buscar carpeta' }));
    await screen.findByRole('list', { name: 'Rutas ya auditadas' });
    await user.click(screen.getByRole('button', { name: 'Elegir carpeta en el equipo…' }));
    await waitFor(() => expect(barra()).toHaveValue(RUTA_CONOCIDA));
    expect(screen.queryByRole('list', { name: 'Rutas ya auditadas' })).toBeNull();
  });

  it('lupa + selector nativo sin coincidencia: conserva lo escrito, avisa y no bloquea', async () => {
    window.showDirectoryPicker = vi.fn(async () => ({ name: 'otra-app' }));
    const user = montar();
    await escribir(user, 'E:\\trabajo\\otra-app');
    await user.click(screen.getByRole('button', { name: 'Buscar carpeta' }));
    await screen.findByRole('list', { name: 'Rutas ya auditadas' });
    await user.click(screen.getByRole('button', { name: 'Elegir carpeta en el equipo…' }));
    expect(screen.queryByRole('list', { name: 'Rutas ya auditadas' })).toBeNull();
    expect(await screen.findByTestId('aviso-carpeta')).toHaveTextContent('El navegador solo entregó el nombre de la carpeta («otra-app»)');
    expect(barra()).toHaveValue('E:\\trabajo\\otra-app');
    expect(botonAuditar()).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Usar «otra-app»' }));
    expect(barra()).toHaveValue('otra-app');
  });

  it('lupa con input webkitdirectory (sin showDirectoryPicker) y barra vacía → escribe el nombre', async () => {
    const user = montar();
    await user.click(screen.getByRole('button', { name: 'Buscar carpeta' }));
    await screen.findByRole('list', { name: 'Rutas ya auditadas' });
    const input = screen.getByTestId('selector-nativo');
    const archivo = new File(['x'], 'a.log');
    Object.defineProperty(archivo, 'webkitRelativePath', { value: 'carpeta-nueva/logs/a.log' });
    fireEvent.change(input, { target: { files: [archivo] } });
    expect(barra()).toHaveValue('carpeta-nueva');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('list', { name: 'Rutas ya auditadas' })).toBeNull();
    expect(screen.getByTestId('aviso-carpeta')).toBeInTheDocument();
  });

  it('reenganche: una auditoría en curso al abrir la app se sigue hasta el final', async () => {
    montar((p) => (p.pathname === '/api/tareas/actual' ? [200, { tarea: tarea({ parametros: { rutaAplicativo: RUTA_CONOCIDA, proyecto: 'demo' } }) }] : undefined));
    expect(await screen.findByText(/Reanudando el seguimiento/)).toBeInTheDocument();
    expect(await screen.findByText('Auditoría Exitosa')).toBeInTheDocument();
  });

  it('con un análisis en curso, Auditar queda deshabilitado con aviso', async () => {
    const user = montar((p) => (p.pathname === '/api/tareas/actual' ? [200, { tarea: tarea({ tipo: 'analisis', fase: 'consultando_claude' }) }] : undefined));
    await escribir(user, RUTA_CONOCIDA);
    expect(await screen.findByText(/Hay un análisis en curso en Auditoría/)).toBeInTheDocument();
    expect(botonAuditar()).toBeDisabled();
  });
});
