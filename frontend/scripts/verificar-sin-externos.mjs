#!/usr/bin/env node
// Falla si el código fuente o el build referencian hosts remotos/CDN, o si hay colores hexadecimales
// fuera de src/estilos/tokens.css. Uso: npm run verificar:externos (tras npm run build).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// URIs de espacios de nombres XML (SVG, XHTML, MathML, XLink…): identificadores, nunca se solicitan.
const EXCEPCIONES_URL = [/^http:\/\/www\.w3\.org\/(XML\/)?(1998|1999|2000)\/[\w/]+$/, /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/];
const PROHIBIDO = /fonts\.googleapis|fonts\.gstatic|cdnjs|unpkg\.com|jsdelivr|@import\s+url\(\s*['"]?https?:/i;

function recorrer(dir, filtro) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) return recorrer(abs, filtro);
    return filtro(e.name) ? [abs] : [];
  });
}

const problemas = [];
const rel = (f) => path.relative(RAIZ, f);

const fuentes = [...recorrer(path.join(RAIZ, 'src'), (n) => /\.(jsx?|css)$/.test(n) && !/\.spec\.jsx?$/.test(n)), path.join(RAIZ, 'index.html')];
const dist = path.join(RAIZ, 'dist');
if (!fs.existsSync(dist)) problemas.push('No existe dist/: ejecuta "npm run build" antes.');
const build = recorrer(dist, (n) => /\.(html|js|css)$/.test(n));

for (const f of [...fuentes, ...build]) {
  const texto = fs.readFileSync(f, 'utf8');
  for (const url of texto.match(/https?:\/\/[^\s'"`)<>\\]+/g) ?? []) {
    if (!EXCEPCIONES_URL.some((r) => r.test(url))) {
      // En el bundle de React aparecen URLs de documentación dentro de mensajes de error: no se solicitan nunca.
      if (build.includes(f) && /^https:\/\/(react\.dev|reactjs\.org)\//.test(url)) continue;
      problemas.push(`${rel(f)}: URL externa ${url}`);
    }
  }
  if (PROHIBIDO.test(texto)) problemas.push(`${rel(f)}: referencia a CDN o fuente remota`);
}

for (const f of fuentes) {
  if (f.endsWith(`${path.sep}tokens.css`) || f.endsWith('index.html')) continue;
  const m = fs.readFileSync(f, 'utf8').match(/#[0-9a-f]{3,8}\b(?![\w-])/gi);
  if (m) problemas.push(`${rel(f)}: colores hexadecimales fuera de tokens.css (${m.join(', ')})`);
}

const fuentesLocales = recorrer(path.join(dist, 'assets'), (n) => /space-mono.*\.woff2?$/i.test(n));
if (fs.existsSync(dist) && fuentesLocales.length === 0) problemas.push('dist/assets no contiene los archivos de Space Mono');

if (problemas.length) {
  console.error(`✗ Verificación sin externos: ${problemas.length} problema(s)\n  ${problemas.join('\n  ')}`);
  process.exit(1);
}
console.log(`✓ Sin recursos externos (${fuentes.length} fuentes, ${build.length} archivos de build, ${fuentesLocales.length} fuentes locales)`);
