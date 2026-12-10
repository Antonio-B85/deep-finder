# Módulo 3 — API local (node:http) + persistencia + consolidación histórica

> Estado: **implementado**: 50 pruebas en `engine/test/api/` pasan con `npm test`, junto con las 46 de los Módulos 1 y 2.
> Verificado de punta a punta con `npm run servidor` (auditoría real, detalle, Dashboard, CORS). Pendiente: análisis con el Claude CLI real desde la API. Reglas globales en [`CLAUDE.md`](../CLAUDE.md). Depende de los [Módulos 1](plan-modulo-1.md) y [2](plan-modulo-2.md), que no se modifican.

## Contexto
Los Módulos 1 (`runAudit`) y 2 (`runAnalisis`) solo se usan desde CLI. El Módulo 4 (React: Ejecución,
Auditoría, Dashboard, Configuración) necesita una capa local que: edite la configuración sin romper la
sección interna `claude`, lance auditorías/análisis con bloqueo y estado consultable, lea las auditorías
en disco agrupadas por carpeta con el estado de sus HTML, y consolide el histórico con normalización de
identidad de log y de tiempo. Decisión tomada: **`node:http` nativo, cero dependencias nuevas**.

**Regla:** no se modifica ningún archivo existente de `engine/src/**` ni los formatos de M1/M2. M3 solo
importa sus funciones públicas y lee sus salidas. Los archivos `* - copia.js/json` no se tocan.

### Hallazgos de la inspección que condicionan el diseño
- M2 nombra `MEJORA_<RUTA>_<HORA>_<FECHA>_<COMPLETA|INCOMPLETA>.html` (no `FALLIDA`), y puede haber varios
  por carpeta (re-análisis con otra hora, o sufijo `_2`, `_3` por `crearArchivoExclusivo`).
- `resumen_auditoria.json` ya trae por archivo `origen` (ruta relativa **original con extensión**, p. ej.
  `client\src\components\app-test.log`), `log` (ruta del replicado), `estadoRevision`, `erroresUnicos`,
  `ocurrencias`, `errores[{patronId,count,lineasOcurrencia}]`; y a nivel raíz `hora`, `fecha`
  (locales), `fechaHora` (ISO UTC), `estado`, `totales`, `revisionesIncompletasSinErrores`.
- Carpeta replicada saneada = `path.dirname(archivo.log)` (misma regla que usa M2, `runAnalisis.js:148`).
- `normalizarConfig` descarta claves desconocidas → añadir una sección `servidor` al JSON no afecta a M1/M2.
- `runAudit` no tiene callback de progreso y no es cancelable; `ejecutarClaude` ya aplica timeout y
  devuelve motivos (`CLI_NO_ENCONTRADO`, `TIMEOUT`, `CODIGO_SALIDA_n`, …) sin lanzar.
- Un log **sin errores no aparece** en el resumen (solo si quedó incompleto, en `revisionesIncompletasSinErrores`).

### Reutilización (solo importar)
| Función | Archivo |
|---|---|
| `runAudit`, `outputBasePorDefecto` | `engine/src/audit/runAudit.js` |
| `runAnalisis`, `CARPETA_RESPUESTAS` | `engine/src/analysis/runAnalisis.js` |
| `leerAuditoria`, `AuditoriaInvalidaError` | `engine/src/analysis/leerAuditoria.js` |
| `parseLogRevision` (detalle de bloques) | `engine/src/analysis/parseLogRevision.js` |
| `normalizarConfig`, `ConfigError`, `RUTA_CONFIG_POR_DEFECTO` | `engine/src/config/loadConfig.js` |
| `segmentosRuta`, `sanitizeName`, `rutaRelativaSegura` | `engine/src/naming/naming.js` |
| `resolverComando` (diagnóstico CLI) | `engine/src/claude/resolverComando.js` |
| `NOMBRE_RESUMEN` | `engine/src/output/auditWriter.js` |

