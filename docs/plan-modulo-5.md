# Módulo 5 — Servidor unificado, lanzador manual y autodiagnóstico

## Contexto
Hoy Deep Finder necesita dos procesos: la API (`npm run servidor`, 4790) y Vite (5173). El Módulo 5 lo deja en **una sola URL,
`http://127.0.0.1:4790`**, arrancada a mano con doble clic, con cierre limpio y un diagnóstico que avise al mover el proyecto
a otro PC. Sin Docker, sin inicio automático, sin dependencias nuevas y sin cambiar el contrato de `/api`.

> Estado: **implementado**. Raíz 140, Vitest 141 y E2E 33 + 3, todas aprobadas y sin omitidas; `verificar` en verde.
> Comprobado además con consolas reales y sin tarea en curso: `Ctrl+C` y el cierre de la ventana terminan el servidor.
> Análisis con el Claude real desde el servidor unificado: probado por el usuario, sin errores.

## Hallazgos que condicionan el diseño
1. **El build lleva fija la URL `http://127.0.0.1:4790`** (`frontend/src/config.js:4`). Servido en 4792 llamaría a 4790: hay que
   usar el mismo origen en producción. Es el único cambio funcional del frontend.
2. **Un cierre forzado puede dejar huérfano a Claude.** El hijo se lanza con `windowsHide` (consola propia), así que no recibe el
   Ctrl+C ni el cierre de la ventana. `crearServidor` ya acepta `ejecutorClaude` y `ejecutarClaude` ya acepta `spawnFn`:
   se pueden registrar los hijos **sin tocar el Módulo 2**.
3. **Al cerrar la ventana, Windows da unos segundos** (Node recibe `SIGHUP`) y mata el proceso. Ahí no se puede esperar a una tarea larga.
4. **`verificar-integridad.mjs` rechaza cualquier cambio sin commit en `engine/` o `package.json`**, y tras el commit ya no comprueba nada.
5. `claude.comando` es una ruta absoluta de este PC y `claude-wsl.cmd` fija `/home/kmkz/...`: son los dos puntos que fallan al mover el proyecto.
6. `frontend/dist` está en `.gitignore`: falta tras clonar y puede quedar desactualizado tras un `git pull`.
7. La app cambia de pestaña por estado, sin rutas de URL: no hace falta devolver `index.html` para rutas desconocidas.

## 1. Servidor unificado

**Nuevo `engine/src/api/http/estaticos.js`**; **cambio en `engine/src/api/servidor.js`**: nueva dependencia inyectable
`rutaFrontend` (por defecto `<repo>/frontend/dist`).

Orden de decisión, después de `comprobarHost`, CORS, `OPTIONS` y `segmentosDeRuta` (sin cambios):

| Petición | Respuesta |
|---|---|
| Primer segmento decodificado = `api` | Router actual, idéntico: 404/405 JSON, CSP de reportes |
| Otra ruta, método distinto de GET/HEAD | 404 JSON `RUTA_NO_EXISTE`, como hoy |
| `/` o `/index.html` | `index.html`; si falta, **503** con una página en español que indica cómo compilar |
| Archivo existente del build | 200 con su tipo |
| Cualquier otra | 404 JSON `RUTA_NO_EXISTE` |

