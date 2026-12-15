// Utilidades compartidas por las pruebas E2E (no contiene pruebas).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
export const RAIZ_REPO = path.resolve(AQUI, '..', '..');
export const ARCHIVO_ESTADO = path.join(AQUI, '.tmp-estado.json');
/** 4791 con Vite; playwright.unificado.config.js usa 4792. */
export const PUERTO_API = Number(process.env.DEEP_FINDER_E2E_PUERTO ?? 4791);
export const API = `http://127.0.0.1:${PUERTO_API}`;
export const FAKE_CLAUDE = path.join(RAIZ_REPO, 'engine', 'test', 'fixtures', 'fake-claude.mjs');

/** { tmp, salida, config, app, pid } escrito por global-setup. */
export const estadoE2E = () => JSON.parse(fs.readFileSync(ARCHIVO_ESTADO, 'utf8'));

/** Configuración temporal: solo la sección claude apunta al Claude falso (el resto, valores por defecto). */
export function contenidoConfig(modo = 'ok', timeoutSegundos = 30) {
  return {
    claude: { comando: process.execPath, argumentosPrevios: [FAKE_CLAUDE, '--modo', modo], timeoutSegundos },
  };
}

/** Cambia el modo del Claude falso reescribiendo la configuración TEMPORAL (se relee al iniciar cada tarea). */
export async function modoClaude(modo, timeoutSegundos = 30) {
  await fsp.writeFile(estadoE2E().config, JSON.stringify(contenidoConfig(modo, timeoutSegundos), null, 2));
}

/** Crea un árbol de archivos { 'ruta/rel': 'contenido' } bajo base. */
export async function crearArbol(base, archivos) {
  for (const [rel, contenido] of Object.entries(archivos)) {
    const abs = path.join(base, ...rel.split('/'));
    await fsp.mkdir(path.dirname(abs), { recursive: true });
    await fsp.writeFile(abs, contenido);
  }
}

/** Petición JSON directa a la API E2E. */
export async function api(ruta, { method = 'GET', body } = {}) {
  const init = { method, headers: {} };
  if (body !== undefined) {
    init.headers['content-type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const res = await fetch(API + ruta, init);
  const texto = await res.text();
  let json = null;
  try {
    json = texto ? JSON.parse(texto) : null;
  } catch {
    json = null;
  }
  return { status: res.status, json, texto, headers: res.headers };
}

/** Espera a que una tarea termine (sondeo de la API; sin límite propio salvo `maxMs`). */
export async function esperarTarea(id, maxMs = 180_000) {
  const fin = Date.now() + maxMs;
  for (;;) {
    const { json } = await api(`/api/tareas/${id}`);
    if (json?.tarea && json.tarea.estado !== 'ejecutando') return json.tarea;
    if (Date.now() > fin) throw new Error(`La tarea ${id} no terminó en ${maxMs} ms`);
    await new Promise((r) => setTimeout(r, 250));
  }
}

/** Espera a que no haya tarea activa (para aislar pruebas). */
export async function esperarSinTarea(maxMs = 180_000) {
  const fin = Date.now() + maxMs;
  for (;;) {
    const { json } = await api('/api/tareas/actual');
    if (!json?.tarea) return;
    if (Date.now() > fin) throw new Error('Sigue habiendo una tarea activa');
    await new Promise((r) => setTimeout(r, 250));
  }
}

/** Audita por API y devuelve el resultado de la tarea (asegura 1 s de separación entre auditorías). */
export async function auditarPorApi(rutaAplicativo) {
  await esperarSinTarea();
  await new Promise((r) => setTimeout(r, 1100));
  const { status, json } = await api('/api/tareas/auditoria', { method: 'POST', body: { rutaAplicativo } });
  if (status !== 202) throw new Error(`POST auditoría → ${status}: ${JSON.stringify(json)}`);
  return esperarTarea(json.tarea.id);
}

/** Registra todas las peticiones de una página. */
export function registrarPeticiones(page) {
  const urls = [];
  page.on('request', (r) => urls.push(r.url()));
  return urls;
}

/** Busca recursivamente archivos cuyo nombre cumpla `regex`. */
export function buscarArchivos(dir, regex) {
  const salida = [];
  if (!fs.existsSync(dir)) return salida;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) salida.push(...buscarArchivos(abs, regex));
    else if (regex.test(e.name)) salida.push(abs);
  }
  return salida;
}
