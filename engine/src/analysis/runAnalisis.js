// Orquestador del Módulo 2: auditoría → prompt por carpeta → Claude CLI → MEJORA_...html.
import fs from 'node:fs/promises';
import path from 'node:path';
import { ejecutarClaude } from '../claude/ejecutorClaude.js';
import { loadConfig, normalizarConfig } from '../config/loadConfig.js';
import { formatFecha, formatHora, nombreReporteMejora, rutaRelativaSegura, segmentosRuta } from '../naming/naming.js';
import { crearArchivoExclusivo } from '../output/archivoExclusivo.js';
import { construirPrompt } from '../prompt/construirPrompt.js';
import { generarReporteHtml } from '../report/reporteHtml.js';
import { leerAuditoria } from './leerAuditoria.js';
import { parseLogRevision } from './parseLogRevision.js';

export const CARPETA_RESPUESTAS = 'claude_response';

const dos = (n) => String(n).padStart(2, '0');
const fechaLegible = (d) =>
  `${dos(d.getDate())}/${dos(d.getMonth() + 1)}/${d.getFullYear()} ${dos(d.getHours())}:${dos(d.getMinutes())}:${dos(d.getSeconds())}`;

/** Compara rutas relativas sin importar separador ni mayúsculas. */
const mismaRuta = (a, b) =>
  segmentosRuta(a).join('/').toLowerCase() === segmentosRuta(b).join('/').toLowerCase();

/** Ejecuta `tareas` (funciones async) con como máximo `limite` en paralelo, conservando el orden. */
async function enPool(tareas, limite) {
  const resultados = new Array(tareas.length);
  let siguiente = 0;
  const trabajador = async () => {
    while (siguiente < tareas.length) {
      const i = siguiente++;
      resultados[i] = await tareas[i]();
    }
  };
  await Promise.all(Array.from({ length: Math.min(limite, tareas.length) }, trabajador));
  return resultados;
}

/**
 * @param {object} o
 * @param {string} o.rutaAuditoria carpeta `Auditoria_<HORA>_<FECHA>_<ESTADO>`
 * @param {string} [o.carpeta] solo esta carpeta relativa (`''` = raíz)
 * @param {string} [o.log] solo este archivo origen (ruta relativa a la carpeta auditada)
 * @param {number} [o.bloque] con `log`: solo el error `#n` de ese archivo
 * @param {object} [o.config] configuración (parcial); si falta se lee `rutaConfig`
 * @param {Date|() => Date} [o.now] reloj inyectable (se lee una sola vez)
 * @param {Function} [o.ejecutor] sustituto de `ejecutarClaude` (pruebas)
 */
export async function runAnalisis({ rutaAuditoria, carpeta, log, bloque, config, rutaConfig, now, ejecutor = ejecutarClaude } = {}) {
  const instante = typeof now === 'function' ? now() : now instanceof Date ? now : new Date();
  const hora = formatHora(instante);
  const fecha = formatFecha(instante);

  const cfg = config ? normalizarConfig(config) : await loadConfig(rutaConfig);
  const auditoria = await leerAuditoria(rutaAuditoria);
  const { resumen } = auditoria;

  let carpetas = resumen.carpetasConErrores;
  if (log !== undefined && log !== null) {
    carpetas = carpetas
      .map((c) => ({ ...c, archivos: c.archivos.filter((a) => mismaRuta(a.origen, log)) }))
      .filter((c) => c.archivos.length);
    if (!carpetas.length) throw Object.assign(new Error(`El log "${log}" no tiene errores en esta auditoría`), { code: 'LOG_NO_ENCONTRADO' });
  } else if (carpeta !== undefined && carpeta !== null) {
    carpetas = carpetas.filter((c) => mismaRuta(c.rutaRelativa, carpeta));
    if (!carpetas.length) throw Object.assign(new Error(`La carpeta "${carpeta}" no tiene errores en esta auditoría`), { code: 'CARPETA_NO_ENCONTRADA' });
  }

  const fechaAuditoria = resumen.fechaHora ? fechaLegible(new Date(resumen.fechaHora)) : `${resumen.hora ?? ''} ${resumen.fecha ?? ''}`.trim();
  const tareas = carpetas.map((c) => () =>
    analizarCarpeta({ c, auditoria, cfg, hora, fecha, instante, fechaAuditoria, ejecutor, bloque: log != null ? bloque : undefined }),
  );
  const reportes = await enPool(tareas, cfg.claude.concurrencia);

  return { hora, fecha, rutaAuditoria: auditoria.rutaAuditoria, reportes };
}

