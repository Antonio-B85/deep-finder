# Plan del Módulo 4 · Etapa B — Pestañas Dashboard y Configuración

Estado: implementado en `frontend/` y verificado (Vitest, E2E contra el servidor real del Módulo 3 con Claude falso),
incluidos los ajustes posteriores de presentación de la pestaña Configuración (§4, «Presentación»).
Complementa a `docs/plan-modulo-4.md` (Etapa A: Ejecución y Auditoría), que no se modifica.

## 1. Alcance y reglas
- Solo `frontend/` y este documento. Los Módulos 1, 2 y 3 (`engine/`, `config/`, el resto de `docs/`) no se tocan.
  - `npm run verificar:integridad` lo comprueba.
  - Solo admite como nuevos `docs/plan-modulo-4.md` y `docs/plan-modulo-4b.md`.
- Ejecución y Auditoría (4A) no cambian de comportamiento.
  - `App.jsx` solo monta las dos vistas nuevas en lugar de las provisionales.
  - Las pruebas 4A existentes siguen pasando.
  - La única excepción es `VistaEjecucion.spec.jsx`, que añade al mock de `config.js` las dos constantes nuevas.
- Se usan solo los endpoints reales del Módulo 3, a través de `API_BASE` (`VITE_API_BASE`) y `fetchJson`. No hay ningún
  puerto fijo nuevo.
- Sin peticiones externas, sin librerías de gráficos (SVG y CSS propios) y textos en español.

## 2. Contratos usados
| Endpoint | Uso |
|---|---|
| `GET /api/proyectos` | Selector de proyecto |
| `GET /api/proyectos/:p/dashboard/catalogo` | Logs normalizados (`clave`/`ruta`) y fechas (`anios`, `meses`, `dias`) |
| `GET /api/proyectos/:p/dashboard?log=&periodo=` | `serie`, `agregado`, `metricas`, `advertencias`. `log=todos` y `periodo=historico` se omiten |
| `GET /api/proyectos/:p/auditorias` + `GET …/auditorias/:a` | Cobertura de Claude (`carpetas[].claude.estado`, `archivos[].clave`) |
| `GET /api/tareas/actual` | Tarea activa para Dashboard y Configuración, sondeada cada 2,5 s mientras la vista está montada |
| `GET /api/config` / `PUT /api/config` | `{ editable, soloLectura }`; PUT parcial con solo las claves editables cambiadas |

- **El dashboard no incluye la cobertura de Claude.** `historico.js` solo lee `resumen_auditoria.json`, así que la
  cobertura se calcula en el frontend.
- **Las extensiones se guardan con `PUT /api/config`**, en una única escritura atómica junto con el resto. No se usan
  `POST`/`DELETE /api/config/extensiones`.

## 3. Dashboard (`frontend/src/vistas/dashboard/`)
- **Filtros cruzados:**
  - **Proyecto** (inicial: el último proyecto auditado desde Ejecución, si existe).
  - **Archivo de log** («Todos los logs» o una `clave` del catálogo).
  - **Período**:
    - tipo: Todo el histórico, Año, Mes o Día;
    - valor: solo fechas disponibles en el catálogo (`AAAA`, `AAAA-MM`, `AAAA-MM-DD`), por lo que se puede consultar
      cualquier día, mes o año del historial;
    - `periodo.js` replica `parsearPeriodo` y `enPeriodo`.
- **KPIs** (`metricas`):
  - auditorías (exitosas y fallidas), errores únicos, ocurrencias, promedio y revisiones incompletas;
  - tendencia con símbolo y texto («Sube», «Baja», «Estable», «Sin datos suficientes»).
- **Evolución** (`serie`): SVG en línea con una tabla accesible debajo.
  - **`0` (EXITOSA sin hallazgos del log):** un punto real en la base.
  - **`null` (FALLIDA):** una franja rayada «Sin datos» que corta la línea; nunca se interpola.
  - **Agregado:** barras «por hora», «por día» o «por mes», según el período, con `sinDatos` indicado.
