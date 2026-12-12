import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import App from './App.jsx';
import { instalarApiFalsa } from './pruebas/apiFalsa.js';

describe('App: navegación lateral', () => {
  it('4 pestañas, Ejecución activa por defecto y vistas provisionales sin llamadas a la API', async () => {
    const api = instalarApiFalsa((p) => {
      if (p.pathname === '/api/tareas/actual') return [200, { tarea: null }];
      if (p.pathname === '/api/proyectos') return [200, { proyectos: [] }];
      return undefined;
    });
    const user = userEvent.setup();
    render(<App />);
    const nav = screen.getByRole('navigation', { name: 'Secciones de Deep Finder' });
    const pestanas = ['Ejecución', 'Auditoría', 'Dashboard', 'Configuración'];
    expect([...nav.querySelectorAll('button')].map((b) => b.textContent)).toEqual(pestanas);
    expect(screen.getByRole('button', { name: 'Ejecución' })).toHaveAttribute('aria-current', 'page');

    const antes = api.llamadas.length;
    for (const nombre of ['Dashboard', 'Configuración']) {
      await user.click(screen.getByRole('button', { name: nombre }));
      expect(screen.getByRole('heading', { name: nombre })).toBeInTheDocument();
      expect(screen.getByText('Disponible en la Etapa B')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: nombre })).toHaveAttribute('aria-current', 'page');
    }
    expect(api.llamadas.length).toBe(antes);
  });
});
