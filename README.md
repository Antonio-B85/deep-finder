# Deep Finder

Audita los logs de un aplicativo, agrupa sus errores y los analiza con Claude CLI. Todo se ejecuta en tu equipo:
una única dirección local, sin nube, sin claves de API y sin inicio automático con Windows.

## Requisitos
- Windows 10 u 11.
- Node.js 20 o superior.
- Para el análisis con Claude: WSL con Claude Code instalado y con la sesión iniciada.
  Sin él puedes auditar y consultar el histórico, pero no usar **Procesar**.

## Instalación
Desde la carpeta del proyecto (requiere internet solo esta vez):

```powershell
npm --prefix frontend ci
```

## Abrir
Haz doble clic en `bin\deep-finder.cmd`, o ejecuta:

```powershell
npm start
```

Comprueba el entorno, prepara la interfaz y abre **http://127.0.0.1:4790** en tu navegador.

- La interfaz se compila solo si falta o si su código cambió. Si la compilación falla, verás el error y no se abrirá el navegador.
- Si Deep Finder ya está abierto, solo se abre otra pestaña.
- Para tener un icono en el escritorio, crea un acceso directo a `bin\deep-finder.cmd`.

| Opción | Uso |
|---|---|
| `--puerto <n>` | Usa otro puerto si 4790 está ocupado |
| `--salida <carpeta>` | Guarda y lee las auditorías en otra carpeta (por defecto, `C:\Deep Finder`) |
| `--config <json>` | Usa otro archivo de configuración |
| `--sin-navegador` | No abre el navegador |

Con `npm start`, las opciones van después de `--`: `npm start -- --puerto 4800`.

## Cerrar
Pulsa `Ctrl+C` en la ventana.

- Si hay una auditoría o un análisis en curso, espera a que termine.
- Otro `Ctrl+C` fuerza el cierre y detiene Claude. Cerrar la ventana con la X hace lo mismo.
- Una auditoría interrumpida queda como `Auditoria_..._EN_CURSO`.
- Si Windows pregunta "¿Desea terminar el trabajo por lotes?", responde lo que quieras: el servidor ya está cerrado.

## Usarlo en otro PC
1. Copia o clona el proyecto y ejecuta la instalación.
2. Averigua dónde está Claude en tu WSL:

   ```powershell
   wsl.exe -e bash -lc "command -v claude"
   ```

3. Pon esa ruta en `scripts\claude-wsl.cmd`:

   ```bat
   @echo off
   wsl.exe -e /home/TU_USUARIO/.local/bin/claude %*
   ```

4. En `config\deep-finder.config.json`, dentro de `claude`, usa la ruta relativa, válida en cualquier carpeta:

   ```json
   "comando": "scripts\\claude-wsl.cmd"
   ```

5. Comprueba el resultado:

   ```powershell
   npm run diagnostico
   ```

El diagnóstico indica cómo corregir cada aviso. Confirma que Claude existe en WSL, pero no que tenga la sesión iniciada:
eso se ve al usar **Procesar**.

## Problemas frecuentes
| Síntoma | Solución |
|---|---|
| "Falta compilar la interfaz web" | `npm --prefix frontend run build` y recarga la página |
| La interfaz no refleja un cambio de dependencias o de `vite.config.js` | Compila a mano: solo se vigilan `frontend\src` y `frontend\index.html` |
| El puerto está en uso | Cierra el otro programa o usa `--puerto` |
| La interfaz no compila y necesitas consultar auditorías | `npm run servidor` arranca sin compilar y sirve el último build, si existe |

## Desarrollo
| Comando | Qué hace |
|---|---|
| `npm run servidor` | API e interfaz ya compilada, sin diagnóstico ni navegador |
| `npm --prefix frontend run dev` | Interfaz con recarga en `http://127.0.0.1:5173` (necesita el servidor en marcha) |
| `npm test` | Pruebas del motor, la API y el lanzador |
| `npm --prefix frontend test` | Pruebas de la interfaz |
| `npm --prefix frontend run test:e2e` | Pruebas de extremo a extremo en Edge, con Vite y con el servidor unificado |
| `npm --prefix frontend run verificar` | Pruebas, compilación, recursos externos e integridad de los módulos |

El diseño de cada módulo está en `docs/`.