- **Rankings:** `porPatron`, `porCarpeta` y `topLogs`.
- **Avisos:** `advertencias[]` en un `<details>` discreto.
- No se muestran tiempos caídos ni incidentes, porque no existen en los datos.
- **Cobertura de Claude** (`cobertura.js`):
  - **Unidad:** la carpeta con errores de cada auditoría finalizada del período (un informe `MEJORA_*.html` por
    carpeta).
  - **Se cuentan** las auditorías con `estado !== 'EN_CURSO'`, `resumenDisponible` y `fechaISO` dentro del período.
  - **Detalles:** se piden con `mapaConcurrente` (como máximo 3 a la vez) y un `AbortController`.
  - **Caché** por `proyecto|auditoria`, con solo el estado y las claves de log; se vacía con «Actualizar».
  - **Filtro por log:** solo cuentan las carpetas que contienen ese log; no hace falta pedir nada nuevo.
  - **Estados:** Completado, En proceso, Fallido y No procesado, más el porcentaje de carpetas completas.
    - Sin carpetas → «0/0 · —», con la barra a 0 y nunca `NaN`.
  - **Auditorías ilegibles:** las que no se pueden leer se cuentan aparte como «no se pudieron leer».
  - **En vivo:**
    - Un análisis activo del proyecto marca su carpeta «En proceso».
    - Cuando el análisis desaparece de `/tareas/actual`, se vuelve a pedir solo esa auditoría.
    - Cuando termina una auditoría del proyecto, se recarga todo.
- **Cancelación:**
  - Catálogo, dashboard y cobertura tienen cada uno su `AbortController`.
  - Un cambio de proyecto, log, período o pestaña aborta las peticiones en vuelo.
  - Una respuesta tardía nunca se aplica.
  - `404 LOG_NO_ENCONTRADO` → vuelve a «Todos los logs» con un aviso.

## 4. Configuración (`frontend/src/vistas/configuracion/`)
- **Editables:**
  - **Números del motor:**
    - `tamanoMaximoArchivoMB` (> 0 y ≤ 10240);
    - `lineasContextoPrevio` (entero de 0 a 1000);
    - `maxLineasBloque` (entero de 1 a 10000).
  - **`extensionesValidas`:**
    - chips con «Quitar» y un campo «Añadir extensión»;
    - normaliza `log` → `.log` y valida el formato `^\.[a-z0-9_-]{1,16}$`;
    - sin duplicados y siempre al menos una.
  - **`patrones`:**
    - activar o desactivar y editar `id`, `regex` y `flags` (`[dimsuv]*`);
    - añadir y eliminar (con confirmación);
    - `id` único sin distinguir mayúsculas, `new RegExp` validado y al menos un patrón activo.
- **El borrador** se valida en el cliente con las mismas reglas que el Módulo 3, que vuelve a validar siempre.
  - **Cambios:** se muestran como «Cambios sin guardar (N)» y se pueden descartar con «Descartar cambios».
  - **Guardado:** el PUT lleva **solo** las claves editables cambiadas (`diferencias()`).
- **Solo lectura:**
  - se muestran por lista blanca únicamente `carpetasExcluidas` y `aceptarLogsRotados`, deshabilitados y con la
    etiqueta «Solo lectura»;
  - la sección interna de Claude (comando, modelo, timeout) y cualquier otra clave nunca se muestran ni se envían.
- **Bloqueo:**
  - con una tarea activa (`/tareas/actual` o una auditoría de Ejecución en curso) los campos y «Guardar» se
    deshabilitan, con aviso, antes de que el servidor responda `409 TAREA_EN_CURSO`;
  - si aun así llega el 409, se muestra el aviso y el borrador se conserva.
- **Errores:**
  - `400 CLAVE_NO_EDITABLE|CONFIG_INVALIDA|LISTA_VACIA` y `409 PATRON_DUPLICADO|EXTENSION_DUPLICADA` → alerta con
    el código;
  - cuando el mensaje identifica un patrón (`patrones[i]`, `Id de patrón repetido: X`), el error se marca junto a
    ese campo.
- **Presentación** (solo Configuración; Ejecución, Auditoría y Dashboard no cambian):
  - **Títulos de sección:**
    - los cuatro títulos («Límites del motor», «Extensiones válidas», «Patrones de error» y «Parámetros de solo
      lectura») usan `panel__cabecera--seccion` (`--text-primary`, peso 600, 16px);
    - la ayuda (`.pista`) sigue en `--text-secondary`.
  - **Ancho:** `vista--configuracion` limita la vista a 64rem.
  - **Fila de patrón:**
    - rejilla de 5 columnas fijas (Activo, Identificador, Expresión regular, Flags, Eliminar) con
      `align-items: center`, de modo que «Activo» y «Eliminar» quedan centrados en vertical;
    - los campos no se estiran en vertical: se anula el `flex-basis` de `.entrada`, pensado para filas;
    - en móvil (≤720px), una sola columna.
  - **Expresión regular:**
    - es de una sola línea, con desplazamiento horizontal, así que la fila no crece con expresiones largas;
    - **Ampliar/Contraer** (`aria-expanded`, `aria-controls`) la convierte en un `textarea` a ancho completo en
      una segunda línea, con el mismo `id`, la misma etiqueta y el mismo error, sin mover el resto de controles;
    - en el `textarea` solo se eliminan los saltos de línea (`sinSaltosDeLinea`, `/[\r\n]+/g`), sin tocar
      espacios ni otros caracteres, y Enter no inserta nada;
    - el foco va al campo al ampliar y vuelve al botón al contraer.
  - **Estado de ampliado:**
    - es local al editor (un `Set` por `clave`) y no forma parte del borrador ni del PUT;
    - se poda al eliminar una fila, descartar, guardar o recargar, porque `crearBorrador` genera claves nuevas.

