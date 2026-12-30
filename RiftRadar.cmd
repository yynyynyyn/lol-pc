@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -Command "try { $null=Invoke-RestMethod 'http://127.0.0.1:17654/state' -TimeoutSec 2; exit 0 } catch { exit 1 }"
if not errorlevel 1 (
  node --input-type=module -e "import {openWindow} from './server/desk-window.mjs';openWindow()"
  exit /b
)
node server\desk.mjs --open
if errorlevel 1 pause