async function analizarCarpeta({ c, auditoria, cfg, hora, fecha, instante, fechaAuditoria, ejecutor, bloque }) {
  const { resumen, rutaAuditoria } = auditoria;
  const motivos = [];
  const advertencias = [];

  // 1. Bloques desde los .log replicados.
  const archivos = [];
  for (const a of c.archivos) {
    try {
      const parsed = await parseLogRevision(path.join(rutaAuditoria, a.log));
      let errores = parsed.errores;
      if (bloque !== undefined && bloque !== null) {
        errores = errores.filter((x) => x.n === Number(bloque));
        if (!errores.length) throw Object.assign(new Error(`No existe el bloque #${bloque} en ${a.origen}`), { code: 'BLOQUE_NO_ENCONTRADO' });
      }
      archivos.push({ origen: a.origen, estadoRevision: a.estadoRevision, errores });
      if (a.estadoRevision === 'incompleta') {
        advertencias.push({ tipo: 'REVISION_INCOMPLETA', detalle: `${a.origen}: ${a.motivoIncompleta ?? 'revisión incompleta del motor'}` });
      }
    } catch (e) {
      if (e.code === 'BLOQUE_NO_ENCONTRADO') throw e;
      archivos.push({ origen: a.origen, estadoRevision: a.estadoRevision, errores: [], errorLectura: e.code ?? e.message });
      motivos.push(`No se pudo leer ${a.log}: ${e.message}`);
      advertencias.push({ tipo: 'LOG_NO_LEIDO', detalle: `${a.log}: ${e.message}` });
    }
  }

  // 2. Prompt.
  const meta = {
    programa: resumen.programa,
    rutaAplicativo: resumen.rutaAplicativo,
    carpetaRelativa: c.rutaRelativa,
    fechaAuditoria,
  };
  const prompt = construirPrompt({ meta, archivos, limites: cfg.claude });
  const omitidosEnteros = prompt.recortes.filter((r) => r.tipo !== 'linea' && r.tipo !== 'prompt_excedido');
  if (omitidosEnteros.length) motivos.push(`${omitidosEnteros.length} error(es) no enviados a Claude por límites de tamaño`);
  if (prompt.recortes.some((r) => r.tipo === 'linea')) {
    advertencias.push({ tipo: 'LINEAS_RECORTADAS', detalle: 'Algunas líneas se recortaron a maxCaracteresLinea.' });
  }

  // 3. Claude CLI.
  let resultado;
  if (prompt.incluidos.length === 0) {
    resultado = { estado: 'INCOMPLETA', motivo: 'SIN_BLOQUES', detalle: 'No hay bloques legibles que analizar.', texto: '', advertencias: [] };
  } else {
    try {
      resultado = await ejecutor({ prompt: prompt.texto, config: cfg.claude });
    } catch (e) {
      resultado = { estado: 'INCOMPLETA', motivo: 'ERROR_EJECUTOR', detalle: e.message, texto: '', advertencias: [] };
    }
  }
  if (resultado.estado !== 'COMPLETA') {
    motivos.unshift(`Claude CLI: ${[resultado.motivo, resultado.detalle].filter(Boolean).join(' — ')}`);
  }
  const estado = motivos.length ? 'INCOMPLETA' : 'COMPLETA';

  // 4. HTML en <Auditoria>\<ruta replicada>\claude_response\ sin sobrescribir.
  const html = generarReporteHtml({
    meta: {
      ...meta,
      nombreAuditoria: auditoria.nombreCarpeta,
      estadoAuditoria: auditoria.estadoCarpeta,
      fechaAnalisis: fechaLegible(instante),
    },
    archivos,
    prompt,
    resultado: { ...resultado, advertencias: [...advertencias, ...(resultado.advertencias ?? [])] },
    estado,
    motivosIncompleta: motivos,
  });
  // La carpeta replicada es la que contiene los .log de la auditoría (misma regla de saneamiento del Módulo 1).
  const carpetaReplicada = c.archivos[0]?.log ? path.dirname(c.archivos[0].log) : rutaRelativaSegura(c.rutaRelativa);
  const dir = path.join(rutaAuditoria, carpetaReplicada, CARPETA_RESPUESTAS);
  await fs.mkdir(dir, { recursive: true });
  const ruta = await crearArchivoExclusivo(dir, nombreReporteMejora(c.rutaRelativa, hora, fecha, estado === 'COMPLETA'), html);

  return {
    carpetaRelativa: c.rutaRelativa,
    estado,
    ruta,
    motivo: resultado.motivo ?? null,
    motivosIncompleta: motivos,
    recortes: prompt.recortes,
    advertencias: [...advertencias, ...(resultado.advertencias ?? [])],
    erroresEnviados: prompt.incluidos.length,
    erroresOmitidos: prompt.omitidos.length,
  };
}
