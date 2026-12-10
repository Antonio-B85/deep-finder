# Módulo 1 — Motor de escaneo y extracción por bloques de error (Node.js)

> Estado: **implementado** — 29 pruebas (T1–T17 y auxiliares) pasan con `npm test`. Reglas globales en [`CLAUDE.md`](../CLAUDE.md).

## 1. Objetivo
Dada una `rutaAplicativo` elegida por el usuario, el motor:
1. Recorre la carpeta de forma segura.
2. Detecta bloques de error en los archivos de log válidos, leyéndolos por stream.
3. Agrupa recurrencias (`count`) sin descartar errores únicos.
4. Escribe la salida con la estructura de `CLAUDE.md` §4, replicando solo las subcarpetas con errores.
5. Devuelve un objeto `resultadoAuditoria` que consumirá el futuro dashboard.

Fuera de alcance de este módulo: dashboard React, llamadas a Claude CLI, generación de HTML.

## 2. Estructura de archivos propuesta
```
package.json                           # "type": "module", "scripts": { "test": "node --test engine/test" }
config/deep-finder.config.json         # configuración local por defecto
engine/src/config/loadConfig.js        # lee, valida y aplica valores por defecto
engine/src/naming/naming.js            # sanitizeName, formatHora, formatFecha, nombres de salida
engine/src/scanner/walker.js           # recorrido iterativo seguro
engine/src/scanner/fileFilter.js       # extensiones válidas + detección de binarios
engine/src/extractor/blockExtractor.js # máquina de estados por línea
engine/src/extractor/normalizer.js     # firma normalizada para count
engine/src/extractor/scanFile.js       # createReadStream + readline → bloques
engine/src/output/auditWriter.js       # carpeta temporal, logs, renombrado final
engine/src/audit/runAudit.js           # orquestador
engine/src/cli.js                      # entrada manual: node engine/src/cli.js "<carpeta>"
engine/test/*.test.js                  # fixtures generados en tiempo de prueba en os.tmpdir()
```

## 3. Configuración local (`config/deep-finder.config.json`)
```json
{
  "patrones": [
    { "id": "ERROR", "regex": "\\bERROR\\b", "flags": "", "activo": true },
    { "id": "ERR", "regex": "\\bERR\\b", "flags": "", "activo": true },
    { "id": "FATAL", "regex": "\\bFATAL\\b", "flags": "", "activo": true },
    { "id": "CRITICAL", "regex": "\\bCRITICAL\\b", "flags": "", "activo": true },
    { "id": "PANIC", "regex": "\\bPANIC\\b|\\bpanic:", "flags": "", "activo": true },
    { "id": "Exception", "regex": "\\b\\w*Exception\\b", "flags": "", "activo": true },
    { "id": "Traceback", "regex": "^Traceback \\(most recent call last\\)", "flags": "", "activo": true },
    { "id": "Segmentation fault", "regex": "Segmentation fault", "flags": "i", "activo": true },
    { "id": "OutOfMemoryError", "regex": "OutOfMemoryError", "flags": "", "activo": true },
    { "id": "HTTP 5xx", "regex": "\\bHTTP/\\d(?:\\.\\d)?\"?\\s+5\\d{2}\\b|\\b(?:status|statusCode)\"?\\s*[:=]\\s*\"?5\\d{2}\\b", "flags": "i", "activo": true }
  ],
  "motor": {
    "tamanoMaximoArchivoMB": 50,
    "lineasContextoPrevio": 5,
    "maxLineasBloque": 50
  },
  "carpetasExcluidas": ["node_modules", ".git", "dist", "build"],
  "extensionesValidas": [".log", ".txt", ".out", ".err", ".trace", ".jsonl"],
  "aceptarLogsRotados": true
}
```
- Solo se usan los patrones con `activo: true`. Una regex inválida produce un error de configuración claro (nunca se ignora en silencio).
- Validación de rangos: enteros ≥ 0; `maxLineasBloque` ≥ 1; `tamanoMaximoArchivoMB` > 0.
- Si el archivo no existe se usan estos valores por defecto.
- `motor.*` y `patrones` se expondrán después en la pestaña **Configuración** del dashboard. `loadConfig` (y un futuro `saveConfig`) son la única puerta de acceso a la configuración.