## 1. Estructura nueva
```
docs/plan-modulo-3.md                  ← primer entregable (regla CLAUDE.md §6)
engine/src/api/
  servidor.js          crearServidor(deps) → http.Server (sin listen); deps inyectables
  iniciar.js           entrada `npm run servidor` (lee config.servidor, listen en 127.0.0.1)
  http/router.js       router mínimo: método + patrón '/api/proyectos/:proyecto' → handler
  http/respuestas.js   enviarJson, enviarError(código HTTP, code, mensaje, detalle), ApiError
  http/seguridad.js    validación Host/Origin, CORS allowlist, lectura de body JSON con límite
  servicios/configServicio.js     leer/actualizar config (whitelist + escritura atómica)
  servicios/gestorTareas.js       bloqueo global, estado, historial en memoria
  servicios/rutasSeguras.js       resolver proyecto/auditoría/html dentro de outputBase (anti-traversal)
  servicios/catalogo.js           listar proyectos y auditorías
  servicios/detalleAuditoria.js   agrupación por carpeta + estado de reportes Claude
  servicios/reportesClaude.js     detectar y elegir MEJORA_*.html por carpeta
  servicios/historico.js          consolidación + filtros + métricas del Dashboard
  normalizacion/identidadLog.js
  normalizacion/tiempo.js
engine/test/api/  (*.test.js con node:test; ver §6)
```
`package.json`: añadir script `"servidor": "node engine/src/api/iniciar.js"` (sin dependencias).
`config/deep-finder.config.json`: añadir sección
`"servidor": { "puerto": 4790, "origenesPermitidos": ["http://localhost:5173", "http://127.0.0.1:5173"], "maxProfundidadClaudeResponse": 5, "maxBytesCuerpo": 1048576, "maxTareasHistorial": 50 }`.
`crearServidor({ outputBase, rutaConfig, now, runAuditFn, runAnalisisFn, ejecutorClaude })`: en pruebas
`outputBase` = tmp y `ejecutorClaude` = falso; nunca se toca `C:\Deep Finder` ni el Claude real.

## 2. Seguridad transversal y coherencia HTTP
- `listen('127.0.0.1')` únicamente. Rechazar (403 `HOST_NO_PERMITIDO`) si `Host` ≠ `localhost|127.0.0.1:<puerto>`
  (anti DNS-rebinding).
- CORS para desarrollo con React: `origenesPermitidos` por defecto `["http://localhost:5173", "http://127.0.0.1:5173"]`
  (Vite). Si `Origin` está en la lista → `Access-Control-Allow-Origin: <origin exacto>` (nunca `*`), `Vary: Origin`,
  `Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS`, `Access-Control-Allow-Headers: Content-Type`,
  `Access-Control-Max-Age: 600`. Preflight `OPTIONS` → `204`. `Origin` presente y no permitido → `403 ORIGEN_NO_PERMITIDO`.
  Sin `Origin` (curl, misma página) → permitido.
- Tabla de códigos única: `200` lectura/actualización, `201` recurso creado (extensión), `202` tarea aceptada,
  `204` preflight/borrado, `400` validación (`RUTA_INVALIDA`, `CONFIG_INVALIDA`, `PERIODO_INVALIDO`, `JSON_INVALIDO`),
  `403` Host/Origin, `404` no existe, `405` método no permitido (con `Allow`), `409` **conflicto** (`TAREA_EN_CURSO`
  con `tareaActiva` en el cuerpo, `AUDITORIA_EN_CURSO`, `EXTENSION_DUPLICADA`, config bloqueada por tarea), `413` cuerpo
  excesivo, `415` Content-Type no JSON, `422` petición válida sin datos procesables (`CARPETA_SIN_HALLAZGOS`),
  `500` inesperado (sin stack en la respuesta, sí en consola).
