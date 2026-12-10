// Utilidades de las pruebas del Módulo 3 (no contiene pruebas).
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { crearServidor } from '../../src/api/servidor.js';

/** Config mínima en `tmp` (con `claude` y `servidor` que deben conservarse intactos). */
export async function crearConfig(tmp, extra = {}) {
  const ruta = path.join(tmp, 'deep-finder.config.json');
  const crudo = {
    motor: { tamanoMaximoArchivoMB: 50, lineasContextoPrevio: 5, maxLineasBloque: 50 },
    extensionesValidas: ['.log', '.txt'],
    claude: { comando: 'C:\\ruta\\interna\\claude-wsl.cmd', argumentos: ['-p'], timeoutSegundos: 300 },
    servidor: { puerto: 4790, origenesPermitidos: ['http://localhost:5173'] },
    ...extra,
  };
  await fs.writeFile(ruta, `${JSON.stringify(crudo, null, 4)}\n`);
  return ruta;
}

/** Levanta el servidor en un puerto libre de 127.0.0.1 y lo cierra al terminar la prueba. */
export async function levantar(t, deps) {
  const servidor = crearServidor(deps);
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  const puerto = servidor.address().port;
  const base = `http://127.0.0.1:${puerto}`;
  t.after(async () => {
    await servidor.deepFinder.gestor.esperarActiva();
    servidor.closeAllConnections?.();
    await new Promise((r) => servidor.close(r));
  });

  /** fetch + JSON. */
  const api = async (ruta, { method = 'GET', body, headers = {} } = {}) => {
    const init = { method, headers: { ...headers } };
    if (body !== undefined) {
      init.body = typeof body === 'string' ? body : JSON.stringify(body);
      init.headers['content-type'] ??= 'application/json';
    }
    const res = await fetch(base + ruta, init);
    const texto = await res.text();
    let json = null;
    try {
      json = texto ? JSON.parse(texto) : null;
    } catch {
      json = null;
    }
    return { status: res.status, headers: res.headers, json, texto };
  };

  /** Espera a que la tarea activa termine y devuelve la tarea finalizada. */
  const esperarTarea = async (id) => {
    await servidor.deepFinder.gestor.esperarActiva();
    return (await api(`/api/tareas/${id}`)).json.tarea;
  };

  return { servidor, puerto, base, api, esperarTarea };
}

/** Petición con la ruta tal cual (sin la normalización de `..` que hace fetch/URL). */
export function cruda(puerto, rutaCruda, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port: puerto, method, path: rutaCruda, headers: { host: `127.0.0.1:${puerto}`, ...headers } },
      (res) => {
        const partes = [];
        res.on('data', (c) => partes.push(c));
        res.on('end', () => {
          const texto = Buffer.concat(partes).toString('utf8');
          let json = null;
          try {
            json = JSON.parse(texto);
          } catch {
            json = null;
          }
          resolve({ status: res.statusCode, headers: res.headers, texto, json });
        });
      },
    );
    req.on('error', reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

/** Promesa controlable desde fuera (para tareas "lentas" inyectadas). */
export function diferida() {
  let resolver;
  let rechazar;
  const promesa = new Promise((res, rej) => {
    resolver = res;
    rechazar = rej;
  });
  return { promesa, resolver, rechazar };
}

/** Crea a mano una auditoría con su resumen (para histórico y reportes sin ejecutar el Módulo 1). */
export async function crearAuditoriaFicticia(outputBase, proyecto, nombre, { resumen, archivos = {} } = {}) {
  const dir = path.join(outputBase, proyecto, nombre);
  await fs.mkdir(dir, { recursive: true });
  if (resumen !== undefined) {
    await fs.writeFile(path.join(dir, 'resumen_auditoria.json'), typeof resumen === 'string' ? resumen : JSON.stringify(resumen));
  }
  for (const [rel, contenido] of Object.entries(archivos)) {
    const abs = path.join(dir, ...rel.split('/'));
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, contenido);
  }
  return dir;
}

/** Resumen mínimo con la forma del Módulo 1. */
export function resumenFicticio({ hora, fecha, estado = 'EXITOSA', archivos = [], fechaHora }) {
  const carpetas = new Map();
  for (const a of archivos) {
    const carpeta = a.origen.includes('\\') ? a.origen.slice(0, a.origen.lastIndexOf('\\')) : '';
    if (!carpetas.has(carpeta)) carpetas.set(carpeta, []);
    carpetas.get(carpeta).push({
      origen: a.origen,
      log: a.log ?? `${carpeta ? `${carpeta}\\` : ''}x_${hora}_${fecha}_revision_exitosa.log`,
      estadoRevision: a.estadoRevision ?? 'exitosa',
      motivoIncompleta: null,
      erroresUnicos: a.errores.length,
      ocurrencias: a.errores.reduce((t, e) => t + e.count, 0),
      errores: a.errores.map((e) => ({ patronId: e.patronId, count: e.count, lineasOcurrencia: [1] })),
    });
  }
  const todos = [...carpetas.values()].flat();
  return {
    programa: 'app',
    rutaAplicativo: 'C:\\app',
    ...(fechaHora ? { fechaHora } : {}),
    hora,
    fecha,
    estado,
    error: null,
    totales: {
      archivosConErrores: todos.length,
      erroresUnicos: todos.reduce((t, a) => t + a.erroresUnicos, 0),
      ocurrencias: todos.reduce((t, a) => t + a.ocurrencias, 0),
    },
    carpetasConErrores: [...carpetas].map(([rutaRelativa, archivos]) => ({ rutaRelativa, archivos })),
    revisionesIncompletasSinErrores: [],
    advertencias: [],
  };
}
