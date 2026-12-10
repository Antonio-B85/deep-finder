// Disparo de los Módulos 1 y 2 como tareas (validación previa + traducción del resultado).
import fs from 'node:fs/promises';
import path from 'node:path';
import { ApiError } from '../errores.js';
import { proyectoDeRuta } from './catalogo.js';
import { abrirAuditoria, mismaRuta, urlReporte } from './detalleAuditoria.js';
import { dentroDe, resolverAuditoria, validarSegmento } from './rutasSeguras.js';

const comparable = (r) => (process.platform === 'win32' ? path.resolve(r).toLowerCase() : path.resolve(r));

/** POST /tareas/auditoria */
export async function iniciarAuditoria({ cuerpo, gestor, outputBase, rutaConfig, runAuditFn, now }) {
  const ruta = cuerpo?.rutaAplicativo;
  if (typeof ruta !== 'string' || !ruta.trim()) throw new ApiError(400, 'RUTA_INVALIDA', 'Falta "rutaAplicativo"');
  if (!path.isAbsolute(ruta) || ruta.includes('\0')) throw new ApiError(400, 'RUTA_INVALIDA', 'La ruta del aplicativo debe ser absoluta');
  const absoluta = path.resolve(ruta);
  let st;
  try {
    st = await fs.stat(absoluta);
  } catch {
    throw new ApiError(400, 'RUTA_INVALIDA', `No existe la carpeta: ${absoluta}`);
  }
  if (!st.isDirectory()) throw new ApiError(400, 'RUTA_INVALIDA', `No es una carpeta: ${absoluta}`);
  if (comparable(absoluta) === comparable(outputBase) || dentroDe(outputBase, absoluta)) {
    throw new ApiError(400, 'RUTA_INVALIDA', 'No se puede auditar la carpeta de salida de Deep Finder');
  }

  const proyecto = proyectoDeRuta(absoluta);
  return gestor.iniciar({
    tipo: 'auditoria',
    fase: 'escaneando',
    parametros: { rutaAplicativo: absoluta, proyecto },
    ejecutar: async () => {
      const r = await runAuditFn({ rutaAplicativo: absoluta, rutaConfig, outputBase, ...(now ? { now } : {}) });
      return {
        estado: r.estado,
        proyecto: r.programa,
        auditoria: r.rutaSalida ? path.basename(r.rutaSalida) : null,
        totales: r.totales,
        advertencias: r.advertencias?.length ?? 0,
        error: r.error ?? null,
      };
    },
  });
}

/** POST /tareas/analisis */
export async function iniciarAnalisis({ cuerpo, gestor, outputBase, rutaConfig, runAnalisisFn, ejecutorClaude, now }) {
  const { proyecto, auditoria } = cuerpo ?? {};
  const carpeta = cuerpo?.carpeta ?? '';
  validarSegmento(proyecto, 'Proyecto');
  validarSegmento(auditoria, 'Auditoría');
  if (typeof carpeta !== 'string') throw new ApiError(400, 'RUTA_INVALIDA', '"carpeta" debe ser un texto ("" = raíz)');
  if (carpeta.split(/[\\/]+/).some((s) => s === '..')) throw new ApiError(400, 'RUTA_INVALIDA', 'Carpeta no válida');
  if (gestor.activa) {
    throw new ApiError(409, 'TAREA_EN_CURSO', 'Ya hay una tarea en curso; espera a que termine', { tareaActiva: gestor.activa });
  }

  if (/_EN_CURSO(?:_\d+)?$/.test(auditoria)) {
    await resolverAuditoria(outputBase, proyecto, auditoria); // 404 si no existe
    throw new ApiError(409, 'AUDITORIA_EN_CURSO', 'La auditoría sigue en curso o quedó interrumpida');
  }
  const { resumen, rutaAuditoria } = await abrirAuditoria(outputBase, proyecto, auditoria);
  const c = resumen.carpetasConErrores.find((x) => mismaRuta(x.rutaRelativa, carpeta));
  if (!c) {
    throw new ApiError(422, 'CARPETA_SIN_HALLAZGOS', `La carpeta "${carpeta || '(raíz)'}" no tiene errores en esta auditoría`);
  }

  return gestor.iniciar({
    tipo: 'analisis',
    fase: 'consultando_claude',
    parametros: { proyecto, auditoria, carpeta: c.rutaRelativa },
    ejecutar: async () => {
      const r = await runAnalisisFn({
        rutaAuditoria,
        carpeta: c.rutaRelativa,
        rutaConfig,
        ...(ejecutorClaude ? { ejecutor: ejecutorClaude } : {}),
        ...(now ? { now } : {}),
      });
      const rep = r.reportes[0];
      const id = rep?.ruta ? path.relative(rutaAuditoria, rep.ruta).split(path.sep).join('/') : null;
      return {
        estado: rep?.estado ?? null,
        motivo: rep?.motivo ?? null,
        motivosIncompleta: rep?.motivosIncompleta ?? [],
        carpeta: c.rutaRelativa,
        html: id ? { id, url: urlReporte(proyecto, auditoria, id) } : null,
        erroresEnviados: rep?.erroresEnviados ?? 0,
        erroresOmitidos: rep?.erroresOmitidos ?? 0,
      };
    },
  });
}
