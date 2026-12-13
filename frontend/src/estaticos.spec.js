// Comprobaciones estáticas del código fuente: aislamiento de Ejecución, colores centralizados,
// textos en español y ausencia de recursos externos.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ESTADOS_CARPETA } from './vistas/auditoria/estadosCarpeta.js';

const RAIZ = path.resolve(__dirname, '..');
const SRC = path.join(RAIZ, 'src');

function archivos(dir, filtro) {
  const salida = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) salida.push(...archivos(abs, filtro));
    else if (filtro(e.name)) salida.push(abs);
  }
  return salida;
}

const esCodigo = (n) => /\.(jsx?|css)$/.test(n) && !/\.spec\.jsx?$/.test(n);
const leer = (f) => fs.readFileSync(f, 'utf8');
const rel = (f) => path.relative(RAIZ, f).split(path.sep).join('/');

describe('aislamiento de Ejecución (nunca Claude ni Módulo 2)', () => {
  it('vistas/ejecucion no importa api/analisis ni menciona analisis/claude', () => {
    const ficheros = archivos(path.join(SRC, 'vistas', 'ejecucion'), esCodigo);
    expect(ficheros.length).toBeGreaterThan(3);
    for (const f of ficheros) {
      const t = leer(f);
      expect(t, rel(f)).not.toMatch(/api\/analisis/);
      expect(t, rel(f)).not.toMatch(/analisis|claude/i);
    }
  });

  it('el estado de Ejecución y api/ejecucion no llaman a /tareas/analisis ni /sistema/claude', () => {
    for (const f of [path.join(SRC, 'estado', 'ejecucionContexto.jsx'), path.join(SRC, 'api', 'ejecucion.js'), path.join(SRC, 'api', 'lectura.js')]) {
      const t = leer(f);
      expect(t, rel(f)).not.toMatch(/\/tareas\/analisis|\/sistema\/claude|api\/analisis/);
    }
  });
});

describe('colores de estado centralizados', () => {
  it('ningún .js/.jsx/.css fuera de tokens.css contiene colores hexadecimales', () => {
    for (const f of archivos(SRC, esCodigo)) {
      if (f.endsWith(`${path.sep}tokens.css`)) continue;
      expect(leer(f), rel(f)).not.toMatch(/#[0-9a-f]{3,8}\b(?![\w-])/i);
    }
  });

  it('cada estado del mapa compartido tiene su clase y su variable en tokens.css', () => {
    const tokens = leer(path.join(SRC, 'estilos', 'tokens.css'));
    for (const { clase } of Object.values(ESTADOS_CARPETA)) {
      expect(tokens).toMatch(new RegExp(`\\.${clase}\\s*\\{\\s*--color-estado:\\s*var\\(--estado-[a-z]+\\)`));
    }
    for (const v of ['--estado-pendiente', '--estado-proceso', '--estado-completado', '--estado-fallido']) {
      expect(tokens).toMatch(new RegExp(`${v}:`));
    }
  });
});

describe('textos en español', () => {
  it('index.html declara lang="es"', () => {
    expect(leer(path.join(RAIZ, 'index.html'))).toMatch(/<html lang="es">/);
  });

  it('sin palabras de interfaz en inglés en el texto JSX', () => {
    const prohibidas = /(>|["'`]\s*)(Loading|Submit|Cancel|Error:|Open|Process|Retry|Settings|Search|Browse|Success|Failed|Close|Refresh|No data)\b/;
    for (const f of archivos(SRC, (n) => n.endsWith('.jsx') && !n.endsWith('.spec.jsx'))) {
      expect(leer(f), rel(f)).not.toMatch(prohibidas);
    }
  });
});

describe('sin recursos externos', () => {
  it('ningún archivo de src ni index.html referencia hosts remotos o CDN', () => {
    const fuentes = [...archivos(SRC, (n) => /\.(jsx?|css|html)$/.test(n) && !/\.spec\.jsx?$/.test(n)), path.join(RAIZ, 'index.html')];
    for (const f of fuentes) {
      const t = leer(f).replace(/http:\/\/www\.w3\.org\/2000\/svg/g, '');
      const urls = t.match(/https?:\/\/[^\s'"`)]+/g) ?? [];
      for (const u of urls) expect(u, rel(f)).toMatch(/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?/);
      expect(t, rel(f)).not.toMatch(/fonts\.googleapis|fonts\.gstatic|cdn\.|unpkg|jsdelivr/i);
    }
  });
});

describe('Etapa B: Dashboard y Configuración', () => {
  it('vistas/dashboard y vistas/configuracion nunca lanzan análisis (no importan api/analisis ni llaman a /tareas/analisis)', () => {
    for (const dir of ['dashboard', 'configuracion']) {
      const ficheros = archivos(path.join(SRC, 'vistas', dir), esCodigo);
      expect(ficheros.length, dir).toBeGreaterThan(3);
      for (const f of ficheros) expect(leer(f), rel(f)).not.toMatch(/api\/analisis|\/tareas\/analisis|iniciarAnalisis/);
    }
  });

  it('Configuración no accede a la sección interna de Claude ni a la del servidor', () => {
    const ficheros = [...archivos(path.join(SRC, 'vistas', 'configuracion'), esCodigo), path.join(SRC, 'api', 'configuracion.js')];
    for (const f of ficheros) expect(leer(f), rel(f)).not.toMatch(/\.claude\b|\bcomando\b|timeoutSegundos|origenesPermitidos|\bpuerto\b/);
  });

  it('el PUT de configuración se construye solo con claves editables', () => {
    const t = leer(path.join(SRC, 'vistas', 'configuracion', 'VistaConfiguracion.jsx'));
    expect(t).toMatch(/actualizarConfig\(parcial\)/);
    expect(t).not.toMatch(/actualizarConfig\([^)]*soloLectura/);
  });
});

describe('pruebas sin omisiones', () => {
  it('ninguna prueba de src/ ni de e2e/ usa skip, only, todo ni fixme', () => {
    const specs = [...archivos(SRC, (n) => /\.spec\.jsx?$/.test(n)), ...archivos(path.join(RAIZ, 'e2e'), (n) => /\.spec\.js$/.test(n))];
    expect(specs.length).toBeGreaterThan(15);
    const prohibido = new RegExp(['\\.sk', 'ip\\(|\\.on', 'ly\\(|\\.to', 'do\\(|\\.fix', 'me\\(|\\bx', 'it\\(|\\bx', 'describe\\('].join(''));
    for (const f of specs) expect(leer(f), rel(f)).not.toMatch(prohibido);
  });
});
