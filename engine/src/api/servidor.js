// Servidor HTTP local del Módulo 3 (node:http, sin dependencias). Ver docs/plan-modulo-3.md.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { runAnalisis } from '../analysis/runAnalisis.js';
import { outputBasePorDefecto, runAudit } from '../audit/runAudit.js';
import { resolverComando } from '../claude/resolverComando.js';
import { RUTA_CONFIG_POR_DEFECTO, loadConfig } from '../config/loadConfig.js';
import { ApiError } from './errores.js';
import { RUTA_FRONTEND_POR_DEFECTO, servirEstatico } from './http/estaticos.js';
import { enviarError, enviarJson } from './http/respuestas.js';
import { Router, segmentosDeRuta } from './http/router.js';
import { cabecerasCors, comprobarHost, leerCuerpoJson } from './http/seguridad.js';
import { CacheResumenes, listarAuditorias, listarProyectos } from './servicios/catalogo.js';
import { ServicioConfig, SERVIDOR_POR_DEFECTO } from './servicios/configServicio.js';
import { obtenerBloques, obtenerDetalle } from './servicios/detalleAuditoria.js';
import { GestorTareas } from './servicios/gestorTareas.js';
import { cargarHistorico, construirCatalogo, consultarDashboard } from './servicios/historico.js';
import { resolverAuditoria, resolverHtmlReporte } from './servicios/rutasSeguras.js';
import { iniciarAnalisis, iniciarAuditoria } from './servicios/tareas.js';

export const VERSION_API = '1.0.0';

const CSP_REPORTE = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";

/**
 * Crea el servidor (sin `listen`). Todas las dependencias son inyectables para las pruebas.
 * @param {object} [d]
 * @param {string} [d.outputBase] base de salida (por defecto `<SystemDrive>\Deep Finder`)
 * @param {string} [d.rutaConfig] JSON de configuración
 * @param {object} [d.servidor] sección `servidor` ya validada (puerto no se usa aquí)
 * @param {Function} [d.runAuditFn] sustituto de runAudit
 * @param {Function} [d.runAnalisisFn] sustituto de runAnalisis
 * @param {Function} [d.ejecutorClaude] sustituto de ejecutarClaude (pasa a runAnalisis)
 * @param {string} [d.rutaFrontend] build del frontend servido fuera de /api (por defecto `frontend/dist`)
 * @param {Date|() => Date} [d.now] reloj para los Módulos 1/2
 */
