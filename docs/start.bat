@echo off
cd /d "%~dp0"
netstat -ano | findstr /C:":8787 " | findstr /C:"LISTENING" >nul 2>nul
if not errorlevel 1 (
  start "" "http://localhost:8787"
  exit /b 0
)
set OPEN_BROWSER=1
powershell -NoProfile -WindowStyle Hidden -Command "Start-Process -FilePath 'node' -ArgumentList 'server.mjs' -WorkingDirectory '%~dp0' -WindowStyle Hidden"
exit /b 0
