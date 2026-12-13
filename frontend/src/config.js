// Parámetros del frontend en un único lugar (sin valores mágicos repartidos por los componentes).

/** Base de la API local del Módulo 3. Las pruebas E2E la cambian con VITE_API_BASE. */
export const API_BASE = (import.meta.env?.VITE_API_BASE ?? 'http://127.0.0.1:4790').replace(/\/+$/, '');

/** Cada cuánto se consulta una auditoría en curso (Módulo 1). */
export const INTERVALO_SONDEO_AUDITORIA_MS = 1000;

/** Cada cuánto se consulta un análisis en curso (Módulo 2 / Claude): puede durar minutos. */
export const INTERVALO_SONDEO_ANALISIS_MS = 2500;

/** Sondeos seguidos sin conexión antes de declarar SIN_CONEXION. */
export const FALLOS_SONDEO_PERMITIDOS = 3;

/** Detalles de auditoría pedidos en paralelo al cargar la pestaña Auditoría. */
export const CONCURRENCIA_DETALLES = 4;

/** Detalles pedidos en paralelo para calcular la cobertura de Claude en el Dashboard. */
export const CONCURRENCIA_COBERTURA = 3;

/** Cada cuánto consultan Dashboard y Configuración si hay una tarea en curso (GET /api/tareas/actual). */
export const INTERVALO_SONDEO_TAREA_ACTIVA_MS = 2500;
