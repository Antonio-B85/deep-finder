#!/usr/bin/env node
// Comprueba que los Módulos 1 a 4 siguen intactos. Compara engine/, docs/ y package.json con el commit BASE
// (último del Módulo 4B), con o sin commit posterior: solo se admiten los archivos del Módulo 5 listados aquí.
// config/ (editable desde la interfaz) y los MEJORA_*.html se comparan con el último commit.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ_REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const BASE = 'b280adf';
const PROTEGIDO = ['engine', 'docs', 'package.json', 'package-lock.json'];

/** Archivos que el Módulo 5 crea o modifica (docs/plan-modulo-5.md §5). */
const MODULO_5 = new Set([
  'docs/plan-modulo-5.md',
  'package.json',
  'engine/src/api/arranque.js',
  'engine/src/api/http/estaticos.js',
  'engine/src/api/iniciar.js',
  'engine/src/api/procesosClaude.js',
  'engine/src/api/servidor.js',
  'engine/src/operacion/abrirNavegador.js',
  'engine/src/operacion/compilarFrontend.js',
  'engine/src/operacion/diagnosticar.js',
  'engine/src/operacion/diagnostico.js',
  'engine/src/operacion/lanzador.js',
  'engine/src/operacion/lanzar.js',
  'engine/test/api/arranque.test.js',
  'engine/test/api/estaticos.test.js',
  'engine/test/api/procesosClaude.test.js',
  'engine/test/operacion/compilarFrontend.test.js',
  'engine/test/operacion/diagnostico.test.js',
  'engine/test/operacion/lanzador.test.js',
]);

/** Rutas que devuelve un comando git con salida `-z`. */
const git = (...args) =>
  execFileSync('git', args, { cwd: RAIZ_REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\0').filter(Boolean);

function hayBase() {
  try {
    git('cat-file', '-e', `${BASE}^{commit}`);
    return true;
  } catch {
    return false;
  }
}

const referencia = hayBase() ? BASE : 'HEAD';
if (referencia === 'HEAD') console.warn(`! El commit base ${BASE} no está en esta copia: se compara solo con el último commit.`);

const cambiados = [
  ...git('diff', '--name-only', '--no-renames', '-z', referencia, '--', ...PROTEGIDO),
  ...git('ls-files', '--others', '--exclude-standard', '-z', '--', ...PROTEGIDO),
].filter((f) => !MODULO_5.has(f));
const config = [
  ...git('diff', '--name-only', '--no-renames', '-z', 'HEAD', '--', 'config'),
  ...git('ls-files', '--others', '--exclude-standard', '-z', '--', 'config'),
];
const mejora = git('diff', '--name-only', '--no-renames', '-z', 'HEAD').filter((f) => /(^|\/)MEJORA_[^/]*\.html$/.test(f));

const problemas = [...new Set([...cambiados, ...config])].map((f) => `cambio no permitido: ${f}`);
problemas.push(...mejora.map((f) => `MEJORA_*.html modificado: ${f}`));
if (problemas.length) {
  console.error(`✗ Integridad de los Módulos 1–4 comprometida:\n  ${problemas.join('\n  ')}`);
  process.exit(1);
}
console.log(`✓ Módulos 1 a 4 intactos respecto a ${referencia} (engine/, docs/, package.json) y config/ sin cambios.`);
