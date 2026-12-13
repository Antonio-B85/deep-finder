import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { configuracionFalsa, errorApi, instalarApiFalsa, tarea } from '../../pruebas/apiFalsa.js';
import { sinSaltosDeLinea } from './EditorPatrones.jsx';
import { VistaConfiguracion } from './VistaConfiguracion.jsx';

vi.mock('../../config.js', () => ({
  API_BASE: 'http://127.0.0.1:4790',
  INTERVALO_SONDEO_TAREA_ACTIVA_MS: 20,
}));

let estado;
let api;

function montar({ tareaActiva = null, put, props = {} } = {}) {
  estado = { tarea: tareaActiva, config: configuracionFalsa() };
  api = instalarApiFalsa((p) => {
    if (p.pathname === '/api/tareas/actual') return [200, { tarea: estado.tarea }];
    if (p.pathname === '/api/config' && p.metodo === 'GET') return [200, estado.config];
    if (p.pathname === '/api/config' && p.metodo === 'PUT') {
      if (put) return put(p);
      estado.config = { ...estado.config, editable: { ...estado.config.editable, ...p.cuerpo } };
      return [200, estado.config];
    }
    return undefined;
  });
  const user = userEvent.setup();
  render(<VistaConfiguracion {...props} />);
  return user;
}