## 5. Pruebas
**Vitest** (`npm test`):
- **Lógica pura:**
  - `periodo`, `serie` y `cobertura` (incluido el borde 0/0, la concurrencia máxima de 3, la caché y el abort);
  - `concurrencia`;
  - `borrador`.
- **Hook:** `useTareaActiva`.
- **Vistas:**
  - `VistaDashboard`:
    - URLs exactas para `periodo=2026`, `2026-12` y `2026-12-12`, con `log` y el histórico omitidos;
    - 0 frente a «Sin datos»;
    - cancelación con `signal.aborted`;
    - `404` del log;
    - cobertura en vivo;
    - 0/0 sin `NaN`;
    - volver a elegir el mismo proyecto.
  - `VistaConfiguracion`:
    - el cuerpo del PUT exacto;
    - validaciones;
    - bloqueo por tarea activa y por 409;
    - errores 400 y 409 marcados en el campo;
    - la sección interna oculta;
    - **presentación:**
      - los cuatro títulos de sección llevan la cabecera de alto contraste;
      - Ampliar/Contraer conserva el valor y el foco, y el PUT no cambia;
      - en el `textarea` solo se quitan los saltos de línea;
      - no quedan claves huérfanas tras descartar o eliminar;
      - con la vista bloqueada, Ampliar queda deshabilitado.
- **`App`:** navegación entre las 4 pestañas sin regresiones de 4A.
- **Estáticas** (`estaticos.spec.js`):
  - Dashboard y Configuración nunca lanzan análisis;
  - Configuración no accede a la sección interna ni a la del servidor;
  - ninguna prueba usa `skip`, `only`, `todo` ni `fixme`.

**E2E** (`npm run test:e2e`, servidor real en 4791 con salida y configuración temporales y Claude falso):
- **`dashboard.spec.js`**:
  - **Datos:** el histórico `dash-e2e` se crea con `crearAuditoriaFicticia` y `resumenFicticio`, importados en
    solo lectura desde `engine/test/api/apiHelpers.js`.
  - **Filtros:** proyecto, log (`app-test.log` / `app-estres.log` / todos) y período (histórico, año, mes y día).
  - **Valores:** 0 frente a «Sin datos»; KPIs iguales a los de la API.
  - **Cobertura:** 1 completado, 1 fallido y 3 pendientes; el borde 0/0 (enero de 2026).
  - **Cancelación** con respuesta retrasada.
  - **Host y puerto:** solo 4791 y 5173.
  - **Cobertura en vivo:** Procesar en Auditoría → «En proceso» en el Dashboard → Fallido (TIMEOUT).
- **`configuracion.spec.js`**:
  - carga real y sin rastro de la sección interna;
  - editar, guardar y comprobar con el GET (y deshacer);
  - el PUT interceptado sin `soloLectura`;
  - validación en el cliente;
  - bloqueo con un análisis colgado más el `409` de un PUT directo;
  - **presentación:**
    - el título de sección se pinta en `rgb(243, 245, 244)`, distinto de la ayuda;
    - una expresión larga se desplaza sin cambiar la altura de la fila, y los campos miden como máximo 48px;
    - «Activo» y «Eliminar» quedan centrados en su fila (±2px);
    - al ampliar, el resto de controles no se mueve (posición medida respecto a la fila, porque el foco desplaza la
      página);
    - a 375px la página no desborda;
    - «Descartar cambios» deja la página sin ningún PUT.
  - Al terminar se restaura la configuración temporal.
  - **Nota:** se usa `getByLabel('Expresión regular', { exact: true })`, porque el nombre del botón Ampliar contiene
    ese texto.
- **`regresion.spec.js`**:
  - las 4 pestañas reales con su `aria-current`;
  - navegar durante una auditoría lanzada desde Ejecución, que termina EXITOSA, con Auditoría (tarjetas y
    Procesar), Dashboard y Configuración operativos;
  - el bloqueo de Configuración con una tarea activa simulada.

**Criterio de terminado:**
- `npm run verificar` en verde;
- todas las E2E pasan, sin pruebas omitidas;
- última verificación: 141 Vitest, 33 E2E y 96 de la raíz, todas aprobadas y ninguna omitida;
- al terminar no queda ningún proceso `node`, Vite, Playwright ni Edge propio, ni nada escuchando en 4791 o 5173.