## 4. Recorrido seguro (`walker.js`, `fileFilter.js`)
- Recorrido **iterativo** con pila (no recursión de llamadas) usando `fs.promises.opendir`.
- `lstat` en cada entrada. Symlinks y junctions se resuelven con `fs.promises.realpath` y solo se siguen si su ruta real no está en el `Set` de carpetas visitadas (comparación en minúsculas en Windows) → **sin ciclos**.
- Exclusión por nombre de carpeta (`carpetasExcluidas`, sin distinguir mayúsculas) y de la propia carpeta de salida `Deep Finder` si estuviera dentro de la carpeta auditada.
- Errores de permiso (`EACCES`, `EPERM`) se registran en `resultadoAuditoria.advertencias` y no detienen el recorrido.
- Filtro de archivos:
  - Se aceptan extensiones de `extensionesValidas` y, si `aceptarLogsRotados`, logs rotados (`app.log.1`, `app.log.2026-12-07`).
  - Se descartan binarios: si los primeros 8 KB contienen un byte `0x00`.
  - No se inspecciona código fuente (`.js`, `.ts`, `.py`, …) para evitar falsos positivos.

## 5. Lectura por stream (`scanFile.js`)
- `fs.createReadStream(ruta, { end: limiteBytes - 1 })` + `readline.createInterface({ crlfDelay: Infinity })`.
- Nunca se carga el archivo completo en memoria.
- Archivo mayor que `tamanoMaximoArchivoMB`: se inspeccionan solo los primeros N MB y la revisión queda **`incompleta`**.
- Error de lectura a mitad de archivo: se conservan los bloques ya extraídos y la revisión queda **`incompleta`**.

## 6. Extracción de bloques (`blockExtractor.js`)
Máquina de estados línea a línea:
- Buffer circular con las últimas `lineasContextoPrevio` líneas.
- Una línea que coincide con algún patrón activo **abre un bloque**: contexto previo + línea disparadora.
- **Continuación de stack trace**: líneas con sangría, `at ...`, `File "..."`, `Caused by:`, `... N more`, cuerpo de un `Traceback`. Se acumulan hasta `maxLineasBloque` líneas en total; si se corta, el bloque se marca `truncado: true`.
- Una línea que no es continuación cierra el bloque y se reevalúa como posible nueva disparadora.
- Cada bloque guarda: `patronId`, `lineaInicio`, `lineas[]`, `truncado`.

## 7. Normalización y recurrencia (`normalizer.js`)
- Firma = `patronId` + línea disparadora normalizada:
  - se eliminan fechas/horas (ISO y formatos comunes), UUID y direcciones hex (`0x...`);
  - los números restantes → `<N>`;
  - espacios colapsados.
- Mapa por archivo `firma → { count, primerBloque, lineasOcurrencia (máx. 50) }`.
- **Todo error se conserva aunque ocurra una sola vez (`count: 1`)**. Nunca se descarta por baja frecuencia.

## 8. Escritura de la salida (`auditWriter.js`)
- Se escribe primero en `Auditoria_<HORA>_<DDMMAAAA>_EN_CURSO` y al terminar se renombra (`fs.rename`, atómico en el mismo volumen) a `_EXITOSA` o `_FALLIDA`.
- Solo se crean (con `mkdir({ recursive: true })`) las subcarpetas de archivos con ≥ 1 bloque.
- Nombre de cada log: `<nombre_log>_<HORA>_<DDMMAAAA>_revision_<exitosa|incompleta>.log`.
  Colisión dentro de una misma carpeta (`app.log` y `app.txt`) → se añade la extensión: `app_txt_...`.
- Formato del `.log` generado:
  - Cabecera: programa, archivo origen, ruta relativa, fecha/hora, estado de la revisión, patrones activos y parámetros del motor.
  - Por cada error único: `[#n] patrón | count | líneas de ocurrencia`, seguido del bloque completo.
- `resumen_auditoria.json` en la raíz de la auditoría: totales, archivos revisados / omitidos / incompletos, advertencias y logs con errores **agrupados por carpeta relativa**.

### Criterios de estado
| Estado | Cuándo |
|---|---|
| `exitosa` (archivo) | Archivo leído completo sin errores de lectura |
| `incompleta` (archivo) | Truncado por tamaño máximo o error de lectura |
| `EXITOSA` (auditoría) | El recorrido terminó (aunque haya archivos `incompleta` o advertencias de permiso) |
| `FALLIDA` (auditoría) | Carpeta inexistente/ilegible, configuración inválida, error de escritura en la salida o excepción no controlada. Lo ya extraído se conserva |