- Métodos que cambian estado exigen `Content-Type: application/json` (bloquea formularios cross-site).
- Body: máx. `maxBytesCuerpo`, JSON inválido → 400 `JSON_INVALIDO`.
- Nombres de proyecto/auditoría desde la URL: deben ser un único segmento (sin `\ / ..`, sin `:`),
  existir como hijo directo y, tras `fs.realpath`, seguir dentro de `realpath(outputBase)`.
- Formato de error único: `{ "error": { "code": "…", "mensaje": "…", "detalle": {…}? } }`.

## 3. Contrato REST (prefijo `/api`)

### Sistema
| Método | Ruta | Respuesta |
|---|---|---|
| GET | `/salud` | `200 { ok, version, outputBase, ahora }` |
| GET | `/sistema/claude` | `200 { disponible, comando, rutaResuelta|null }` (solo `resolverComando`, no ejecuta) |

### A. Configuración
| Método | Ruta | Body / Respuesta |
|---|---|---|
| GET | `/config` | `200 { editable: { tamanoMaximoArchivoMB, lineasContextoPrevio, maxLineasBloque, extensionesValidas[], patrones[{id,regex,flags,activo}] }, soloLectura: { carpetasExcluidas, aceptarLogsRotados, claude: { comando, modelo, timeoutSegundos } } }` |
| PUT | `/config` | body = objeto **parcial** con solo claves de `editable` → `200 { editable }`; `400 CONFIG_INVALIDA` (mensaje de `ConfigError`), `400 CLAVE_NO_EDITABLE` (p. ej. `claude`, `servidor`, `carpetasExcluidas`), `409 TAREA_EN_CURSO` |
| POST | `/config/extensiones` | `{ extension: ".log" }` → normaliza (`.` + minúsculas, `^\.[a-z0-9_-]{1,16}$`) → `201 { extensionesValidas }`; `400` formato, `409 EXTENSION_DUPLICADA`, `409 TAREA_EN_CURSO` |
| DELETE | `/config/extensiones/:ext` | `404` si no existe; `400 LISTA_VACIA` si quedaría vacía |

Algoritmo de `PUT`: leer el JSON **crudo** del disco → copiar solo las claves whitelist
(`motor.tamanoMaximoArchivoMB|lineasContextoPrevio|maxLineasBloque`, `extensionesValidas`, `patrones`)
sobre el crudo → validar el objeto resultante completo con `normalizarConfig` (misma validación que M1/M2)
+ validaciones extra (ids de patrón únicos, extensiones únicas, máximos razonables) → escribir
`deep-finder.config.json.tmp` y `rename` sobre el original (atómico). `claude`, `servidor` y cualquier
otra clave se conservan byte a byte en valor. Escrituras serializadas con un mutex; prohibidas mientras
hay una tarea activa (la tarea ya leyó su config, pero se evita confusión).

### B. Tareas (bloqueo + estado)
| Método | Ruta | Body / Respuesta |
|---|---|---|
| POST | `/tareas/auditoria` | `{ rutaAplicativo }` → `202 { tarea }`. `400 RUTA_INVALIDA` (no absoluta / no existe / no es carpeta / dentro de outputBase), `409 TAREA_EN_CURSO { tareaActiva }` |
| POST | `/tareas/analisis` | `{ proyecto, auditoria, carpeta }` (`carpeta` = ruta relativa original, `""` = raíz) → `202 { tarea }`. `404 AUDITORIA_NO_EXISTE`, `409 AUDITORIA_EN_CURSO`, `422 CARPETA_SIN_HALLAZGOS`, `409 TAREA_EN_CURSO` |
| GET | `/tareas/actual` | `200 { tarea|null }` |
| GET | `/tareas/:id` | `200 { tarea }` / `404` |
| GET | `/tareas` | `200 { tareas: [...] }` (historial en memoria, últimas N) |