const puts = () => api.llamadas.filter((l) => l.metodo === 'PUT');
const guardar = () => screen.getByRole('button', { name: 'Guardar configuración' });

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Configuración', () => {
  it('carga los valores editables; la sección interna nunca aparece y la de solo lectura está deshabilitada', async () => {
    montar();
    expect(await screen.findByLabelText('Tamaño máximo de archivo (MB)')).toHaveValue(50);
    expect(screen.getByLabelText('Líneas de contexto previo')).toHaveValue(5);
    expect(screen.getByLabelText('Máximo de líneas por bloque')).toHaveValue(50);
    expect(screen.getByText('.log')).toBeInTheDocument();
    expect(screen.getAllByTestId('fila-patron')).toHaveLength(2);

    const lectura = screen.getByTestId('solo-lectura');
    expect(lectura).toBeDisabled();
    expect(within(lectura).getByText('node_modules')).toBeInTheDocument();
    expect(within(lectura).getByRole('checkbox')).toBeDisabled();
    expect(within(lectura).getByRole('checkbox')).toBeChecked();
    expect(lectura).toHaveTextContent('Sí');

    const texto = document.body.textContent;
    expect(texto).not.toMatch(/claude|comando|modelo-secreto|claude-wsl|timeoutSegundos|servidor/i);
    expect(document.body.innerHTML).not.toMatch(/claude-wsl|modelo-secreto/);
    expect(guardar()).toBeDisabled();
    expect(screen.getByTestId('estado-cambios')).toHaveTextContent('Sin cambios pendientes');
  });

  it('editar números, extensiones y patrones → PUT con solo las claves cambiadas y sin soloLectura', async () => {
    const user = montar();
    const tamano = await screen.findByLabelText('Tamaño máximo de archivo (MB)');
    await user.clear(tamano);
    await user.type(tamano, '25');
    await user.clear(screen.getByLabelText('Líneas de contexto previo'));
    await user.type(screen.getByLabelText('Líneas de contexto previo'), '3');
    await user.clear(screen.getByLabelText('Máximo de líneas por bloque'));
    await user.type(screen.getByLabelText('Máximo de líneas por bloque'), '120');

    await user.type(screen.getByLabelText('Nueva extensión'), 'OUT');
    await user.click(screen.getByRole('button', { name: 'Añadir extensión' }));
    expect(screen.getByText('.out')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Quitar .txt' }));

    // desactivar FATAL, editar ERROR, añadir y eliminar un patrón
    const filas = screen.getAllByTestId('fila-patron');
    await user.click(within(filas[1]).getByRole('checkbox'));
    const regexError = within(filas[0]).getByLabelText('Expresión regular');
    await user.clear(regexError);
    await user.type(regexError, 'ERROR|ERR');
    await user.click(screen.getByRole('button', { name: 'Añadir patrón' }));
    const nueva = screen.getAllByTestId('fila-patron')[2];
    await user.type(within(nueva).getByLabelText('Identificador'), 'Timeout');
    await user.type(within(nueva).getByLabelText('Expresión regular'), 'timed out');
    await user.type(within(nueva).getByLabelText('Flags'), 'i');
    await user.click(screen.getByRole('button', { name: 'Añadir patrón' }));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await user.click(screen.getByRole('button', { name: 'Eliminar patrón patrón 4' }));
    expect(window.confirm).toHaveBeenCalled();
    expect(screen.getAllByTestId('fila-patron')).toHaveLength(3);

    expect(screen.getByTestId('estado-cambios')).toHaveTextContent('Cambios sin guardar (5)');
    await user.click(guardar());
    await screen.findByText(/Configuración guardada/);
    expect(puts()).toHaveLength(1);
    expect(puts()[0].cuerpo).toEqual({
      tamanoMaximoArchivoMB: 25,
      lineasContextoPrevio: 3,
      maxLineasBloque: 120,
      extensionesValidas: ['.log', '.out'],
      patrones: [
        { id: 'ERROR', regex: 'ERROR|ERR', flags: '', activo: true },
        { id: 'FATAL', regex: '\\bFATAL\\b', flags: '', activo: false },
        { id: 'Timeout', regex: 'timed out', flags: 'i', activo: true },
      ],
    });
    expect(Object.keys(puts()[0].cuerpo)).not.toContain('soloLectura');
    expect(screen.getByTestId('estado-cambios')).toHaveTextContent('Sin cambios pendientes');
  });

  it('solo cambia un número → el PUT lleva solo esa clave', async () => {
    const user = montar();
    const bloque = await screen.findByLabelText('Máximo de líneas por bloque');
    await user.clear(bloque);
    await user.type(bloque, '60');
    await user.click(guardar());
    await screen.findByText(/Configuración guardada/);
    expect(puts()[0].cuerpo).toEqual({ maxLineasBloque: 60 });
  });

  it('errores de validación: regex inválida o id repetido bloquean el guardado con el error junto al campo', async () => {
    const user = montar();
    await screen.findAllByTestId('fila-patron');
    const filas = screen.getAllByTestId('fila-patron');
    const regex = within(filas[0]).getByLabelText('Expresión regular');
    await user.clear(regex);
    await user.type(regex, '(sin cerrar');
    expect(regex).toHaveAttribute('aria-invalid', 'true');
    expect(within(filas[0]).getByText(/Expresión no válida/)).toBeInTheDocument();
    expect(guardar()).toBeDisabled();

    await user.clear(regex);
    await user.type(regex, 'ok');
    const id = within(filas[1]).getByLabelText('Identificador');
    await user.clear(id);
    await user.type(id, 'error');
    expect(within(filas[1]).getByText('Identificador repetido: error')).toBeInTheDocument();
    expect(guardar()).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Descartar cambios' }));
    expect(within(screen.getAllByTestId('fila-patron')[1]).getByLabelText('Identificador')).toHaveValue('FATAL');
    expect(puts()).toHaveLength(0);
  });

  it('extensión duplicada o no válida no se añade; la última no se puede quitar', async () => {
    const user = montar();
    await user.type(await screen.findByLabelText('Nueva extensión'), '.log');
    await user.click(screen.getByRole('button', { name: 'Añadir extensión' }));
    expect(screen.getByText('La extensión .log ya está en la lista')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Quitar .txt' }));
    expect(screen.getByRole('button', { name: 'Quitar .log' })).toBeDisabled();
  });

  it('tarea en curso → campos y guardado deshabilitados con aviso, antes de que el servidor responda 409', async () => {
    montar({ tareaActiva: tarea({ id: 'an-1', tipo: 'analisis' }) });
    expect(await screen.findByTestId('aviso-bloqueo')).toHaveTextContent('Hay un análisis con Claude en curso');
    expect(screen.getByLabelText('Tamaño máximo de archivo (MB)')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Añadir patrón' })).toBeDisabled();
    expect(guardar()).toBeDisabled();

    estado.tarea = null;
    await waitFor(() => expect(screen.queryByTestId('aviso-bloqueo')).not.toBeInTheDocument());
    expect(screen.getByLabelText('Tamaño máximo de archivo (MB)')).not.toBeDisabled();
  });

  it('auditoría en curso en Ejecución (prop) también bloquea', async () => {
    montar({ props: { auditoriaEnEjecucion: true } });
    expect(await screen.findByTestId('aviso-bloqueo')).toHaveTextContent('Hay una auditoría en curso');
    expect(screen.getByLabelText('Líneas de contexto previo')).toBeDisabled();
  });

  it('409 TAREA_EN_CURSO del servidor → aviso, borrador conservado y sin cambios perdidos', async () => {
    const user = montar({ put: () => errorApi(409, 'TAREA_EN_CURSO', 'No se puede cambiar la configuración mientras hay una tarea en curso') });
    const bloque = await screen.findByLabelText('Máximo de líneas por bloque');
    await user.clear(bloque);
    await user.type(bloque, '70');
    await user.click(guardar());
    expect(await screen.findByRole('alert')).toHaveTextContent('(TAREA_EN_CURSO). Tus cambios se conservan.');
    expect(screen.getByTestId('aviso-bloqueo')).toBeInTheDocument();
    expect(screen.getByLabelText('Máximo de líneas por bloque')).toHaveValue(70);
    expect(guardar()).toBeDisabled();
  });

  it('400 CLAVE_NO_EDITABLE y CONFIG_INVALIDA → alerta con el código; 409 PATRON_DUPLICADO marca el campo', async () => {
    let respuesta = errorApi(400, 'CLAVE_NO_EDITABLE', 'Claves no editables desde la interfaz: claude');
    const user = montar({ put: () => respuesta });
    const bloque = await screen.findByLabelText('Máximo de líneas por bloque');
    await user.clear(bloque);
    await user.type(bloque, '70');
    await user.click(guardar());
    expect(await screen.findByRole('alert')).toHaveTextContent('(CLAVE_NO_EDITABLE)');

    respuesta = errorApi(400, 'CONFIG_INVALIDA', 'patrones[1]: regex inválida');
    await user.type(bloque, '1');
    await user.click(guardar());
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('(CONFIG_INVALIDA)'));
    expect(within(screen.getAllByTestId('fila-patron')[1]).getByText('patrones[1]: regex inválida')).toBeInTheDocument();

    respuesta = errorApi(409, 'PATRON_DUPLICADO', 'Id de patrón repetido: FATAL');
    await user.type(bloque, '2');
    await user.click(guardar());
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('(PATRON_DUPLICADO)'));
    const idFatal = within(screen.getAllByTestId('fila-patron')[1]).getByLabelText('Identificador');
    expect(idFatal).toHaveAttribute('aria-invalid', 'true');
  });

  it('fallo de carga → alerta con Reintentar', async () => {
    let primera = true;
    instalarApiFalsa((p) => {
      if (p.pathname === '/api/tareas/actual') return [200, { tarea: null }];
      if (p.pathname === '/api/config') {
        if (primera) {
          primera = false;
          return errorApi(500, 'CONFIG_ILEGIBLE', 'El archivo de configuración no es JSON válido');
        }
        return [200, configuracionFalsa()];
      }
      return undefined;
    });
    const user = userEvent.setup();
    render(<VistaConfiguracion />);
    expect(await screen.findByRole('alert')).toHaveTextContent('CONFIG_ILEGIBLE');
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByLabelText('Tamaño máximo de archivo (MB)')).toHaveValue(50);
  });
});

