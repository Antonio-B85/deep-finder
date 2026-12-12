# Módulo 4 · Etapa A — Frontend React (Ejecución + Auditoría)

> Estado: **Etapa A implementada**: 78 pruebas Vitest y 18 E2E (Playwright + Edge, contra el servidor real del Módulo 3
> con Claude falso) pasan. `npm run verificar` en verde: build, sin externos, integridad y las 96 pruebas de M1–M3.
> Verificado a mano el 12/12/2026 con datos y Claude CLI reales (auditoría de sistemaLeyProteccion-TEST → Procesar
> `client\src\components` → `MEJORA_CLIENT_SRC_COMPONENTS_042437_12122026_COMPLETA.html` en 42 s → Abrir HTML).
> Etapa B (Dashboard y Configuración) pendiente. Reglas globales en
> [`CLAUDE.md`](../CLAUDE.md). Consume la API del [Módulo 3](plan-modulo-3.md) sin modificarla.

## Contexto
Los Módulos 1–3 ya funcionan: M1 audita, M2 analiza con Claude y M3 expone ambos por `node:http` en
`127.0.0.1:4790`, con 50 pruebas de API en verde. Falta la interfaz. La Etapa A entrega la barra lateral con 4
pestañas, **Ejecución** (solo M1) y **Auditoría** (M2 por carpeta) completas, y las pruebas de aceptación. Dashboard y
Configuración quedan como vistas provisionales para la Etapa B.
**Regla:** cero cambios en `engine/`, `config/`, `docs/` existentes, `package.json` raíz, pruebas actuales y
`MEJORA_*.html`. Todo lo nuevo va en `frontend/`, más un único archivo nuevo, `docs/plan-modulo-4.md`
(decisión tomada), que se escribe primero como exige CLAUDE.md §6.

## Hallazgos de la inspección (contrato real; condicionan el diseño)
Archivos revisados (solo lectura): `docs/plan-modulo-3.md`, `engine/src/api/servidor.js`, `iniciar.js`,
`http/{router,seguridad}.js`, `servicios/{tareas,gestorTareas,catalogo,detalleAuditoria,reportesClaude,configServicio}.js`,
`analysis/parseLogRevision.js`, `config/loadConfig.js`, `config/deep-finder.config.json`,
`engine/test/fixtures/{fake-claude.mjs,config-fake-claude.json}`, `engine/test/api/apiHelpers.js`,
`.claude/skills/matrix/SKILL.md`, `package.json` y `.gitignore`. Entorno: Node 20.19 y Edge instalado.

| Hecho | Consecuencia en el frontend |
|---|---|
| CORS solo admite `http://localhost:5173` y `http://127.0.0.1:5173`, y `servidor` no se puede editar | Vite en `127.0.0.1:5173` con `strictPort`, sin proxy. Base de la API en `VITE_API_BASE` (por defecto `http://127.0.0.1:4790`) |
| No hay streaming ni logs de progreso: la tarea solo da `estado`, `fase` (`escaneando`, `consultando_claude`, `terminada`), `transcurridoMs`, `resultado` y `error` | El mini terminal muestra líneas compuestas en el cliente a partir del sondeo, sin inventar salida del motor (ver §3) |
| No existe endpoint para explorar carpetas ni para abrir con el SO; los navegadores no entregan rutas absolutas | La lupa combina **rutas conocidas** (`rutaAplicativo` de auditorías previas) con el selector nativo, que solo da el **nombre** de la carpeta (ver §3) |
| Un único slot global de tareas: `409 TAREA_EN_CURSO` con `detalle.tareaActiva` | Mientras haya cualquier tarea, se deshabilitan `Auditar` y los demás `Procesar`, con un texto que lo explica |
| El detalle (`GET /proyectos/:p/auditorias/:a`) trae `carpetas[]` con `rutaRelativa`, `rutaNormalizada`, `claude.estado` (`pendiente`, `procesando`, `completado`, `fallido`), `claude.html.url`, `archivos[]` y `totales`. La auditoría trae `timestamp` local `AAAA-MM-DDTHH:mm:ss` | Las tarjetas se construyen de ahí. FECHA HORA = `auditoria.timestamp` formateado como `DD/MM/AAAA HH:mm:ss`, solo con texto, sin `Date` ni zona horaria |
| `GET …/bloques?log=<origen>` devuelve `errores[{n, patronId, count, lineasOcurrencia, masOcurrencias, bloque[{numero, texto, disparadora}], truncado}]` leídos del `.log` replicado | El detalle real se carga al desplegar cada archivo |
| El HTML se sirve en `/api/reportes/...` (con CSP); el propio plan de M3 dice "el frontend lo abre con `window.open(url)`" | `Abrir HTML` = `window.open(API_BASE + html.url, '_blank', 'noopener')`: una pestaña nueva del navegador, sin iframe ni modal |
| `iniciar.js` acepta `--salida`, `--config` y `--puerto`, pero no un ejecutor falso. La configuración se lee al iniciar cada tarea | Las pruebas E2E levantan el servidor real con una configuración temporal cuyo `claude.comando` apunta a `fake-claude.mjs`. Su modo (`ok`, `codigo-2`, `colgado`) se cambia reescribiendo ese JSON temporal entre pruebas |
| `npm test` en la raíz = `node --test`, que recorre `**/*.test.js` y `**/test/**` (fuera de `node_modules`) | En `frontend/` no habrá ningún `*.test.js` ni carpeta `test/`. Las pruebas usan `*.spec.js(x)` (Vitest en `src/`, Playwright en `e2e/`) |

