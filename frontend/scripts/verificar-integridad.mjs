#!/usr/bin/env node
// Comprueba que los Módulos 1, 2 y 3 siguen intactos: ningún cambio (ni archivo nuevo) en engine/, config/,
// docs/ (salvo los nuevos docs/plan-modulo-4.md y docs/plan-modulo-4b.md), package.json raíz ni MEJORA_*.html del repositorio.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ_REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const git = (...args) => execFileSync('git', args, { cwd: RAIZ_REPO, encoding: 'utf8' });

const PERMITIDOS = new Set([
  '?? docs/plan-modulo-4.md',
  'A  docs/plan-modulo-4.md',
  'AM docs/plan-modulo-4.md',
  '?? docs/plan-modulo-4b.md',
  'A  docs/plan-modulo-4b.md',
  'AM docs/plan-modulo-4b.md',
]);
const estado = git('status', '--porcelain', '--untracked-files=all', '--', 'engine', 'config', 'docs', 'package.json', 'package-lock.json')
  .split('\n')
  .map((l) => l.trimEnd())
  .filter(Boolean);
const prohibidos = estado.filter((l) => !PERMITIDOS.has(l));

const mejora = git('status', '--porcelain', '--untracked-files=all')
  .split('\n')
  .filter((l) => /MEJORA_[^/]*\.html$/.test(l) && !l.startsWith('??'));

const problemas = [...prohibidos.map((l) => `cambio no permitido: ${l}`), ...mejora.map((l) => `MEJORA_*.html modificado: ${l}`)];
if (problemas.length) {
  console.error(`✗ Integridad de los Módulos 1–3 comprometida:\n  ${problemas.join('\n  ')}`);
  process.exit(1);
}
console.log('✓ Módulos 1, 2 y 3 intactos (engine/, config/, docs/ existentes, package.json raíz).');
