@echo off
rem Lance la compilation Windows (Tauri 2) via PowerShell.
setlocal
cd /d "%~dp0\.."
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\build-windows.ps1" %*
if errorlevel 1 (
  echo.
  echo La compilation a echoue. Lisez les messages ci-dessus.
  exit /b 1
)
endlocal