describe('Configuración · presentación de patrones', () => {
  it('los cuatro títulos de sección usan la cabecera de alto contraste', async () => {
    montar();
    await screen.findAllByTestId('fila-patron');
    const titulos = [...document.querySelectorAll('legend')];
    expect(titulos.map((l) => l.textContent)).toEqual(['Límites del motor', 'Extensiones válidas', 'Patrones de error', 'Parámetros de solo lectura']);
    for (const l of titulos) expect(l).toHaveClass('panel__cabecera', 'panel__cabecera--seccion');
  });

  it('Ampliar → textarea con la misma etiqueta y valor; editar ahí cambia el PUT igual; Contraer devuelve el foco', async () => {
    const user = montar();
    const fila = (await screen.findAllByTestId('fila-patron'))[0];
    const boton = within(fila).getByRole('button', { name: 'Ampliar expresión regular de ERROR' });
    expect(boton).toHaveAttribute('aria-expanded', 'false');
    expect(within(fila).getByLabelText('Expresión regular').tagName).toBe('INPUT');

    await user.click(boton);
    const ampliado = within(fila).getByLabelText('Expresión regular');
    expect(ampliado.tagName).toBe('TEXTAREA');
    expect(ampliado).toHaveValue('\\bERROR\\b');
    expect(ampliado).toHaveFocus();
    const contraer = within(fila).getByRole('button', { name: 'Contraer expresión regular de ERROR' });
    expect(contraer).toHaveAttribute('aria-expanded', 'true');
    expect(contraer).toHaveAttribute('aria-controls', ampliado.id);

    await user.clear(ampliado);
    await user.type(ampliado, 'ERROR|ERR{Enter}');
    expect(ampliado).toHaveValue('ERROR|ERR');

    await user.click(contraer);
    expect(within(fila).getByLabelText('Expresión regular').tagName).toBe('INPUT');
    expect(within(fila).getByLabelText('Expresión regular')).toHaveValue('ERROR|ERR');
    expect(within(fila).getByRole('button', { name: 'Ampliar expresión regular de ERROR' })).toHaveFocus();

    await user.click(guardar());
    await screen.findByText(/Configuración guardada/);
    expect(puts()[0].cuerpo).toEqual({
      patrones: [
        { id: 'ERROR', regex: 'ERROR|ERR', flags: '', activo: true },
        { id: 'FATAL', regex: '\\bFATAL\\b', flags: '', activo: true },
      ],
    });
  });

  it('el textarea ampliado quita solo los saltos de línea y conserva los espacios', async () => {
    const user = montar();
    const fila = (await screen.findAllByTestId('fila-patron'))[0];
    await user.click(within(fila).getByRole('button', { name: /^Ampliar/ }));
    const ampliado = within(fila).getByLabelText('Expresión regular');
    fireEvent.change(ampliado, { target: { value: 'a \r\n b\n' } });
    expect(ampliado).toHaveValue('a  b');
    expect(sinSaltosDeLinea(' x\r\r\ny \t z\n\n')).toBe(' xy \t z');
  });

  it('el estado ampliado no queda huérfano: Descartar cambios y Eliminar fila contraen', async () => {
    const user = montar();
    let filas = await screen.findAllByTestId('fila-patron');
    await user.click(within(filas[0]).getByRole('button', { name: /^Ampliar/ }));
    await user.click(within(filas[1]).getByRole('button', { name: /^Ampliar/ }));
    await user.type(within(filas[0]).getByLabelText('Expresión regular'), 'x');
    expect(document.querySelectorAll('[aria-expanded="true"]')).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Descartar cambios' }));
    expect(document.querySelectorAll('[aria-expanded="true"]')).toHaveLength(0);
    expect(document.querySelectorAll('textarea')).toHaveLength(0);

    filas = screen.getAllByTestId('fila-patron');
    await user.click(within(filas[1]).getByRole('button', { name: /^Ampliar/ }));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await user.click(screen.getByRole('button', { name: 'Eliminar patrón FATAL' }));
    expect(screen.getAllByTestId('fila-patron')).toHaveLength(1);
    expect(document.querySelectorAll('[aria-expanded="true"]')).toHaveLength(0);
  });

  it('con la vista bloqueada el botón Ampliar queda deshabilitado', async () => {
    montar({ tareaActiva: tarea({ id: 'an-1', tipo: 'analisis' }) });
    await screen.findByTestId('aviso-bloqueo');
    for (const b of screen.getAllByRole('button', { name: /^Ampliar expresión regular/ })) expect(b).toBeDisabled();
  });
});