- **Path traversal, tres barreras:** cada segmento debe cumplir `^[A-Za-z0-9_-][A-Za-z0-9._-]*$` (descarta `..`, `\`, `:`, nulos y
  separadores codificados); extensión en lista blanca (`html js css woff2 woff svg png ico json`); y `realpath` dentro de `dist`,
  reutilizando `dentroDe()` de `servicios/rutasSeguras.js`.
- **Cabeceras:** `nosniff`, `Referrer-Policy: no-referrer`, `index.html` con `no-cache` y `/assets/*` con caché inmutable (nombres con hash).
  CSP propia de la app, limitada a `'self'` (con `data:` en fuentes e imágenes): el navegador bloquea cualquier petición externa.
- `dist` se consulta en cada petición: al compilar no hace falta reiniciar.

**Frontend:** en `config.js`, `API_BASE` pasa a ser `VITE_API_BASE` → `''` en producción → `http://127.0.0.1:4790` en desarrollo.
En `cliente.js` se ajusta el mensaje de "sin conexión" para mostrar el origen real. `vite preview` recibe un proxy de `/api` a 4790 para
seguir funcionando. `npm run dev` no cambia.

## 2. Arranque y cierre

**Nuevo `engine/src/api/arranque.js`**, compartido por `iniciar.js` y el lanzador:
- `arrancarServidor({ outputBase, rutaConfig, puerto, rutaFrontend })`: lee la configuración, crea el servidor y escucha solo en `127.0.0.1`.
- `instalarCierre(servidor, { proceso, salir })`, con dependencias inyectables para probarlo:

| Evento | Sin tarea | Con tarea |
|---|---|---|
| Primer `SIGINT` (`Ctrl+C`) o `SIGTERM` | Cierra conexiones y servidor, código 0 | Avisa, espera `gestor.esperarActiva()` **sin tocar a los hijos** y cierra con código 0 |
| `SIGINT` con el cierre ya iniciado | Sale con 130 | Termina los hijos pendientes y sale con 130 |
| Cierre de ventana (`SIGHUP`) | Cierra y sale | Termina los hijos pendientes y sale; la auditoría queda `EN_CURSO` (ya se muestra como interrumpida) |

Un `SIGTERM` repetido no fuerza nada: solo fuerzan `SIGINT` durante el cierre y `SIGHUP`.

**Rastreo de los hijos de Claude** (nuevo `engine/src/api/procesosClaude.js`, inyectado como `ejecutorClaude`):
- Envuelve `ejecutarClaude` pasándole un `spawnFn` que llama al `spawn` real con **los mismos argumentos y opciones**, devuelve el
  **mismo objeto hijo** y solo lo anota en un registro. Lo olvida al recibir `close` o `error`.
- No lee `stdout`/`stderr`, no añade temporizadores ni modifica el resultado: `claude.timeoutSegundos`, la captura de salida, los motivos y
  los estados siguen siendo los del Módulo 2 (`COMPLETA`/`INCOMPLETA`; `FALLIDA` es de la auditoría o un nombre tolerado en reportes).
- `ejecutarClaude` usa ese mismo `spawnFn` para lanzar `taskkill` en un timeout: solo se registra el primer proceso de cada ejecución.
- `terminarPendientes()` usa `terminarArbol()`, ya existente, y espera como máximo 2 s. Solo se llama en los dos casos de cierre forzado.

`iniciar.js` conserva sus opciones, mensajes y códigos de salida; `npm run servidor` no compila, no abre navegador ni diagnostica.

## 3. Lanzador manual

**`bin/deep-finder.cmd`** (ASCII, CRLF): va a la raíz del proyecto, comprueba que exista `node`, ejecuta
`engine/src/operacion/lanzar.js` con los argumentos recibidos y deja la ventana abierta si hubo un error. Equivale a **`npm start`**.

Flujo de **`lanzar.js`** (`--salida`, `--config`, `--puerto`, `--sin-navegador`):
1. Comprueba Node ≥ 20 antes de importar el resto.
2. Consulta `/api/salud` en el puerto. Si Deep Finder ya está abierto, solo abre el navegador y termina. Si lo ocupa otro programa, lo explica y sugiere `--puerto`.
3. Diagnóstico rápido: Node, configuración, carpeta de salida y comando de Claude.
4. **Compilación condicional** (`compilarFrontend.js`). Ejecuta `npm --prefix frontend run build` **solo** si no existe
   `frontend/dist/index.html`, o si algún archivo de `frontend/src` (recursivo) o `frontend/index.html` es más reciente que él.
   Si está al día, no compila.
   - **Validación, se haya compilado o no:** `index.html` existe y no está vacío, y existen todos los `/assets/...` que referencia.
   - **Si falla o la salida no es válida:** muestra el error y el comando para repetirlo, **no arranca ni abre el navegador** y sale con 1
     (la ventana queda abierta). Si el intento fallido llegó a escribir un `index.html` nuevo, lo borra para que la siguiente apertura
     recompile en vez de darlo por bueno.
   - **Si hay que compilar y falta `frontend/node_modules`:** se trata igual e indica `npm --prefix frontend ci`. No instala nada, porque requiere internet.
   - **Salida de emergencia:** `npm run servidor` sirve la API y el último build sin compilar.
   - **Límite de la regla por fechas:** no detecta cambios solo en `vite.config.js` o dependencias, ni archivos borrados; en esos casos se compila a mano.
5. Arranca, espera `/api/salud` y abre el navegador (`rundll32 url.dll`, sin shell). Si no puede, muestra la URL.
6. Comprueba WSL en segundo plano, para no retrasar el arranque (aquí Ubuntu está detenida y tarda en despertar).

Tras `Ctrl+C`, `cmd.exe` puede preguntar "¿Desea terminar el trabajo por lotes?". Es propio de Windows; el servidor ya está cerrado. Irá en el README.

## 4. Autodiagnóstico y portabilidad

**`engine/src/operacion/diagnostico.js`**: comprobaciones con dependencias inyectables que devuelven `{ id, nivel: ok|aviso|error, detalle, sugerencia }`.
**`npm run diagnostico`** las ejecuta todas; sale con 1 solo si hay algún `error`.

| Comprobación | Aviso (arranca igual) | Error (no arranca) |
|---|---|---|
| Node | — | < 20 |
| Configuración | Falta el archivo, o `patrones`/`motor`/`claude` inválidos | JSON ilegible o sección `servidor` inválida |
| Carpeta de salida | No existe (se creará al auditar) o no es accesible | — |
| Frontend (solo en `npm run diagnostico`; el lanzador aplica el paso 4 de §3) | Falta, es inválido, o `src`/`index.html` son más recientes | — |
| `claude.comando` | No se resuelve; si existe `scripts\claude-wsl.cmd` en esta copia, muestra el valor que debe ponerse | — |
| WSL | WSL ausente, sin distribución, sin respuesta en 15 s, o la ruta de Claude no existe | — |

La comprobación de WSL lee la ruta del `.cmd` y ejecuta `wsl.exe -e test -x <ruta>`. **No lanza Claude** (regla de `CLAUDE.md` §6), así que
confirma que está instalado, no que tenga sesión iniciada. Ante un fallo sugiere `wsl.exe -e bash -lc "command -v claude"`.
No se modifican `claude-wsl.cmd` ni la configuración: el diagnóstico solo informa.

## 5. Archivos

| Acción | Archivos |
|---|---|
| Crear | `docs/plan-modulo-5.md`, `README.md`, `bin/deep-finder.cmd` |
| Crear | `engine/src/api/http/estaticos.js`, `engine/src/api/{arranque,procesosClaude}.js` |
| Crear | `engine/src/operacion/{lanzar,lanzador,diagnostico,diagnosticar,compilarFrontend,abrirNavegador}.js` (`lanzar.js` solo comprueba Node e importa `lanzador.js`) |
| Crear (pruebas) | `engine/test/api/{estaticos,arranque,procesosClaude}.test.js`, `engine/test/operacion/{diagnostico,compilarFrontend,lanzador}.test.js` |
| Crear (E2E) | `frontend/playwright.unificado.config.js`, `frontend/e2e/unificado/{servidor-unificado.spec,global-teardown}.js` |
| Modificar | `engine/src/api/{servidor,iniciar}.js`, `package.json` (`start`, `diagnostico`), `.gitattributes` (`*.cmd eol=crlf`), `CLAUDE.md` (línea del Módulo 5) |
| Modificar | `frontend/`: `src/config.js`, `src/api/cliente.js`, `vite.config.js`, `package.json`, `playwright.config.js`, `e2e/apoyo.js`, `scripts/verificar-integridad.mjs` |

**No se tocan:** Módulos 1 y 2, `router.js`, `seguridad.js`, `respuestas.js`, `servicios/*`, `config/`, `scripts/claude-wsl.cmd`, pruebas existentes ni archivos `- copia`.

**`verificar-integridad.mjs`:** comparará `engine/`, `docs/` y `package.json` con el commit base `b280adf` y solo aceptará los archivos
del Módulo 5 listados. Así sigue protegiendo después del commit. `config/` mantiene la comprobación actual. Si el commit base no está
disponible (copia sin historial), usa el método actual y lo avisa.

## 6. Pruebas

**Raíz (`node:test`, `dist` ficticio en carpeta temporal, sin Claude ni WSL reales):**
- **Estáticos:** `/`, `.js`, `.css` y `.woff2` con 200 y su `Content-Type`; HEAD; CSP; Host ajeno → 403.
- **Blindaje:** `/api/salud`, `/api/proyectos`, `/api/inexistente` (JSON 404), 405 con `Allow`, y un reporte con su CSP exacta, con y sin `dist`.
- **Traversal:** `/../../package.json`, `%2e%2e`, `%2f`, `%5c`, `C:`, nulo, `::$DATA` y una junction hacia fuera → 400/403/404 sin filtrar contenido.
- **Sin `dist`:** `/` → 503 en español y `/api/salud` → 200; al crear `dist`, `/` → 200 sin reiniciar.
- **Cierre:** todas las filas de la tabla de §2. Con el primer `SIGINT`/`SIGTERM` el hijo sigue vivo y su análisis termina `COMPLETA`;
  con el segundo `SIGINT` y con `SIGHUP`, un Claude falso colgado real no sobrevive.
- **Rastreo transparente:** el mismo resultado con y sin envoltura en `ok`, `codigo-2`, `vacio`, `no-json`, `salida-enorme` y timeout (`colgado`);
  el registro queda vacío al terminar y `taskkill` no se registra.
- **Diagnóstico:** todo correcto; cada aviso por separado; ruta WSL inexistente; WSL ausente; tiempo agotado. Ningún aviso impide consultar auditorías.
- **Compilación condicional:** sin `index.html` → compila; `src` anidado más reciente → compila; `frontend/index.html` más reciente → compila;
  al día → **no** compila, tampoco en una segunda apertura; fallo, salida sin `index.html` o con un asset ausente → código 1, sin servidor ni navegador;
  tras un fallo, la siguiente apertura vuelve a intentarlo.
- **Lanzador:** ya abierto, puerto ocupado por otro programa, navegador inyectado y arranque mediante el `.cmd` real con `--sin-navegador`.

**E2E unificado** (`iniciar.js` en 4792, `dist` recién compilado, sin Vite; reutiliza `global-setup.js` y `apoyo.js` con el puerto parametrizado):
carga y 4 pestañas, auditoría, Procesar con `fake-claude.mjs`, abrir el informe, todas las peticiones a `127.0.0.1:4792` y sin errores de CSP.
Al terminar comprueba que el proceso del servidor no existe y que el puerto quedó libre.
`npm run test:e2e` ejecutará las 33 actuales y después la unificada.

## 7. Orden de implementación
0. Crear `docs/plan-modulo-5.md` con este plan y ejecutar la base: raíz 96, Vitest 141, E2E 33.
1. Estáticos, `servidor.js` y sus pruebas.
2. `procesosClaude.js`, `arranque.js`, cierre y `iniciar.js`.
3. Mismo origen en el frontend y E2E unificado.
4. Diagnóstico, compilación, lanzador y `.cmd`.
5. Integridad, README y `CLAUDE.md`.
6. Verificación final. Sin commit salvo que lo pidas.

## 8. Verificación final
- `npm test`, `npm --prefix frontend test`, `npm --prefix frontend run test:e2e` y `npm --prefix frontend run verificar`: en verde y con 0 omitidas.
- Uso real: abrir `bin\deep-finder.cmd`, comprobar que abre el navegador en 4790, recorrer las pestañas y ejecutar `npm run diagnostico` contra el WSL real.
- Confirmar que no quedan procesos propios ni puertos 4790, 4791, 4792 o 5173 escuchando.
- **Comprobación manual tuya:** `Ctrl+C` y el cierre con la X en una ventana real, porque Windows no permite simular esas señales con fidelidad.

**Límite conocido:** al forzar el cierre se termina `wsl.exe` en Windows; el proceso dentro de Linux debería acabar con él, pero no se puede garantizar desde Node (igual que en el timeout actual).
