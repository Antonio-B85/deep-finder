# Deep Finder

Herramienta local para Windows que busca errores en los logs de un aplicativo, los agrupa y genera
informes de diagnóstico con Claude CLI.

<!-- TODO: opcional, insignias (versión de Node, licencia) -->

## Resumen

Los errores de un aplicativo suelen quedar repartidos en muchos archivos de log, mezclados con mensajes rutinarios
y repetidos decenas de veces. Deep Finder recorre una carpeta, extrae cada bloque de error con su contexto, agrupa
las repeticiones y guarda el resultado en una carpeta de auditoría aparte. Los archivos originales solo se leen.

Desde una interfaz web local se puede lanzar la auditoría, revisar los hallazgos, pedir a Claude un diagnóstico por
carpeta y consultar la evolución de los errores entre auditorías.

### Decisiones técnicas

- **Una sola dirección.** Un servidor de Node.js entrega la API y la interfaz compilada en `http://127.0.0.1:4790`.
  Vite solo interviene al compilar y durante el desarrollo.
- **Ejecución bajo demanda.** Sin Docker, sin servicios de Windows y sin inicio automático.
- **Pocas dependencias.** El motor y la API usan solo módulos nativos de Node.js. No hay base de datos: los
  resultados son carpetas y archivos JSON, `.log` y HTML.
- **Lectura por stream.** Los logs se procesan línea a línea, sin cargarlos completos en memoria.
- **Cierre controlado.** El servidor espera a la tarea en curso y registra los procesos de Claude que inicia, para
  detenerlos si el cierre es forzado.
- **Autodiagnóstico.** Comprueba el entorno e indica cómo corregir cada problema.

### Privacidad

El servidor solo escucha en `127.0.0.1`, y la interfaz no carga recursos externos. Auditar y consultar el histórico
no envía datos fuera del equipo.

El análisis sí lo hace: al pulsar **Procesar**, Claude CLI envía a su servicio los bloques de error de la carpeta
elegida. Deep Finder no oculta contraseñas, tokens ni datos personales que aparezcan en ellos, así que conviene
revisarlos antes.

## Demostración

<!--
  Guarda las imágenes en assets/ (no en docs/, que está protegida por la verificación de integridad).
  Para publicar una, sustituye su comentario TODO por la línea de imagen que indica.
  Usa siempre un proyecto y logs de ejemplo.
-->

### Flujo completo

<!-- TODO: agregar GIF aquí → ![Flujo completo de Deep Finder](assets/flujo-completo.gif)
     Mostrar (20-40 s): abrir la aplicación, auditar una carpeta, procesar sus hallazgos y abrir el informe.
     Sanitizar: la barra de ruta y el terminal muestran la ruta completa. Usa una carpeta neutra, como C:\demo\app,
     y revisa todos los fotogramas en busca de rutas locales, nombres internos o datos sensibles. -->

### Ejecución

<!-- TODO: agregar captura aquí → ![Auditoría terminada](assets/ejecucion.png)
     Mostrar: la ruta de ejemplo y el terminal con el resultado "Auditoría Exitosa".
     Sanitizar: rutas locales, nombre de usuario de Windows y nombres internos de proyectos, también en la lista
     de rutas ya auditadas. -->

### Auditoría de hallazgos

<!-- TODO: agregar captura aquí → ![Hallazgos agrupados por carpeta](assets/auditoria.png)
     Mostrar: tarjetas por carpeta con distintos estados y un log desplegado con sus bloques de error.
     Sanitizar: el contenido de los logs (credenciales, tokens, direcciones IP, correos) y los nombres internos. -->

### Dashboard

<!-- TODO: agregar captura aquí → ![Evolución de los errores](assets/dashboard.png)
     Mostrar: indicadores, gráfico de evolución y cobertura de Claude, con varias auditorías de ejemplo.
     Sanitizar: nombres internos de proyectos, carpetas y logs, también en los filtros y rankings. -->

### Configuración

<!-- TODO: opcional, agregar captura aquí → ![Patrones y límites](assets/configuracion.png)
     Mostrar: límites del motor, extensiones y patrones de error.
     Sanitizar: patrones o carpetas excluidas que revelen nombres internos. -->

