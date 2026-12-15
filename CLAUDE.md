# Deep Finder — Reglas globales (Fase 1)

Deep Finder audita la carpeta de un aplicativo, encuentra bloques de error en sus logs y
los replica, ordenados, en una carpeta de auditoría local.

## 1. Arquitectura (local pura)
- Backend / motor: Node.js >= 20, **ES Modules** (`"type": "module"`, `import`/`export`, nunca `require`).
- Frontend: React servido en `localhost` (dashboard). Se comunica solo con el backend local.
- Sin base de datos, sin nube, sin login, sin API keys, sin telemetría ni peticiones a internet.
- Persistencia = sistema de archivos local (configuración JSON + carpetas de auditoría).
- Dependencias mínimas: preferir módulos nativos de Node (`fs`, `path`, `readline`, `os`, `node:test`).
  Cualquier dependencia nueva debe justificarse.

## 2. Alcance de la Fase 1
Dentro:
- Auditar **una única carpeta de aplicativo** elegida por el usuario.
- Módulo 1: motor de escaneo y extracción por bloques de error (ver `docs/plan-modulo-1.md`).
- Dashboard React local con pestaña Configuración (módulo posterior de la Fase 1).

Fuera (fases futuras — no implementar ni dejar "a medias"):
- Escaneo de disco completo.
- Integración con otras IAs distintas de Claude CLI.
- Exportación nativa directa a PDF (en Fase 1 solo existe el botón "Imprimir / Guardar como PDF" del HTML).

## 3. Nombres en disco (compatibles con Windows)
- Prohibidos en nombres generados: `< > : " / \ | ? *`, caracteres de control, punto o espacio final,
  y nombres reservados (`CON`, `PRN`, `AUX`, `NUL`, `COM1`–`COM9`, `LPT1`–`LPT9`).
- Fecha: `DDMMAAAA` (ej. `07122026`). Hora: `HHmmss` 24 h (ej. `143005`). Nunca `:`.
- Hora y fecha se toman **una sola vez** al iniciar la auditoría y se reutilizan en todos sus nombres.
- Todo nombre derivado de datos del usuario pasa por una única función `sanitizeName()`.

## 4. Estructura de salida por auditoría
```
<disco_sistema>:\Deep Finder\<nombre_programa>\Auditoria_<HORA>_<DDMMAAAA>_<EXITOSA|FALLIDA>\<ruta_relativa_carpeta>\<nombre_log>_<HORA>_<DDMMAAAA>_revision_<exitosa|incompleta>.log
```
- `<disco_sistema>`: `process.env.SystemDrive` (fallback `C:`).
- `<nombre_programa>`: nombre de la carpeta auditada, saneado.
- `<ruta_relativa_carpeta>`: ruta de la subcarpeta del log respecto a la carpeta auditada
  (vacía si el log está en la raíz). Solo se replican subcarpetas que contienen errores.
- `<nombre_log>`: nombre del archivo original sin su última extensión, saneado.
- `EXITOSA|FALLIDA` (mayúsculas) describe la auditoría completa; `exitosa|incompleta`
  (minúsculas) describe la revisión de cada archivo. Ver criterios en `docs/plan-modulo-1.md`.
- El motor nunca modifica ni borra nada dentro de la carpeta auditada (solo lectura).

