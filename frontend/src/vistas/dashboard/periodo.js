// Período del Dashboard (funciones puras). Mismas reglas que `parsearPeriodo` / `enPeriodo` del Módulo 3:
// 'historico' | AAAA | AAAA-MM | AAAA-MM-DD, comparando fechas 'AAAA-MM-DD' como texto (sin Date ni zona horaria).

export const TIPOS_PERIODO = Object.freeze([
  Object.freeze({ id: 'historico', etiqueta: 'Todo el histórico' }),
  Object.freeze({ id: 'anio', etiqueta: 'Año' }),
  Object.freeze({ id: 'mes', etiqueta: 'Mes' }),
  Object.freeze({ id: 'dia', etiqueta: 'Día' }),
]);

export const PERIODO_HISTORICO = 'historico';

const dos = (n) => String(n).padStart(2, '0');

/** Tipo de un valor de período ('historico' | 'anio' | 'mes' | 'dia'), o null si no es válido. */
export function tipoPeriodo(valor) {
  const v = String(valor ?? '').trim();
  if (v === '' || v === PERIODO_HISTORICO) return 'historico';
  if (/^\d{4}$/.test(v)) return 'anio';
  if (/^\d{4}-\d{2}$/.test(v)) return 'mes';
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return 'dia';
  return null;
}

/** `{ tipo, desde, hasta }` del período (desde/hasta null en el histórico), o null si no es válido. */
export function rangoPeriodo(valor) {
  const v = String(valor ?? '').trim();
  const tipo = tipoPeriodo(v);
  if (tipo === 'historico') return { tipo, valor: PERIODO_HISTORICO, desde: null, hasta: null };
  if (tipo === 'anio') return { tipo, valor: v, desde: `${v}-01-01`, hasta: `${v}-12-31` };
  if (tipo === 'mes') {
    const [anio, mes] = v.split('-').map(Number);
    if (mes < 1 || mes > 12) return null;
    const ultimo = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
    return { tipo, valor: v, desde: `${v}-01`, hasta: `${v}-${dos(ultimo)}` };
  }
  if (tipo === 'dia') return { tipo, valor: v, desde: v, hasta: v };
  return null;
}

/** ¿La fecha 'AAAA-MM-DD' cae dentro del rango? (sin fecha → solo en el histórico) */
export function enPeriodo(fecha, rango) {
  if (!rango || rango.tipo === 'historico') return true;
  if (!fecha) return false;
  return fecha >= rango.desde && fecha <= rango.hasta;
}

const CLAVE_FECHAS = { anio: 'anios', mes: 'meses', dia: 'dias' };

/** Valores disponibles en el catálogo para un tipo, del más reciente al más antiguo. */
export function opcionesPeriodo(fechas, tipo) {
  const lista = fechas?.[CLAVE_FECHAS[tipo]] ?? [];
  return [...lista].sort().reverse().map((valor) => ({ valor, etiqueta: etiquetaPeriodo(valor) }));
}

/** Valor por defecto al elegir un tipo: el más reciente disponible (o el histórico si no hay). */
export function valorPorDefecto(fechas, tipo) {
  if (tipo === 'historico') return PERIODO_HISTORICO;
  return opcionesPeriodo(fechas, tipo)[0]?.valor ?? PERIODO_HISTORICO;
}

/** ¿El valor existe en el catálogo? (el histórico siempre existe) */
export function periodoDisponible(fechas, valor) {
  const tipo = tipoPeriodo(valor);
  if (tipo === 'historico') return true;
  if (!tipo) return false;
  return (fechas?.[CLAVE_FECHAS[tipo]] ?? []).includes(valor);
}

/** Texto para la interfaz: 'Todo el histórico', '2026', '12/2026', '12/12/2026'. */
export function etiquetaPeriodo(valor) {
  const v = String(valor ?? '');
  const tipo = tipoPeriodo(v);
  if (tipo === 'historico') return 'Todo el histórico';
  if (tipo === 'anio') return v;
  if (tipo === 'mes') return `${v.slice(5, 7)}/${v.slice(0, 4)}`;
  if (tipo === 'dia') return `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}`;
  return v;
}