## 9. Preparación para reportes de Claude CLI (sin implementarlos)
- `naming.js` expone `nombreReporteMejora(rutaRelativaCarpeta, hora, fecha, completo)` según `CLAUDE.md` §5:
  solo la ruta de la carpeta, en mayúsculas, `\` o `/` → `_`, sin nombre ni extensión del `.log`, raíz → `RAIZ`.
- La agrupación por carpeta de `resumen_auditoria.json` es la unidad de los futuros reportes `MEJORA_...html`,
  que se guardarán en `<carpeta replicada con errores>\claude_response\`.
- `output/archivoExclusivo.js` expone `crearArchivoExclusivo(dir, nombre, contenido)`: crea con `flag: 'wx'`
  y, si el nombre ya existe, prueba `_2`, `_3`, … antes de la extensión. **Nunca sobrescribe.** El propio
  Módulo 1 lo usa para sus `.log` y el resumen; los módulos futuros lo usarán para los HTML.

## 10. API del motor
```js
runAudit({ rutaAplicativo, config?, outputBase?, now? }) → Promise<resultadoAuditoria>
```
- `outputBase` (por defecto `<SystemDrive>\Deep Finder`) y `now` (reloj) son inyectables para pruebas.
- `resultadoAuditoria`: `{ estado, rutaSalida, hora, fecha, archivos[], totales, advertencias }`.

## 11. Plan de pruebas (obligatorio para dar el módulo por terminado)
Ejecución: `npm test` (`node --test engine/test`). Fixtures creados en `os.tmpdir()`, `outputBase` temporal y reloj fijo `07/12/2026 14:30:05`.

| # | Prueba | Resultado esperado |
|---|---|---|
| T1 | Árbol y nombres | `<base>\Deep Finder\miApp\Auditoria_143005_07122026_EXITOSA\src\logs\app_143005_07122026_revision_exitosa.log`; ningún nombre contiene `:` |
| T2 | Solo carpetas con errores | Una subcarpeta con logs limpios no aparece en la salida |
| T3 | Exclusiones | Errores dentro de `node_modules`, `.git`, `dist`, `build` no aparecen |
| T4 | Binarios y extensiones | `.png`, `.exe`, archivo con `0x00` y `.js` no se inspeccionan; `app.log.1` sí |
| T5 | Ciclo de symlink/junction | Carpeta que se enlaza a sí misma: el recorrido termina sin bucle (se omite si el SO no permite crear el enlace) |
| T6 | Tamaño máximo | Archivo > límite (límite bajo en la prueba) → `revision_incompleta`, solo bloques del tramo leído |
| T7 | Límite de bloque | Stack trace de 200 líneas con `maxLineasBloque: 10` → bloque de 10 líneas marcado `truncado` |
| T8 | Contexto previo | `lineasContextoPrevio: 2` → exactamente 2 líneas antes de la disparadora |
| T9 | `count` | Mismo error ×3 con distinto timestamp/ID → `count: 3`; error único → `count: 1` presente en el log |
| T10 | Patrones por defecto | Un caso positivo por cada uno de los 10 patrones; `ERRORS`/`terror` no disparan `ERR`; `HTTP/1.1 200` no dispara 5xx |
| T11 | Patrón inactivo | Con `activo: false` ese patrón no genera bloques |
| T12 | `EXITOSA` / `FALLIDA` | Recorrido normal → `_EXITOSA`; carpeta inexistente o salida no escribible → `_FALLIDA`; nunca queda `_EN_CURSO` |
| T13 | `exitosa` / `incompleta` | Archivo leído completo → `exitosa`; truncado o con error de lectura simulado → `incompleta` |
| T14 | Saneamiento | Nombre de programa con `:`/`?` o `CON` produce un nombre válido en Windows |
| T15 | Nombre de reporte MEJORA | `config` → `MEJORA_CONFIG_143210_06122026_COMPLETA.html`; `client\src\lib\` y `client/src/lib` → `MEJORA_CLIENT_SRC_LIB_143315_06122026_COMPLETA.html`; raíz → `MEJORA_RAIZ_...`; nunca incluye nombre ni extensión del `.log`; si el archivo ya existe se crea `..._COMPLETA_2.html` y el original queda intacto |
| T16 | Solo lectura | La carpeta auditada queda idéntica (hash del árbol antes/después) |
| T17 | Memoria | Log sintético de ~200 MB con límite alto: el heap se mantiene acotado (< ~100 MB) |

**Criterio de terminado:** todas las pruebas pasan en Windows con `npm test`, y una ejecución manual de `node engine/src/cli.js "<carpeta real>"` genera la estructura esperada en `C:\Deep Finder`.
