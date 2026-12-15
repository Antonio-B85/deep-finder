@echo off
rem Abre Deep Finder en http://127.0.0.1:4790 (solo bajo demanda). Para cerrarlo: Ctrl+C en esta ventana.
setlocal
title Deep Finder
cd /d "%~dp0.."
where node >nul 2>nul
if errorlevel 1 (
  echo No se encontro Node.js. Instala la version 20 o superior y vuelve a intentarlo.
  pause
  exit /b 1
)
node "engine\src\operacion\lanzar.js" %*
set "CODIGO=%ERRORLEVEL%"
if "%CODIGO%"=="0" exit /b 0
if "%CODIGO%"=="130" exit /b 130
echo.
echo Deep Finder no pudo continuar (codigo %CODIGO%). Revisa el mensaje anterior.
pause
exit /b %CODIGO%
