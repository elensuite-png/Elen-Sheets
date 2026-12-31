@echo off
rem Lance Elen Sheets en local : backend API + frontend sur http://localhost:8787
setlocal
cd /d "%~dp0\.."
if "%PORT%"=="" set PORT=8787
if "%HOST%"=="" set HOST=127.0.0.1
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 20 ou plus est requis : https://nodejs.org
  exit /b 1
)
echo Elen Sheets demarre sur http://%HOST%:%PORT%
node backend\server.js
endlocal