`tarea = { id, tipo: 'auditoria'|'analisis', estado: 'ejecutando'|'completada'|'fallida', inicio, fin,
transcurridoMs, parametros, resultado, error: { code, mensaje }|null }`.
- Gestor: un único slot global (`tareaActiva`); se adquiere de forma síncrona antes de cualquier `await`
  (sin carreras). Ejecuta `runAuditFn`/`runAnalisisFn` **en proceso** con `.then/.catch`, libera en `finally`.
- Resultado auditoría: `{ estado: EXITOSA|FALLIDA, proyecto, auditoria (basename de rutaSalida), totales, error }`.
  `FALLIDA` del motor → tarea `completada` con `resultado.estado='FALLIDA'` (el motor terminó); excepción → `fallida`.
- Resultado análisis: el reporte de M2 `{ estado: COMPLETA|INCOMPLETA, motivo, ruta→idHtml, motivosIncompleta }`.
  `INCOMPLETA` con `motivo` `CLI_NO_ENCONTRADO`/`TIMEOUT`/… → tarea `completada`, `resultado.estado='INCOMPLETA'`
  y el `motivo` se expone tal cual para que la UI lo explique.
- Timeout: el de Claude lo aplica M2 (`claude.timeoutSegundos`); M1 no es cancelable, por eso no se inventa
  un timeout que dejaría el motor corriendo. Progreso = `fase` + `transcurridoMs` (M1/M2 no exponen más sin modificarlos).
- Al cerrar el servidor con una tarea activa se espera a que termine (SIGINT con aviso); un cierre forzado
  puede dejar `Auditoria_*_EN_CURSO`, que el catálogo marca como `interrumpida`.

### C. Auditorías y reportes
| Método | Ruta | Respuesta |
|---|---|---|
| GET | `/proyectos` | `{ proyectos: [{ nombre, auditorias, ultima: { nombre, timestamp, estado } }] }` |
| GET | `/proyectos/:proyecto/auditorias` | `{ auditorias: [{ nombre, hora, fecha, timestamp, fechaISO, estado: EXITOSA|FALLIDA|EN_CURSO, interrumpida, enEjecucion, totales|null, legible }] }` ordenadas desc |
| GET | `/proyectos/:proyecto/auditorias/:auditoria` | detalle agrupado (abajo) |
| GET | `/proyectos/:proyecto/auditorias/:auditoria/bloques?log=<origen>` | bloques de un log vía `parseLogRevision` |
| GET | `/reportes/:proyecto/:auditoria/*idHtml` | sirve el HTML |