### Informe HTML

<!-- TODO: agregar captura aquí → ![Informe de diagnóstico](assets/informe.png)
     Mostrar: el diagnóstico y el botón "Imprimir / Guardar como PDF".
     Sanitizar: el informe reproduce fragmentos de los logs. Revisa también la barra de direcciones, que incluye
     el nombre del proyecto. -->

## Arquitectura

```mermaid
flowchart LR
    L["Lanzador<br/>bin\deep-finder.cmd"] --> S["Servidor Node.js<br/>127.0.0.1:4790"]
    N["Navegador<br/>interfaz React"] <--> S
    S --> M["Motor de auditoría"]
    S --> A["Análisis con Claude"]
    M --> D[("Carpeta de auditorías")]
    A --> D
    A --> W["Claude CLI en WSL"]
    S --> D
```

| Componente | Responsabilidad | Código |
|---|---|---|
| Motor de auditoría | Recorre la carpeta, detecta errores con patrones configurables y agrupa repeticiones | `engine/src/audit`, `scanner`, `extractor`, `output` |
| Análisis con Claude | Prepara el prompt, ejecuta Claude CLI sin herramientas y con tiempo límite, y genera el informe | `engine/src/analysis`, `claude`, `prompt`, `report` |
| Servidor y API | Entrega la interfaz y la API, gestiona una tarea a la vez y consolida el histórico | `engine/src/api` |
| Interfaz | Pestañas Ejecución, Auditoría, Dashboard y Configuración | `frontend/src` |
| Lanzador y diagnóstico | Comprueba el entorno, compila si hace falta, arranca y abre el navegador | `bin`, `engine/src/operacion` |

**Servidor.** Las rutas `/api` responden siempre desde la API; el resto corresponde a los archivos de `frontend/dist`.
Se rechazan las peticiones con un `Host` u origen no permitido y los intentos de leer archivos fuera del build.

**Cierre.** El primer `Ctrl+C` espera a la tarea en curso. Un segundo `Ctrl+C`, o cerrar la ventana, detiene los
procesos de Claude pendientes y termina.

**Diagnóstico.** Revisa Node.js, la configuración, la carpeta de auditorías, la interfaz compilada, el comando de
Claude y su ruta en WSL. Un problema con Claude se muestra como aviso y no impide auditar ni consultar el histórico.

El diseño detallado de cada módulo está en [`docs/`](docs/).

## Requisitos

- Windows 10 u 11.
- Node.js 20 o superior.
- Para el análisis: Claude Code con la sesión iniciada. La configuración incluida lo ejecuta en WSL.
- Para las pruebas de extremo a extremo: Microsoft Edge.

## Instalación y arranque

```powershell
git clone https://github.com/Antonio-B85/deep-finder.git
cd deep-finder
npm --prefix frontend ci
```