## 1. Estructura nueva
```
docs/plan-modulo-4.md                 ← este plan adaptado (primer entregable)
frontend/
  package.json  vite.config.js  vitest.setup.js  playwright.config.js  index.html (lang="es")  .gitignore
  src/
    main.jsx  App.jsx                 navegación por estado (sin router), 4 pestañas
    config.js                         API_BASE, INTERVALO_SONDEO_AUDITORIA_MS=1000, INTERVALO_SONDEO_ANALISIS_MS=2500,
                                      FALLOS_SONDEO_PERMITIDOS=3, CONCURRENCIA_DETALLES=4 (sin valores mágicos)
    estilos/ fuentes.css (@fontsource/space-mono 400/700) tokens.css (tokens matrix + estados) base.css
    api/ cliente.js      fetchJson → ApiError{status, code, mensaje, detalle}; Content-Type JSON en POST
         lectura.js      salud, proyectos, auditorías, detalle, bloques, tareaActual, obtenerTarea
         ejecucion.js    iniciarAuditoria (solo POST /tareas/auditoria)
         analisis.js     iniciarAnalisis (POST /tareas/analisis), urlAbsolutaReporte
    hooks/ useSondeoTarea.js          sondea GET /tareas/:id hasta completada|fallida; se limpia al desmontar
    estado/ ejecucionContexto.jsx     reducer de Ejecución subido a App (la tarea sigue si se cambia de pestaña)
    componentes/ BarraLateral Panel Boton Insignia MiniTerminal IconoLupa EstadoVacio
    vistas/ejecucion/   VistaEjecucion BarraRuta SelectorCarpeta ResultadoEjecucion lineasTerminal.js
            auditoria/  VistaAuditoria SelectorProyecto FiltroAuditoria TarjetaCarpeta ListaArchivos BloquesLog
                        agrupacion.js estadosCarpeta.js
            pendiente/  VistaPendiente (Dashboard y Configuración, "Disponible en la Etapa B")
    utilidades/ formato.js            fechaHora(), rutaVisible('' → "(raíz)"), nombreArchivo()
  e2e/ global-setup.js global-teardown.js apoyo.js contrato.spec.js ejecucion.spec.js auditoria.spec.js regresion.spec.js
  scripts/ verificar-integridad.mjs verificar-sin-externos.mjs
```
**Dependencias** (las justifico en `docs/plan-modulo-4.md`; solo se descargan en `npm install`, nunca en ejecución):
`react`, `react-dom`, `@fontsource/space-mono` (licencia OFL; Vite copia los `.woff2` al build). De desarrollo:
`vite`, `@vitejs/plugin-react`, `vitest`, `jsdom`, `@testing-library/react`, `@testing-library/user-event`,
`@testing-library/jest-dom` y `@playwright/test` con `channel: 'msedge'`, sin `playwright install`.
**Scripts:** `dev` / `preview` (`--host 127.0.0.1 --port 5173 --strictPort`), `build`, `test` (Vitest),
`test:e2e` (Playwright), y `verificar`, que encadena test, build, sin-externos sobre `dist`, integridad y
`npm --prefix .. test`.
Ya ignorados en la raíz: `node_modules/` y `dist`. `frontend/.gitignore` añade `test-results/` y `playwright-report/`.