## 5. Respuestas de Claude CLI (módulos futuros)
- Se guardan en una subcarpeta `claude_response\` **dentro de la carpeta replicada con errores**
  de la auditoría correspondiente:
  `...\Auditoria_<HORA>_<DDMMAAAA>_<ESTADO>\<ruta_relativa_carpeta>\claude_response\MEJORA_...html`
  (para logs de la raíz: `...\Auditoria_...\claude_response\`).
- Estructura exacta:
  `MEJORA_<RUTA_EN_MAYUSCULAS_CON_GUIONES_BAJOS>_<HORA>_<DDMMAAAA>_<COMPLETA|INCOMPLETA>.html`
- `<RUTA_EN_MAYUSCULAS_CON_GUIONES_BAJOS>` contiene **únicamente la ruta relativa de la carpeta**
  donde reside el `.log` con errores: en mayúsculas, con los separadores (`\` o `/`) reemplazados
  por `_`, y **sin** el nombre ni la extensión del archivo `.log` (sin separador final).
- Ejemplos válidos:
  - Carpeta `config\` → `MEJORA_CONFIG_143210_06122026_COMPLETA.html`
  - Carpeta `client\src\lib\` → `MEJORA_CLIENT_SRC_LIB_143315_06122026_COMPLETA.html`
- Consecuencia: hay un reporte HTML por carpeta con errores (agrupa todos sus `.log`).
- Logs en la raíz de la carpeta auditada (ruta relativa vacía) → se usa `RAIZ`:
  `MEJORA_RAIZ_143210_06122026_COMPLETA.html`.
- **Nunca se sobrescribe un reporte existente.** Si ya existe un archivo con el mismo nombre, se crea
  con sufijo secuencial antes de `.html`: `MEJORA_CONFIG_143210_06122026_COMPLETA_2.html`, `_3`, …
  La creación es exclusiva (`flag: 'wx'`) usando el helper `crearArchivoExclusivo()` del motor.
  La misma regla aplica a todo archivo o carpeta que genere Deep Finder.
- HTML autocontenido (CSS en línea, sin recursos externos) con botón interno
  **"Imprimir / Guardar como PDF"** (`window.print()` + estilos `@media print` que ocultan el botón).

## 6. Convenciones de trabajo
- Código del motor en `engine/src/`, pruebas en `engine/test/` con `node:test` (`npm test`).
- Leer archivos siempre por stream; nunca cargar un log completo en memoria.
- Parámetros (patrones, límites, exclusiones) se leen de `config/deep-finder.config.json`;
  nada de valores mágicos en el código.
- Reloj, unidad de salida y ruta base de salida deben ser inyectables para poder probar
  sin escribir en `C:\Deep Finder`.
- Un módulo se considera terminado solo cuando su plan de pruebas se ejecuta y pasa completo.
- Antes de implementar un módulo, existe su `docs/plan-modulo-N.md`.
- Módulo 2 (`docs/plan-modulo-2.md`): `npm run analizar -- "<carpeta Auditoria_...>"`. Claude CLI se lanza
  solo desde `engine/src/claude/ejecutorClaude.js` (`windowsHide`, sin shell, prompt por stdin, sin herramientas,
  timeout). Sus parámetros viven en la sección `claude` de la configuración. Las pruebas nunca llaman al Claude
  real: usan un ejecutor inyectado o `engine/test/fixtures/fake-claude.mjs`.
- Módulo 3 (`docs/plan-modulo-3.md`): API local `npm run servidor -- [--salida <base>]` en `engine/src/api/`, solo
  `node:http` y solo `127.0.0.1`. Importa los Módulos 1 y 2 sin modificarlos. Desde la UI solo se editan las claves
  de motor, extensiones y patrones; `claude` y `servidor` nunca se escriben. Pruebas en `engine/test/api/`.
- Módulo 5 (`docs/plan-modulo-5.md`): `bin\deep-finder.cmd` o `npm start` abre todo en `http://127.0.0.1:4790`, siempre bajo
  demanda (nunca como servicio ni al iniciar Windows). La API sirve `frontend/dist`; `/api` responde siempre como en el Módulo 3.
  El lanzador y el diagnóstico (`npm run diagnostico`) viven en `engine/src/operacion/`; no instalan dependencias ni lanzan Claude.
  Los archivos protegidos y los permitidos se declaran en `frontend/scripts/verificar-integridad.mjs`.

## 7. Frontend React
- La estética de **todo** el frontend React sigue la skill `.claude/skills/matrix/` (solo criterios visuales).
- Sin peticiones externas ni CDN (nada de Google Fonts ni recursos remotos). Space Mono se servirá localmente
  vía `@font-face`, con una monoespaciada del sistema como respaldo; la ruta y el archivo de fuente concretos
  se definirán al abordar el frontend.
- Textos de la interfaz en español.
- El trabajo del frontend no modifica los Módulos 1, 2 y 3 (`engine/`, `config/`, `docs/`), los reportes
  `MEJORA_*.html` ni las pruebas existentes.
