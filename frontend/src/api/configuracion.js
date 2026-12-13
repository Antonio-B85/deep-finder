// Configuración editable del motor (Módulo 3: GET/PUT /api/config). El cuerpo del PUT solo lleva
// claves editables; la sección de solo lectura nunca se envía.
import { fetchJson } from './cliente.js';

/** `{ editable, soloLectura }`. */
export const obtenerConfig = (o) => fetchJson('/api/config', o);

/** Cambio parcial de claves editables → devuelve la vista completa `{ editable, soloLectura }`. */
export const actualizarConfig = (parcial, o) => fetchJson('/api/config', { ...o, method: 'PUT', body: parcial });