Detalle:
```json
{ "auditoria": {...meta, "totales", "advertencias", "revisionesIncompletasSinErrores"},
  "carpetas": [{
    "rutaRelativa": "client\\src\\components", "rutaNormalizada": "client/src/components", "carpetaReplicada": "client\\src\\components",
    "claude": { "estado": "pendiente|procesando|completado|fallido", "html": { "id", "nombre", "hora", "fecha", "timestamp", "url" }|null, "historial": [...] },
    "archivos": [{ "origen", "identidad": "client/src/components/app-test.log", "log", "estadoRevision", "motivoIncompleta", "erroresUnicos", "ocurrencias", "errores": [{ "patronId", "count", "lineasOcurrencia" }] }],
    "totales": { "archivos", "erroresUnicos", "ocurrencias" } }] }
```
Estado Claude por carpeta (`reportesClaude.js`):
- **Búsqueda recursiva** en `<auditoria>\<carpetaReplicada>\claude_response\` (`fs.readdir` recursivo propio con
  profundidad máxima configurable, p. ej. 5, sin seguir symlinks/junctions: `withFileTypes` + `lstat`), tolerando
  subcarpetas y múltiples corridas. Si `claude_response\` no existe → `pendiente` (no es error).
- Candidatos: `*.html` cuyo nombre cumple `^MEJORA_(.+)_(\d{6})_(\d{8})_(COMPLETA|INCOMPLETA|FALLIDA)(?:_(\d+))?\.html$`
  (M2 escribe `COMPLETA|INCOMPLETA`; `FALLIDA` se tolera por si aparece). Si `<RUTA>` no coincide con la esperada
  para la carpeta (mayúsculas, `_`, `RAIZ`) se lista en `historial` con `coincideCarpeta: false` pero no compite.
  HTML que no cumple la regex → ignorado con advertencia `HTML_NO_RECONOCIDO`.
- **Selección determinista del más reciente**, comparando en este orden: (1) timestamp de `<FECHA><HORA>` del nombre
  (validado; si es inválido el candidato cae al final), (2) `mtimeMs`, (3) sufijo `_n` numérico, (4) ruta relativa
  ordinal (desempate final, garantiza mismo resultado en cada llamada).
- Estado: `procesando` si la tarea activa es un análisis de esa auditoría+carpeta (prioridad) → `completado` si el
  seleccionado es `COMPLETA` → `fallido` si es `INCOMPLETA`/`FALLIDA` → `pendiente` si no hay candidatos.
  Ej.: `..._100000_..._INCOMPLETA.html` previo + `..._120000_..._COMPLETA.html` posterior → `completado`; al revés → `fallido`.
  `historial` lista todos ordenados con el mismo comparador.

Servir HTML: `idHtml` = ruta relativa a la auditoría (codificada en URL). Validaciones en orden:
1. decodificar una sola vez; rechazar (`400 RUTA_INVALIDA`) bytes nulos, `..` en cualquier segmento, rutas absolutas, `:`;
2. `baseClaude = path.resolve(auditoria, <carpetaReplicada>, 'claude_response')` y `objetivo = path.resolve(auditoria, idHtml)`;
   exigir `objetivo.toLowerCase().startsWith(baseClaude.toLowerCase() + path.sep)` (comparación sin mayúsculas en Windows);
3. repetir la comprobación con `fs.realpath` de ambos (bloquea junctions/symlinks que escapen) — si falla `404`;
4. nombre conforme a la regex MEJORA y `lstat().isFile()`; si no `404 REPORTE_NO_ENCONTRADO` → `200 text/html; charset=utf-8`
con `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:`
(el botón usa `onclick="window.print()"`), `X-Content-Type-Options: nosniff`, stream con `fs.createReadStream`.
El frontend lo "abre" con `window.open(url)`; el backend no lanza procesos del sistema.

### D. Dashboard
| Método | Ruta | Query | Respuesta |
|---|---|---|---|
| GET | `/proyectos/:proyecto/dashboard/catalogo` | — | `{ logs: [{ clave, ruta, carpeta, nombre, auditoriasConErrores, primeraVez, ultimaVez }], fechas: { anios[], meses[], dias[] }, rango: { desde, hasta } }` |
| GET | `/proyectos/:proyecto/dashboard` | `log=<clave>|todos` (def. `todos`), `periodo=historico|AAAA|AAAA-MM|AAAA-MM-DD` (def. `historico`) | ver abajo |

```json
{ "filtro": { "log": "todos", "periodo": { "tipo": "mes", "valor": "2026-03", "desde": "2026-03-01", "hasta": "2026-03-31" } },
  "serie": [{ "auditoria", "timestamp", "fecha", "estado", "erroresUnicos", "ocurrencias", "archivosConErrores", "presente", "porPatron": { "ERROR": 4 } }],
  "agregado": [{ "bucket": "2026-03-04", "auditorias", "ocurrencias", "erroresUnicos" }],
  "metricas": { "auditorias", "exitosas", "fallidas", "ocurrencias", "erroresUnicos", "promedioOcurrencias",
                "porPatron": [...], "porCarpeta": [...], "topLogs": [...], "revisionesIncompletas", "primera", "ultima", "tendencia" },
  "advertencias": [{ "auditoria", "code" }] }