## 2. Estética (skill matrix)
- `tokens.css` copia los tokens de la skill tal cual. Todo con `--font-mono`, bordes de 1px y radio de 2px (0 en el
  terminal), sin sombras ni degradados. Cada control define focus-visible, hover, active, disabled y loading.
- **Colores de estado centralizados en un solo punto.** Lo pides de forma explícita, aunque choca con la regla "un
  solo acento". Los hexadecimales viven **solo** en `src/estilos/tokens.css`:
  `--estado-pendiente: #5FD4E0` (cian), `--estado-proceso: #EAB308` (amarillo), `--estado-completado: var(--success)`
  y `--estado-fallido: #F87171`. El rojo es un tono más claro que `--danger`, porque `#DC2626` sobre `#0B0C14` no
  llega a AA en texto pequeño. `src/vistas/auditoria/estadosCarpeta.js` es el **único mapa compartido**
  `{ pendiente: { etiqueta: 'No procesado', clase: 'estado--pendiente' }, procesando: {…'En proceso'}, completado: {…}, fallido: {…} }`.
  Cada clase `estado--*` define una variable local `--color-estado: var(--estado-…)`, que se aplica solo al texto y
  borde de la insignia y a una franja de 2px en el borde izquierdo de la tarjeta, nunca al fondo. Los mensajes
  `Auditoría Exitosa` y `Auditoría Fallida` de Ejecución reutilizan las mismas variables. Ajustar un tono = cambiar
  una línea. `verificar-sin-externos.mjs` también falla si aparece un `#rrggbb` fuera de `tokens.css`.
- La skill desaconseja "Aceptar" a secas, pero lo exiges literalmente: se mantiene, con `aria-label="Aceptar y cerrar el resultado"`.
- Barra lateral: la pestaña activa lleva verde y además una barra de 2px a la izquierda y fondo `--accent-soft`.

## 3. Pestaña Ejecución (solo M1; nunca Claude)
**Aislamiento:** `vistas/ejecucion/**` solo importa `api/lectura.js` y `api/ejecucion.js`. Ninguno contiene
`/tareas/analisis` ni `/sistema/claude`. Lo comprueban pruebas estáticas y de red (§6).

