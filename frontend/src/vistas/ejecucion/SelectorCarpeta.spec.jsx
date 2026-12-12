import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SelectorCarpeta } from './SelectorCarpeta.jsx';

function montar({ nombre, rutaActual = '' }) {
  window.showDirectoryPicker = vi.fn(async () => ({ name: nombre }));
  const alElegirRuta = vi.fn();
  const alAviso = vi.fn();
  const alCerrar = vi.fn();
  render(
    <SelectorCarpeta
      rutasConocidas={['D:\\apps\\demo', 'E:\\copia\\demo', 'D:\\apps\\sistemaLeyProteccion-TEST']}
      cargando={false}
      rutaActual={rutaActual}
      alElegirRuta={alElegirRuta}
      alAviso={alAviso}
      alCerrar={alCerrar}
    />,
  );
  return { alElegirRuta, alAviso, alCerrar, user: userEvent.setup() };
}

const elegirEnEquipo = () => screen.getByRole('button', { name: 'Elegir carpeta en el equipo…' });

describe('SelectorCarpeta', () => {
  it('nombre con una coincidencia → aplica la ruta completa directamente (sin diálogo propio) y cierra el panel', async () => {
    const { alElegirRuta, alAviso, alCerrar, user } = montar({ nombre: 'sistemaLeyProteccion-TEST' });
    await user.click(elegirEnEquipo());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(alElegirRuta).toHaveBeenCalledWith('D:\\apps\\sistemaLeyProteccion-TEST');
    expect(alAviso).toHaveBeenCalledWith(null);
    expect(alCerrar).toHaveBeenCalledTimes(1);
  });

  it('varias coincidencias → el panel sigue abierto con la lista; al elegir una se cierra', async () => {
    const { alElegirRuta, alCerrar, user } = montar({ nombre: 'demo' });
    await user.click(elegirEnEquipo());
    const lista = await screen.findByRole('list', { name: 'Coincidencias con la carpeta elegida' });
    expect(lista.querySelectorAll('button')).toHaveLength(2);
    expect(alElegirRuta).not.toHaveBeenCalled();
    expect(alCerrar).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'E:\\copia\\demo' }));
    expect(alElegirRuta).toHaveBeenCalledWith('E:\\copia\\demo');
    expect(alCerrar).toHaveBeenCalledTimes(1);
  });

  it('sin coincidencia → conserva el valor previo, emite aviso en español y cierra el panel', async () => {
    const { alElegirRuta, alAviso, alCerrar, user } = montar({ nombre: 'nueva', rutaActual: 'F:\\previo' });
    await user.click(elegirEnEquipo());
    expect(alElegirRuta).toHaveBeenCalledWith('F:\\previo');
    expect(alAviso.mock.calls.at(-1)[0]).toEqual({ texto: expect.stringMatching(/^El navegador solo entregó el nombre/), sugerencia: 'nueva' });
    expect(alCerrar).toHaveBeenCalledTimes(1);
  });

  it('elegir una ruta conocida cierra el panel', async () => {
    const { alElegirRuta, alCerrar, user } = montar({ nombre: 'x' });
    await user.click(screen.getByRole('button', { name: 'D:\\apps\\demo' }));
    expect(alElegirRuta).toHaveBeenCalledWith('D:\\apps\\demo');
    expect(alCerrar).toHaveBeenCalledTimes(1);
  });

  it('diálogo nativo cancelado → no toca nada', async () => {
    window.showDirectoryPicker = vi.fn(async () => {
      throw new DOMException('cancelado', 'AbortError');
    });
    const alElegirRuta = vi.fn();
    const alCerrar = vi.fn();
    render(<SelectorCarpeta rutasConocidas={[]} cargando={false} rutaActual="x" alElegirRuta={alElegirRuta} alAviso={vi.fn()} alCerrar={alCerrar} />);
    await userEvent.setup().click(elegirEnEquipo());
    expect(alElegirRuta).not.toHaveBeenCalled();
    expect(alCerrar).not.toHaveBeenCalled();
  });
});