La configuración incluida apunta al equipo de desarrollo. Antes de usar el análisis con Claude, revisa
[Usarlo en otro equipo](#usarlo-en-otro-equipo).

Para abrir la aplicación, haz doble clic en `bin\deep-finder.cmd` o ejecuta:

```powershell
npm start
```

El lanzador:

1. Comprueba si Deep Finder ya está abierto; en ese caso, solo abre el navegador.
2. Ejecuta el diagnóstico inicial.
3. Compila la interfaz si falta `frontend/dist/index.html`, o si `frontend/src` o `frontend/index.html` tienen
   archivos más recientes. Si la compilación falla, muestra el error y no abre el navegador.
4. Arranca el servidor, espera a que responda y abre `http://127.0.0.1:4790`.

| Opción | Uso |
|---|---|
| `--puerto <n>` | Usa otro puerto |
| `--salida <carpeta>` | Cambia la carpeta de auditorías |
| `--config <json>` | Usa otro archivo de configuración |
| `--sin-navegador` | No abre el navegador |

Con `npm start`, las opciones van después de `--`. Por ejemplo: `npm start -- --puerto 4800`.

## Uso

1. En **Ejecución**, indica la ruta del aplicativo y pulsa **Auditar**.
2. En **Auditoría**, revisa los errores agrupados por carpeta.
3. Pulsa **Procesar** para pedir el diagnóstico de una carpeta y **Abrir HTML** para ver el informe.
4. En **Dashboard**, consulta la evolución por proyecto, log y período.
5. En **Configuración**, ajusta los límites, las extensiones y los patrones de error.

Los resultados se guardan en la unidad del sistema, normalmente en `C:\Deep Finder`:

```text
C:\Deep Finder\<proyecto>\Auditoria_<HHmmss>_<DDMMAAAA>_<EXITOSA|FALLIDA>\
├── resumen_auditoria.json
└── <carpeta del log>\
    ├── <log>_<HHmmss>_<DDMMAAAA>_revision_<exitosa|incompleta>.log
    └── claude_response\
        └── MEJORA_<CARPETA>_<HHmmss>_<DDMMAAAA>_<COMPLETA|INCOMPLETA>.html
```

`EXITOSA` significa que la auditoría terminó, no que el aplicativo esté libre de errores.

### Línea de comandos

```powershell
npm run audit -- "C:\ruta\al\aplicativo"
npm run analizar -- "C:\Deep Finder\<proyecto>\<Auditoria_...>"
```

### Diagnóstico

```powershell
npm run diagnostico
```

### Pruebas

| Comando | Alcance |
|---|---|
| `npm test` | Motor, análisis, API, servidor y lanzador |
| `npm --prefix frontend test` | Interfaz |
| `npm --prefix frontend run test:e2e` | Flujos completos en Edge, con Vite y con el servidor unificado |
| `npm --prefix frontend run verificar` | Pruebas de interfaz y motor, compilación, recursos externos e integridad |

Las pruebas usan un Claude simulado: no consumen el servicio real.

### Desarrollo

Con `npm run servidor` en una terminal, ejecuta en otra `npm --prefix frontend run dev` y abre
`http://127.0.0.1:5173`.

## Portabilidad, límites y mantenimiento

### Usarlo en otro equipo

1. Busca la ruta de Claude en WSL:

   ```powershell
   wsl.exe -e bash -lc "command -v claude"
   ```

2. Escríbela en `scripts\claude-wsl.cmd`, que contiene la ruta del equipo de desarrollo.
3. En `config\deep-finder.config.json`, cambia `claude.comando` por la ruta relativa:

   ```json
   "comando": "scripts\\claude-wsl.cmd"
   ```

4. Ejecuta `npm run diagnostico`. Confirma que Claude existe en WSL, pero no que su sesión esté iniciada.

### Límites conocidos

- **Plataforma:** el lanzador y la integración incluida están pensados para Windows con WSL.
- **Cierre forzado:** una auditoría interrumpida queda como `Auditoria_..._EN_CURSO`. Al detener Claude se termina
  `wsl.exe`, pero no se puede garantizar que el proceso dentro de Linux acabe al instante.
- **Consola de Windows:** tras `Ctrl+C`, `cmd.exe` puede preguntar si deseas terminar el trabajo por lotes. El
  servidor ya está cerrado, así que sirve cualquier respuesta.
- **Compilación por fecha:** no detecta archivos borrados ni cambios solo en las dependencias o en `vite.config.js`.
  En esos casos, ejecuta `npm --prefix frontend run build`.
- **Una tarea a la vez:** no se pueden ejecutar dos auditorías o análisis en paralelo desde la interfaz.
- **Diagnósticos de IA:** los informes son una ayuda y deben contrastarse antes de aplicar cambios.

### Mantenimiento

`npm --prefix frontend run verificar:integridad` compara `engine/`, `docs/` y `package.json` con un commit de
referencia y solo admite los archivos declarados en
[`verificar-integridad.mjs`](frontend/scripts/verificar-integridad.mjs). Un módulo nuevo debe añadir ahí sus archivos.
También avisa si `config/` tiene cambios sin commit, incluidos los hechos desde la interfaz.

## Autoría

<!-- TODO: nombre, enlace de contacto y contexto del proyecto -->

## Licencia

<!-- TODO: pendiente de definir -->