**Máquina de estados** (en `ejecucionContexto`): `inactivo → ejecutando → exitosa | fallida → inactivo`.
- **Barra de ruta:** `<label>Ruta del proyecto</label>` y un input editable (fondo `--surface-inset`). Acepta que se
  escriba o pegue **cualquier** ruta: con espacios, con `\` o `/`, o carpetas que todavía no están en las rutas
  conocidas. Solo se recortan los espacios de los extremos y las comillas que envuelven la ruta al pegarla. **El único
  bloqueo es que esté vacía**, porque el backend exige `rutaAplicativo`: `Auditar` está habilitado siempre que haya
  una cadena no vacía, aunque la ruta no figure en `rutaAplicativo` o aún no exista en disco. El frontend no comprueba
  si la carpeta existe. Si la ruta no coincide con las conocidas o tiene un formato atípico (p. ej. relativa), aparece
  solo una **pista informativa** junto al campo: "Esta ruta no figura entre las auditadas; se enviará tal cual al
  servidor". Esa pista ni bloquea ni altera el texto. La validación real la hace el Módulo 3: si responde
  `400 RUTA_INVALIDA` (no existe, no es carpeta, es relativa…), se muestra el flujo estándar `Auditoría Fallida` +
  `Por favor vuelva a intentarlo` + `Aceptar`, con el mensaje del servidor en el terminal. **La barra conserva la
  ruta exacta** tras el fallo y tras `Aceptar`: si después se crea la carpeta y se vuelve a pulsar `Auditar`, se
  envía la misma cadena. La única limpieza se aplica en el envío, en una copia y no en el campo: espacios de los
  extremos y comillas que envuelven la ruta al pegarla.
- **Lupa** (botón con SVG en línea, `aria-label="Buscar carpeta"`): abre un panel con:
  1. **Rutas conocidas:** `rutaAplicativo` distintos, sacados de `GET /proyectos` y de `GET /proyectos/:p/auditorias`
     (primera auditoría con ruta). Un clic copia la ruta exacta a la barra.
  2. **"Elegir carpeta en el equipo…":** `window.showDirectoryPicker()` en Edge/Chrome; si no existe, un `<input type="file" webkitdirectory>`.
     Solo se usa el nombre (`handle.name` o el primer segmento de `webkitRelativePath`) y nunca se leen archivos.
     **Primero** se busca el nombre (sin distinguir mayúsculas) en las rutas completas conocidas que expone el backend
     (`rutaAplicativo` de las auditorías previas en `/proyectos` y `/auditorias`), comparándolo con su último segmento.
     Si coincide, **se autocompleta** la barra con la ruta completa (si coinciden varias, se ofrecen todas para elegir).
     Si no coincide, **se conserva** el valor anterior de la barra (o se escribe el nombre si estaba vacía), sin borrar
     nada ni bloquear `Auditar`, y aparece un aviso informativo: "El navegador solo entregó el nombre de la carpeta
     («nombre»). Completa o verifica la ruta absoluta en disco si el servidor la requiere". Si había texto previo, se
     ofrece además el botón `Usar «nombre»`. Lo que haya en la barra es exactamente lo que se envía al Módulo 3.
     Nota: las rutas conocidas nunca estarán dentro de `C:\Deep Finder`, porque el Módulo 3 rechaza auditar su
     carpeta de salida. Por eso la aplicación real se audita desde su ubicación original.
- **Auditar:** al hacer clic se despacha `INICIAR` de forma síncrona, antes de cualquier `await`, y se protege con
  un `useRef` contra el doble clic. Barra, lupa y `Auditar` quedan `disabled` de inmediato. Después:
  `POST /tareas/auditoria {rutaAplicativo}` → `202` → `useSondeoTarea(id)`.
- **Mini terminal** (`MiniTerminal`, `<pre role="log" aria-live="polite">`, `--surface-inset`, radio 0): visible en
  cualquier estado salvo `inactivo`. Líneas, todas con hora local `[HH:mm:ss]`:
  `> auditar "C:\…"` · `Tarea 3f2a… aceptada (Módulo 1)` · `Fase: escaneando` · una línea de progreso que se
  actualiza en su sitio (`Escaneando archivos… 4,2 s`) · `Tarea completada en 6,1 s` ·
  `Resultado: EXITOSA · proyecto X · Auditoria_…` · `Archivos con errores N · errores únicos N · ocurrencias N ·
  advertencias N`, o bien `Error <code>: <mensaje>`. Las líneas se generan en `lineasTerminal.js`, una función pura
  que se prueba por separado.
- **Fin exitoso** (`completada` y `resultado.estado === 'EXITOSA'`): `Auditoría Exitosa` en verde (`role="status"`)
  y el botón `Ir a Auditoría`. Ese botón, o cambiar de pestaña desde la barra lateral, despacha `OCULTAR` → `inactivo`,
  y la pestaña Auditoría se abre con el proyecto `resultado.proyecto` preseleccionado.
- **Fin fallido:** cubre `400 RUTA_INVALIDA`, `409 TAREA_EN_CURSO` (con el tipo de la tarea activa), tarea
  `fallida`, o `completada` con `resultado.estado === 'FALLIDA'`. Muestra `Auditoría Fallida` en rojo, debajo
  `Por favor vuelva a intentarlo` y debajo `Aceptar`, que despacha `OCULTAR`. El motivo (`code` y `mensaje`) queda en
  el terminal. Cambiar de pestaña no lo oculta: solo `Aceptar`.
- **Reenganche:** al montar App se consulta `GET /tareas/actual`. Si hay una auditoría en curso (p. ej. tras recargar
  la página), se pasa a `ejecutando` y se sondea. Si hay un análisis en curso, `Auditar` se deshabilita con el aviso
  "Hay un análisis en curso en Auditoría".

## 4. Pestaña Auditoría (M2 por carpeta) — "todas las auditorías" (decisión tomada)
- **Selector de proyecto** (`GET /proyectos`, por defecto el que llega de Ejecución, o el primero) y un **filtro de
  auditoría** ("Todas", que es el valor por defecto, o una concreta). Botón `Actualizar`.
- **Carga:** `GET /proyectos/:p/auditorias`, descartando `EN_CURSO` y `!resumenDisponible`. Después, el detalle de
  cada una con concurrencia `CONCURRENCIA_DETALLES`. Mientras carga se muestra un esqueleto.
- **`agrupacion.js`** (función pura): una tarjeta por cada par (auditoría, carpeta), con clave `auditoria|rutaNormalizada`.
  **Orden documentado y estable entre recargas:**
  1. `auditoria.timestamp` (normalizado por M3, `AAAA-MM-DDTHH:mm:ss`) **descendente**, de más reciente a más antigua.
     Se compara como texto, que equivale al orden cronológico. Las auditorías sin `timestamp` van al final.
  2. A igual fecha y hora: **nombre del archivo `.log`** en orden alfabético ascendente. Cada tarjeta agrupa varios
     logs, así que la clave es el menor nombre de archivo original de la carpeta (el último segmento de `origen`, p. ej.
     `app.log`; si falta `origen`, el nombre del `log` replicado).
  3. Si sigue el empate: `rutaNormalizada` alfabética ascendente. La raíz (`''` → "(raíz)") va primero.
  4. Desempate final determinista: nombre o ID de la auditoría (`Auditoria_…`) **descendente**, con el sufijo `_n`
     numérico (`_3` antes que `_2` antes que sin sufijo).
  Todos los textos se comparan en minúsculas y por puntos de código (sin `localeCompare`), para que el orden no
  dependa del idioma del navegador ni cambie entre recargas.
  El mismo criterio se escribe en `docs/plan-modulo-4.md`.
- **Tarjeta colapsable** (`<details>`/botón con `aria-expanded`). Título `Auditoría de Hallazgos` en la vista.
  Cabecera: ruta (`client\src\components` o `(raíz)`); debajo, `FECHA HORA 12/12/2026 14:30:05` (12px, tono
  atenuado) y el nombre de la auditoría; recuentos `N archivos .log · N errores únicos · N ocurrencias`; insignia de
  estado; botones `Procesar` y `Abrir HTML`.
- **Contenido:** un elemento por archivo, con el nombre del `.log` replicado (p. ej. `prueba_191340_10122026_revision_exitosa.log`),
  el origen atenuado, `estadoRevision` y los errores. Al desplegar un archivo, `GET …/bloques?log=<origen>` (en caché
  por clave) muestra `[#n] patrón: ERROR | count: 3 | líneas: 12, 40, 88…` y el bloque en `<pre>`, con la línea
  disparadora marcada en verde y un indicador de truncado.
- **Estados** (`estadosCarpeta.js`): `pendiente` → **No procesado** (cian, `Abrir HTML` deshabilitado);
  `procesando` → **En proceso** (amarillo, ambos botones bloqueados); `completado` → **Completado** (verde, `Abrir HTML`
  habilitado); `fallido` → **Fallido** (rojo, con el motivo, p. ej. `CLI_NO_ENCONTRADO` o `TIMEOUT`, en texto).
- **Procesar:** pasa a `procesando` en el cliente al instante → `POST /tareas/analisis {proyecto, auditoria, carpeta: rutaRelativa}` →
  sondeo → al terminar se vuelve a pedir el detalle de esa auditoría, y el estado definitivo es el que da el backend.
- **Espera larga sin timeout en el cliente:** no hay límite de tiempo en el cliente mientras el backend diga
  `ejecutando`; el único límite es `claude.timeoutSegundos` (300 s), que aplica el Módulo 2. El sondeo usa
  `INTERVALO_SONDEO_ANALISIS_MS = 2500` (Ejecución usa `INTERVALO_SONDEO_AUDITORIA_MS = 1000`, ambos en `config.js`).
  Cada consulta es un `fetch` sin `AbortSignal.timeout`; solo se cancela al desmontar el componente, y entonces se
  reengancha con `GET /tareas/actual`.
- **Indicador En proceso:** insignia amarilla con un indicador animado (si `prefers-reduced-motion`, un texto
  estático "●") y el tiempo transcurrido en `mm:ss`. Ese tiempo sale de `tarea.transcurridoMs` del backend en cada
  sondeo y se interpola cada segundo en el cliente: `En proceso · 01:42`.
- **Cuándo pasa a Fallido (rojo):** solo si (a) la tarea termina `fallida`, (b) termina `completada` con
  `resultado.estado = 'INCOMPLETA'` (se muestra `resultado.motivo`, p. ej. `TIMEOUT` o `CLI_NO_ENCONTRADO`), (c) hay un
  fallo real de API (`5xx`), o (d) un fallo real de conexión: **3 sondeos seguidos fallidos** (unos 7,5 s) → código
  `SIN_CONEXION`. Un fallo aislado no cambia el estado. En `Fallido`, `Procesar` sigue habilitado para reintentar.
  Si el backend sigue vivo, `Actualizar` o la siguiente carga del detalle recuperan el estado real.
- Respuestas `409 TAREA_EN_CURSO`, `409 AUDITORIA_EN_CURSO`, `422 CARPETA_SIN_HALLAZGOS` y `404` al lanzar: no son
  un fallo del análisis, así que muestran una alerta en la tarjeta y la devuelven a su estado anterior. Al montar, si
  `GET /tareas/actual` es un análisis, se sondea (el detalle ya lo marca como `procesando`).
- **Abrir HTML:** `window.open(API_BASE + carpeta.claude.html.url, '_blank', 'noopener')`. Sin visor interno.

## 5. Dashboard y Configuración
`VistaPendiente`: panel matrix con el título de la pestaña, "Disponible en la Etapa B" y una frase. No hace
peticiones a la API.

## 6. Pruebas de aceptación
### 6.1 Unitarias y de componentes (Vitest + jsdom, `fetch` y `window.open` simulados, temporizadores falsos)
- `cliente.spec.js`: error `{error:{code,mensaje,detalle}}` → `ApiError`; red caída → `code: 'SIN_CONEXION'` con un mensaje en español.
- `formato.spec.js` (incluye `mm:ss`), `lineasTerminal.spec.js`, `estadosCarpeta.spec.js`.
- `agrupacion.spec.js`, un caso por regla: varias auditorías → de más reciente a más antigua; misma fecha y hora →
  por nombre de `.log` ascendente (`api.log` antes que `app.log`); mismo nombre de `.log` → por `rutaNormalizada`
  ascendente (raíz primero); empate exacto → auditoría descendente (`_3` > `_2` > sin sufijo); mayúsculas ignoradas;
  `timestamp` nulo al final; barajar la entrada da siempre el mismo resultado.
- `SelectorCarpeta.spec.jsx`: nombre que coincide con una ruta conocida → autocompleta; varias coincidencias → lista
  para elegir; sin coincidencia → valor previo conservado + aviso en español + `Auditar` habilitado.
- `useSondeoTarea.spec.js` (temporizadores falsos): una tarea `ejecutando` durante 10 minutos simulados sigue
  sondeándose cada 2,5 s sin pasar a fallo; 1–2 fallos de red seguidos y luego una respuesta correcta → sigue en proceso;
  3 seguidos → `SIN_CONEXION`; `5xx` → fallo; al desmontar se detiene.
- `VistaEjecucion.spec.jsx`: bloqueo inmediato y doble clic → un solo POST; aparece el terminal; fin exitoso → texto
  verde + `Ir a Auditoría`, que navega y oculta el terminal; cambiar de pestaña también lo oculta; variantes de
  fallo → rojo + `Por favor vuelva a intentarlo` + `Aceptar`, que lo oculta; reenganche; lupa con rutas conocidas y
  selector nativo (coincide o no). **Ruta libre:** una ruta con espacios que no está en las conocidas
  (`D:\Mis Apps\nueva carpeta`) se envía tal cual; una ruta relativa muestra la pista y aun así se envía; el selector
  con la barra ya escrita no la sobrescribe; con la barra vacía, `Auditar` queda deshabilitado. **Carpeta creada
  después:** primer intento → `400 RUTA_INVALIDA` → flujo Fallida → `Aceptar` → la barra mantiene la cadena idéntica
  → segundo intento → el POST lleva exactamente la misma `rutaAplicativo` y termina en Exitosa.
- `coloresEstado.spec.js` (estático): ningún `.jsx`/`.css` fuera de `tokens.css` contiene hexadecimales; cada estado
  de `estadosCarpeta.js` tiene su clase y su variable en `tokens.css`.
- En `VistaEjecucion.spec.jsx`, **espía de `fetch`: ninguna llamada a `/tareas/analisis` ni a `/sistema/claude`.**
- `aislamientoEjecucion.spec.js` (estático): ningún archivo de `vistas/ejecucion/**` importa `api/analisis` ni
  contiene `analisis` o `claude`.
- `VistaAuditoria.spec.jsx`: selector, orden, FECHA HORA, archivos, carga diferida de bloques, Procesar con
  `pendiente → procesando → completado`, indicador activo con `mm:ss` que avanza mientras está `En proceso`,
  `Abrir HTML` deshabilitado salvo en `completado`, URL de `window.open`, INCOMPLETA → Fallido + motivo con
  `Procesar` habilitado (el reintento lanza un POST nuevo), 409 y 422 → alerta sin pasar a Fallido.
- `App.spec.jsx`: 4 pestañas, indicador de pestaña activa y vistas provisionales.
- `textos.spec.js`: `lang="es"` y una lista de palabras inglesas prohibidas en el texto JSX (`Loading`, `Submit`,
  `Cancel`, `Error:`, `Open`, `Process`, `Retry`…).

### 6.2 E2E contra el servidor real (Playwright + Edge, `workers: 1`, serie)
`global-setup.js` crea un tmp con:
- una aplicación de prueba `app-e2e` (`server.log` en la raíz, `client\src\components\app.log`, `server\routes\api.log`
  con líneas `ERROR`/`Exception` conocidas, y un log limpio);
- `config.json` = `{ claude: { comando: process.execPath, argumentosPrevios: [<ruta abs>/fake-claude.mjs, '--modo', 'ok'], timeoutSegundos: 30 } }`.

Arranca `node engine/src/api/iniciar.js --salida <tmp>/salida --config <tmp>/config.json --puerto 4791` desde la raíz
(el servidor real sin modificar, nunca `C:\Deep Finder` ni el Claude real). `webServer` levanta Vite en 5173 con
`VITE_API_BASE=http://127.0.0.1:4791`. `apoyo.js` ofrece `modoClaude(modo, timeout)`, que reescribe el JSON temporal.
Un listener `page.on('request')` registra todas las peticiones.
1. **`contrato.spec.js`** (fixture `request`): `/salud`; `POST /tareas/auditoria` → `202` → sondeo hasta
   `completada`; `/proyectos`, `/auditorias` y el detalle tienen todas las claves que usa la UI; `/bloques`; ruta
   inexistente → `400 RUTA_INVALIDA`; con `modoClaude('colgado', 3)`: `POST /tareas/analisis` → `202`, un segundo
   POST → `409 TAREA_EN_CURSO` con `detalle.tareaActiva`, y al final `INCOMPLETA` con motivo `TIMEOUT`; carpeta sin
   hallazgos → `422 CARPETA_SIN_HALLAZGOS`; `modoClaude('codigo-2')` → `INCOMPLETA` con motivo `CODIGO_SALIDA_2`;
   `/reportes/...` → `200 text/html` con CSP.
2. **`ejecucion.spec.js`:** pegar la ruta de `app-e2e` (en una carpeta tmp con un espacio en el nombre, que no está
   en las conocidas) → `Auditar` → los tres controles `disabled` y el terminal visible →
   `Auditoría Exitosa` con el color verde calculado → `Ir a Auditoría` → pestaña activa Auditoría; al volver a
   Ejecución el terminal está oculto. Ruta inexistente → `Auditoría Fallida` en rojo + `Por favor vuelva a intentarlo`
   → `Aceptar` → terminal oculto y la ruta intacta en la barra → se crea esa carpeta en disco (con un log) → `Auditar`
   otra vez sin tocar la barra → `Auditoría Exitosa`. La lupa lista la ruta conocida y al pulsarla rellena la barra. **Afirmación final:
   cero peticiones a `/tareas/analisis` o `/sistema/claude` en todo el archivo.**
3. **`auditoria.spec.js`** (flujo completo): dos auditorías separadas por más de 1 s, con un log nuevo añadido entre
   ellas → en la UI, tarjetas en orden de más reciente a más antigua y, dentro de cada corrida, según el desempate
   documentado (nombre de `.log`, luego ruta, luego auditoría); el orden coincide con el que calcula la propia prueba a
   partir de la API y es idéntico tras `page.reload()`; FECHA HORA igual al `timestamp` de la API;
   desplegar → el nombre `…_revision_exitosa.log`, los recuentos y `[#1] patrón: ERROR | count: …` con el texto real
   de la línea del fixture. `Procesar` en `client\src\components` → insignia `En proceso` (amarillo) → `Completado`
   (verde) → existe en disco `…\client\src\components\claude_response\MEJORA_CLIENT_SRC_COMPONENTS_\d{6}_\d{8}_COMPLETA(_\d+)?\.html`
   → `Abrir HTML` → `context.waitForEvent('page')`: la nueva pestaña carga `/api/reportes/...` con `200` y contiene
   "Imprimir / Guardar como PDF" y "Resumen ejecutivo". Con `modoClaude('codigo-2')` y `Procesar` en `server\routes`
   → `Fallido` en rojo con el motivo, `Abrir HTML` deshabilitado y `Procesar` habilitado; reintentar con
   `modoClaude('ok')` → `Completado`. Con `colgado` y timeout de 8 s: la tarjeta sigue en `En proceso` y el contador
   avanza (se lee dos veces, más de 3 s seguidos) sin pasar a Fallido antes de que el backend termine; los demás
   `Procesar` aparecen deshabilitados; al final, `Fallido` con motivo `TIMEOUT`.
   **Timeouts de Playwright para Procesar:** `test.setTimeout(240_000)` en los tests de análisis; las afirmaciones
   de espera (`toHaveText('Completado')`, archivo MEJORA en disco con `expect.poll`, `Abrir HTML` habilitado) usan
   `{ timeout: 180_000 }`. Así sirven también contra el Claude real si se apunta la suite a él a mano.
   `timeout` global de 60 s para el resto.
4. **`regresion.spec.js`:** todas las peticiones registradas van a `127.0.0.1` o `localhost`; la fuente se sirve
   desde `/assets` o `/node_modules` locales; están las 4 pestañas y las vistas provisionales.

### 6.3 Integridad (`npm run verificar`)
- `verificar-sin-externos.mjs`: recorre `frontend/src`, `index.html` y `dist/` en busca de `https?://` que no sean
  `127.0.0.1` o `localhost`, `fonts.googleapis`, `cdn` o `@import url(http`. El de XML de los SVG va en una lista de excepciones.
- `verificar-integridad.mjs`: `git status --porcelain -- engine config docs package.json package-lock.json` debe
  devolver solo `?? docs/plan-modulo-4.md`, y no puede haber `MEJORA_*.html` modificados en el repositorio. La
  modificación previa de `CLAUDE.md` que ya hiciste no se toca ni se evalúa.
- `npm --prefix .. test` → las 96 pruebas existentes en verde y sin recoger nada de `frontend/`.

## 7. Orden de implementación
1. `docs/plan-modulo-4.md`. 2. Andamiaje de `frontend/` (Vite, tokens, fuente, App con barra lateral y vistas
provisionales). 3. Capa `api/` y `useSondeoTarea`, con sus pruebas. 4. Ejecución y sus pruebas. 5. Auditoría y sus
pruebas. 6. E2E (setup y 4 specs). 7. Scripts de integridad y `verificar`. 8. Ejecución completa del plan de pruebas.
El módulo solo se da por terminado cuando todo pasa.

## 8. Verificación end-to-end
1. `cd frontend && npm install` (descarga única de npm; antes pediré tu visto bueno) → `npm test` → `npm run test:e2e`.
2. `npm run verificar` → Vitest, build, sin externos, integridad y `npm test` de la raíz, todo en verde.
3. Manual con datos reales: `npm run servidor` (raíz) y `npm --prefix frontend run dev`; abrir `http://127.0.0.1:5173`
   en el navegador integrado; auditar `C:\Deep Finder\sistemaLeyProteccion-TEST`… Ojo: M3 rechaza auditar dentro de
   `C:\Deep Finder` (es la carpeta de salida), así que usaremos la carpeta real del aplicativo que me indiques.
   Después, Auditoría → Procesar una carpeta con el Claude real (único paso que lo invoca, solo si lo autorizas) →
   Abrir HTML → "Imprimir / Guardar como PDF".
4. `git status` final: solo `frontend/**` y `docs/plan-modulo-4.md` nuevos.