export function crearServidor(d = {}) {
  const outputBase = path.resolve(d.outputBase ?? outputBasePorDefecto());
  const rutaConfig = d.rutaConfig ?? RUTA_CONFIG_POR_DEFECTO;
  const rutaFrontend = d.rutaFrontend ?? RUTA_FRONTEND_POR_DEFECTO;
  const opciones = { ...SERVIDOR_POR_DEFECTO, ...(d.servidor ?? {}) };
  const runAuditFn = d.runAuditFn ?? runAudit;
  const runAnalisisFn = d.runAnalisisFn ?? runAnalisis;

  const gestor = new GestorTareas({ maxHistorial: opciones.maxTareasHistorial });
  const cache = new CacheResumenes();
  const config = new ServicioConfig({ rutaConfig, tareaActiva: () => gestor.activa });
  const ctx = { outputBase, rutaConfig, gestor, cache, config, opciones };

  const r = new Router();
  const cuerpo = (req) => leerCuerpoJson(req, opciones.maxBytesCuerpo);

  // Sistema
  r.agregar('GET', '/api/salud', () => [200, { ok: true, version: VERSION_API, outputBase, ahora: new Date().toISOString() }]);
  r.agregar('GET', '/api/sistema/claude', async () => {
    const cfg = await loadConfig(rutaConfig);
    const resuelto = resolverComando(cfg.claude.comando);
    return [200, { disponible: Boolean(resuelto), comando: cfg.claude.comando, rutaResuelta: resuelto?.ruta ?? null }];
  });

  // A. Configuración
  r.agregar('GET', '/api/config', async () => [200, await config.obtener()]);
  r.agregar('PUT', '/api/config', async (req) => [200, await config.actualizar(await cuerpo(req))]);
  r.agregar('POST', '/api/config/extensiones', async (req) => {
    const b = await cuerpo(req);
    const v = await config.agregarExtension(b?.extension);
    return [201, { extensionesValidas: v.editable.extensionesValidas }];
  });
  r.agregar('DELETE', '/api/config/extensiones/:ext', async (_req, p) => {
    const v = await config.eliminarExtension(p.ext);
    return [200, { extensionesValidas: v.editable.extensionesValidas }];
  });

  // B. Tareas
  r.agregar('POST', '/api/tareas/auditoria', async (req) => [
    202,
    { tarea: await iniciarAuditoria({ cuerpo: await cuerpo(req), gestor, outputBase, rutaConfig, runAuditFn, now: d.now }) },
  ]);
  r.agregar('POST', '/api/tareas/analisis', async (req) => [
    202,
    {
      tarea: await iniciarAnalisis({
        cuerpo: await cuerpo(req),
        gestor,
        outputBase,
        rutaConfig,
        runAnalisisFn,
        ejecutorClaude: d.ejecutorClaude,
        now: d.now,
      }),
    },
  ]);
  r.agregar('GET', '/api/tareas', () => [200, { tareas: gestor.listar() }]);
  r.agregar('GET', '/api/tareas/actual', () => [200, { tarea: gestor.activa }]);
  r.agregar('GET', '/api/tareas/:id', (_req, p) => {
    const t = gestor.obtener(p.id);
    if (!t) throw new ApiError(404, 'TAREA_NO_EXISTE', `No existe la tarea ${p.id}`);
    return [200, { tarea: t }];
  });

  // C. Auditorías y reportes
  r.agregar('GET', '/api/proyectos', async () => [200, await listarProyectos({ outputBase, cache, tareaActiva: gestor.activa })]);
  r.agregar('GET', '/api/proyectos/:proyecto/auditorias', async (_req, p) => [
    200,
    await listarAuditorias({ outputBase, proyecto: p.proyecto, cache, tareaActiva: gestor.activa }),
  ]);
  r.agregar('GET', '/api/proyectos/:proyecto/auditorias/:auditoria', async (_req, p) => [
    200,
    await obtenerDetalle({
      outputBase,
      proyecto: p.proyecto,
      auditoria: p.auditoria,
      tareaActiva: gestor.activa,
      maxProfundidad: opciones.maxProfundidadClaudeResponse,
    }),
  ]);
  r.agregar('GET', '/api/proyectos/:proyecto/auditorias/:auditoria/bloques', async (_req, p, q) => [
    200,
    await obtenerBloques({ outputBase, proyecto: p.proyecto, auditoria: p.auditoria, log: q.get('log') }),
  ]);
  r.agregar('GET', '/api/reportes/:proyecto/:auditoria/*id', async (_req, p, _q, res, cabeceras) => {
    const rutaAuditoria = await resolverAuditoria(outputBase, p.proyecto, p.auditoria);
    const archivo = await resolverHtmlReporte(rutaAuditoria, p.id);
    await enviarHtml(res, archivo, cabeceras);
    return null;
  });

  // D. Dashboard
  r.agregar('GET', '/api/proyectos/:proyecto/dashboard/catalogo', async (_req, p) => [
    200,
    construirCatalogo(await cargarHistorico({ outputBase, proyecto: p.proyecto, cache })),
  ]);
  r.agregar('GET', '/api/proyectos/:proyecto/dashboard', async (_req, p, q) => {
    const historico = await cargarHistorico({ outputBase, proyecto: p.proyecto, cache });
    return [200, consultarDashboard(historico, { log: q.get('log') ?? undefined, periodo: q.get('periodo') ?? undefined })];
  });

  const servidor = http.createServer(async (req, res) => {
    let cabeceras = {};
    try {
      const puerto = servidor.address()?.port;
      comprobarHost(req, puerto);
      cabeceras = cabecerasCors(req, opciones.origenesPermitidos, puerto);

      const url = String(req.url ?? '/');
      const corte = url.indexOf('?');
      const rutaCruda = corte < 0 ? url : url.slice(0, corte);
      const query = new URLSearchParams(corte < 0 ? '' : url.slice(corte + 1));

      if (req.method === 'OPTIONS') {
        enviarJson(res, 204, undefined, cabeceras);
        return;
      }
      const segmentos = segmentosDeRuta(rutaCruda);
      // Todo lo que no es /api es la interfaz web; /api nunca pasa por aquí y responde siempre como en el Módulo 3.
      if (segmentos[0] !== 'api' && (await servirEstatico({ req, res, segmentos, base: rutaFrontend, cabeceras }))) return;
      const destino = r.resolver(req.method, segmentos);
      if (!destino) throw new ApiError(404, 'RUTA_NO_EXISTE', `No existe ${req.method} ${rutaCruda}`);
      if (destino.permitidos) {
        const allow = [...destino.permitidos, 'OPTIONS'].join(', ');
        cabeceras = { ...cabeceras, Allow: allow };
        throw new ApiError(405, 'METODO_NO_PERMITIDO', `Método ${req.method} no permitido (usa ${allow})`);
      }
      const respuesta = await destino.manejador(req, destino.params, query, res, cabeceras);
      if (respuesta) enviarJson(res, respuesta[0], respuesta[1], cabeceras);
    } catch (e) {
      enviarError(res, e, cabeceras);
    }
  });
  servidor.deepFinder = ctx;
  return servidor;
}

function enviarHtml(res, archivo, cabeceras) {
  return new Promise((resolve, reject) => {
    const stream = fs.createReadStream(archivo);
    stream.once('open', () => {
      res.writeHead(200, {
        ...cabeceras,
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': CSP_REPORTE,
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Cache-Control': 'no-store',
      });
      stream.pipe(res);
    });
    stream.once('error', (e) => (res.headersSent ? res.destroy(e) : reject(e)));
    res.once('finish', resolve);
    res.once('close', resolve);
  });
}