```
Bucket del agregado: día→hora (`HH`), mes→día, año→mes, histórico→mes. `400 PERIODO_INVALIDO` (formato o fecha
inexistente), `404 LOG_NO_ENCONTRADO` si la clave no existe en el catálogo del proyecto (con período vacío → `serie: []`, `200`).
Lectura: `historico.js` recorre `Auditoria_*` del proyecto, lee cada `resumen_auditoria.json` (vía `leerAuditoria`)
y cachea por (ruta, `mtimeMs`) en memoria para no releer en cada petición.

## 4. Normalizaciones

### Identidad de log (`normalizacion/identidadLog.js`)
- `normalizarRutaRelativa(r)`: `segmentosRuta(r)` (acepta `\` y `/`, quita vacíos y `.`), rechaza `..` → une con `/`.
- `identidadDesdeOrigen(origen)` → `{ clave, ruta, carpeta, nombre }`: `ruta` = ruta normalizada con mayúsculas
  originales (`client/src/components/app-test.log`); `clave` = `ruta.toLowerCase()` (Windows no distingue
  mayúsculas). Fuente principal: `archivo.origen` del resumen → conserva extensión real, así `app.log` y
  `app.txt` siguen separados y `client/.../app-test.log` ≠ `server/workers/app-test.log`.
- `identidadDesdeLogReplicado(rutaLog)` (respaldo si falta `origen`): regex
  `^(.+)_(\d{6})_(\d{8})_revision_(exitosa|incompleta)(?:_(\d+))?\.log$` sobre el basename → base + carpeta;
  extensión desconocida → `.log`, se marca `inferida: true` (el sufijo `_txt` de colisión de M1 no se revierte, se documenta).
- Cada registro conserva `{ origen, logReplicado, auditoria }` como referencia al original.
- Casos borde: raíz (`carpeta: ''`), mezcla de separadores, separador final, mayúsculas distintas entre
  auditorías (misma clave), nombres con varios puntos (`app.2026.log`), logs rotados (`app.log.1` es otra identidad).

### Tiempo (`normalizacion/tiempo.js`)
- `parsearNombreAuditoria(nombre)` con la misma regex que M2 (`^Auditoria_(\d{6})_(\d{8})_(EXITOSA|FALLIDA|EN_CURSO)(?:_(\d+))?$`)
  → `{ hora, fecha, estado, sufijo }`; `null` si no coincide (carpeta ignorada con advertencia).
- `instanteAuditoria({ nombreCarpeta, resumen, entrada?, mtimeMs })` resuelve **de lo más específico a lo más
  general**, aceptando cada fuente solo si pasa validación (fecha real: día del mes, bisiestos, 0–23 h, 0–59 min/s;
  `31022026` → inválido; ISO no parseable → inválido); si una falla, cae a la siguiente y lo anota en `advertencias`:
  1. **`resumen_auditoria.json`**: (a1) marca temporal de la entrada/hallazgo si existe (`entrada.fechaHora`, campo
     opcional: M1 hoy no lo escribe, se tolera por compatibilidad futura sin exigirlo), luego (a2) `resumen.fechaHora`
     (ISO UTC, convertido a hora local), luego (a3) `resumen.hora` + `resumen.fecha`.
  2. **Nombre de carpeta** `Auditoria_<HHMMSS>_<DDMMAAAA>_<ESTADO>(_n)` vía `parsearNombreAuditoria`.
  3. **`mtime`** de la carpeta de auditoría (o de `resumen_auditoria.json` si existe) como respaldo final.
  Devuelve `{ fecha: 'AAAA-MM-DD', timestamp: 'AAAA-MM-DDTHH:mm:ss' (hora local, sin zona), anio, mes, dia, hora,
  fechaHoraUtc, fuente: 'resumen_entrada'|'resumen_fechaHora'|'resumen_horaFecha'|'nombre_carpeta'|'mtime', advertencias }`.
  Si (1) y (2) son válidas pero difieren en más de 1 minuto se usa (1) y se añade advertencia `FECHA_INCONSISTENTE`.
  Función pura: `mtimeMs` llega como argumento (el `stat` lo hace el llamador) para poder probarla sin disco.
  Orden estable de auditorías: `timestamp`, luego sufijo `_n`, luego nombre.
- `parsearPeriodo(q)` → `{ tipo: 'dia'|'mes'|'anio'|'historico', valor, desde, hasta }`; comparación por texto
  ISO (`fecha >= desde && fecha <= hasta`), **independiente de la fecha actual**.

### Semántica histórica (casos borde)
- Auditoría `EXITOSA` donde el log no aparece → punto `{ ocurrencias: 0, presente: false }` (limpio o inexistente; no distinguible).
- Auditoría `FALLIDA` donde no aparece → `ocurrencias: null` (desconocido), no cuenta como 0.
- `EN_CURSO` → excluida del histórico (o `enEjecucion` si es la tarea activa).
- Revisión `incompleta` → se incluye con `estadoRevision: 'incompleta'` y suma a `metricas.revisionesIncompletas`.
- `resumen_auditoria.json` ausente o corrupto → se omite con `advertencias: [{ auditoria, code: 'SIN_RESUMEN' }]`.

## 5. Orden de implementación
1. `docs/plan-modulo-3.md` (este plan adaptado al estilo de los planes 1–2) + sección `servidor` en la config.
2. `normalizacion/*` + pruebas unitarias.
3. `http/*` + `servidor.js` + `/salud`.
4. `configServicio` + rutas A.
5. `rutasSeguras`, `catalogo`, `reportesClaude`, `detalleAuditoria` + rutas C.
6. `gestorTareas` + rutas B.
7. `historico` + rutas D.
8. `iniciar.js`, script npm, sección "Módulo 3" en CLAUDE.md §6 (mismo estilo que la línea del Módulo 2).

## 6. Pruebas (`npm test`, `node:test`, sin red externa ni Claude real)
Helpers: reutilizar `engine/test/helpers.js` (`crearTmp`, `crearArbol`, `auditar`, `AHORA`, `hashArbol`); nuevo
`engine/test/api/apiHelpers.js` que levanta `crearServidor({...}).listen(0, '127.0.0.1')` y usa `fetch` nativo.
- **identidadLog.test.js**: `\`/`/` mixtos, raíz, mayúsculas, `client/.../app-test.log` vs `server/workers/app-test.log`
  distintos, misma clave en dos auditorías, respaldo por nombre replicado con sufijo `_2`, `..` rechazado.
- **tiempo.test.js**: nombre válido/sufijo/EN_CURSO, fechas imposibles, años bisiestos, períodos día/mes/año/histórico
  y límites (`2026-02-28` vs `2026-03-01`), formatos inválidos. **Prioridad de `instanteAuditoria`** (un caso por fila):
  entrada con fecha válida gana sobre todo (`fuente: resumen_entrada`); sin entrada → `resumen.fechaHora`; `fechaHora`
  corrupta → `resumen.hora/fecha`; resumen sin datos válidos → nombre de carpeta; nombre no reconocible o fecha imposible
  (`Auditoria_250000_31022026_EXITOSA`) → `mtime`; resumen y nombre discrepantes → usa resumen + `FECHA_INCONSISTENTE`.
- **config.test.js**: GET separa editable/soloLectura; PUT parcial conserva `claude` y `servidor` idénticos;
  regex inválida → 400 y archivo intacto (hash); clave `claude` → 400; extensiones add/del/duplicada/vacía;
  escritura atómica (sin `.tmp` residual); 409 durante una tarea.
- **tareas.test.js**: `runAuditFn`/`runAnalisisFn` lentos inyectados (promesa controlada) → segundo POST 409;
  estados ejecutando→completada/fallida; ejecutor Claude falso devolviendo `CLI_NO_ENCONTRADO` y `TIMEOUT` →
  `resultado.estado='INCOMPLETA'` con motivo; carpeta sin hallazgos → 422; ruta inexistente → 400.
- **auditorias.test.js** (integración real con M1 en tmp): auditoría real → listado proyectos/auditorías →
  detalle agrupado por carpeta (raíz y anidadas) → estados `pendiente`, luego `procesando` (tarea en vuelo),
  `completado`/`fallido` tras M2 con `fake-claude.mjs`/ejecutor falso; segundo análisis de la misma carpeta durante
  el primero → `409 TAREA_EN_CURSO`; análisis sobre `Auditoria_*_EN_CURSO` → `409 AUDITORIA_EN_CURSO`; la carpeta
  auditada y la auditoría quedan con el mismo `hashArbol` salvo el `claude_response\` nuevo.
- **reportes.test.js** (unitario sobre `reportesClaude.js` + integración del endpoint):
  - **Selección determinista**: `_INCOMPLETA.html` previo (100000) + `_COMPLETA.html` posterior (120000) → `completado`
    y se sirve el COMPLETA; orden inverso → `fallido`; mismo nombre de hora con sufijo `_2` → gana `_2`; misma hora y
    sufijo con distinto `mtime` (fijado con `fs.utimes`) → gana el `mtime` mayor; tolerancia de `_FALLIDA.html`;
    llamar dos veces devuelve el mismo resultado.
  - **Subcarpetas en `claude_response/`**: HTML en `claude_response\corrida_1\` y `claude_response\corrida_2\` se
    encuentran y compiten; HTML a mayor profundidad que el máximo se ignora; `claude_response\` inexistente → `pendiente`;
    HTML de otra carpeta (`<RUTA>` distinta) → `coincideCarpeta: false`, no se elige.
  - **Servicio seguro**: cabeceras CSP/`nosniff`; `..`, `%2e%2e`, `%5c..`, rutas absolutas, `C:`, byte nulo,
    HTML de la misma auditoría pero fuera de `claude_response`, extensión no HTML, junction/symlink dentro de
    `claude_response` apuntando fuera (si el SO lo permite; si no, `t.skip`) → 400/404.
- **dashboard.test.js**: fixtures de varias auditorías con relojes distintos (2025-12-31, 2026-02-02, 2026-03-04 ×2,
  una FALLIDA, una sin resumen) → catálogo, filtros día/mes/año/histórico, log concreto vs todos, puntos 0/null, buckets, métricas.
- **seguridad.test.js**: Host ajeno → 403; Origin no permitido → 403; Origin `http://localhost:5173` → cabecera
  `Access-Control-Allow-Origin` exacta + `Vary: Origin`; preflight `OPTIONS` → 204 con métodos/cabeceras; body > límite → 413;
  Content-Type no JSON en POST → 415; JSON inválido → 400; ruta desconocida → 404; método no permitido → 405 con `Allow`.
- **Invariantes**: `hashArbol` de la carpeta auditada y de las auditorías existentes igual antes/después de cada
  lectura (solo lectura); todas las pruebas M1/M2 existentes siguen pasando sin cambios.

## 7. Verificación end-to-end
1. `npm test` → todo verde (M1, M2 y M3).
2. `npm run servidor` → `curl http://127.0.0.1:4790/api/salud`.
3. Arrancar con `npm run servidor -- --salida <carpeta temporal>` (mismo flag `--salida` que `cli.js`; sin él se usa
   `outputBasePorDefecto()`), `POST /api/tareas/auditoria` sobre una carpeta de ejemplo y consultar
   `/api/tareas/actual` hasta `completada`.
4. `GET /api/proyectos/<p>/auditorias/<a>` → carpetas `pendiente`; `POST /api/tareas/analisis` → `procesando` → `completado`;
   abrir `/api/reportes/...` en el navegador y probar "Imprimir / Guardar como PDF".
5. `PUT /api/config` cambiando `maxLineasBloque` y añadiendo una extensión → verificar en el JSON que `claude.comando` sigue siendo `scripts\claude-wsl.cmd`.
6. `GET /api/proyectos/<p>/dashboard?periodo=2026-12&log=todos` y con una clave concreta.
