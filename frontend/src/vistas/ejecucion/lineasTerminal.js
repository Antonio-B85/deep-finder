// Líneas del mini terminal de Ejecución (funciones puras).
// La API no expone la salida del motor: las líneas se componen con lo que sí entrega
// (estado, fase, transcurridoMs, resultado y error de la tarea), sin inventar salida.
import { numero, segundos } from '../../utilidades/formato.js';

const NOMBRES_FASE = {
  escaneando: 'escaneando',
  ejecutando: 'ejecutando',
  terminada: 'terminada',
};

/** @returns {{ hora: string, tipo: 'cmd'|'info'|'error', texto: string }} */
const linea = (hora, texto, tipo = 'info') => ({ hora, tipo, texto });

export const lineaComando = (hora, ruta) => linea(hora, `> auditar "${ruta}"`, 'cmd');

export const lineasAceptada = (hora, tarea) => [
  linea(hora, `Tarea ${String(tarea.id).slice(0, 8)}… aceptada (Módulo 1)`),
  linea(hora, `Fase: ${NOMBRES_FASE[tarea.fase] ?? tarea.fase}`),
];

export const lineasReenganche = (hora, tarea) => [
  lineaComando(hora, tarea.parametros?.rutaAplicativo ?? ''),
  linea(hora, `Reanudando el seguimiento de la tarea ${String(tarea.id).slice(0, 8)}… en curso`),
];

export const lineaFase = (hora, fase) => linea(hora, `Fase: ${NOMBRES_FASE[fase] ?? fase}`);

/** Línea de progreso (se reescribe en su sitio en cada sondeo). */
export const lineaProgreso = (hora, tarea) => linea(hora, `Escaneando archivos… ${segundos(tarea?.transcurridoMs)}`);

/** Líneas finales de una tarea terminada. */
export function lineasFinales(hora, tarea) {
  if (tarea.estado === 'fallida') {
    return [
      linea(hora, `Tarea fallida tras ${segundos(tarea.transcurridoMs)}`, 'error'),
      linea(hora, `Error ${tarea.error?.code ?? 'ERROR_TAREA'}: ${tarea.error?.mensaje ?? 'sin detalle'}`, 'error'),
    ];
  }
  const r = tarea.resultado ?? {};
  const t = r.totales ?? {};
  const tipoResultado = r.estado === 'EXITOSA' ? 'info' : 'error';
  const lineas = [
    linea(hora, `Tarea completada en ${segundos(tarea.transcurridoMs)}`),
    linea(hora, `Resultado: ${r.estado ?? 'desconocido'} · proyecto ${r.proyecto ?? '—'} · ${r.auditoria ?? 'sin carpeta de auditoría'}`, tipoResultado),
    linea(
      hora,
      `Archivos con errores ${numero(t.archivosConErrores)} · errores únicos ${numero(t.erroresUnicos)} · ocurrencias ${numero(t.ocurrencias)} · advertencias ${numero(r.advertencias)}`,
    ),
  ];
  if (r.error) {
    const e = typeof r.error === 'string' ? { mensaje: r.error } : r.error;
    const codigo = e.codigo ?? e.code ?? 'AUDITORIA_FALLIDA';
    const etapa = e.etapa ? ` (etapa: ${e.etapa})` : '';
    lineas.push(linea(hora, `Error ${codigo}: ${e.mensaje ?? e.message ?? 'sin detalle'}${etapa}`, 'error'));
  }
  return lineas;
}

/** Línea de error de la API (p. ej. 400 RUTA_INVALIDA o 409 TAREA_EN_CURSO). */
export function lineaErrorApi(hora, error) {
  let texto = `Error ${error?.code ?? 'ERROR'}: ${error?.mensaje ?? error?.message ?? 'sin detalle'}`;
  const activa = error?.detalle?.tareaActiva;
  if (activa) texto += ` (tarea activa: ${activa.tipo === 'auditoria' ? 'auditoría' : 'análisis'})`;
  return linea(hora, texto, 'error');
}

/** ¿La tarea terminada cuenta como auditoría exitosa? */
export const esExitosa = (tarea) => tarea?.estado === 'completada' && tarea.resultado?.estado === 'EXITOSA';
