@echo off
setlocal

set "ROOT=%~dp0"
set "BACKEND_APP=%ROOT%backend-parking\backend-parking-main\app"

if not exist "%BACKEND_APP%\api.py" (
  echo [ERREUR] Backend parking introuvable: "%BACKEND_APP%"
  exit /b 1
)

start "SafeZone Parking Backend" cmd /k ""cd /d "%BACKEND_APP%" && py -3 -m uvicorn api:app --host 0.0.0.0 --port 8002 --reload""
start "SafeZone Frontend" cmd /k ""cd /d "%ROOT%" && npm run dev""

echo SafeZone parking local demarre.
echo Frontend: http://localhost:8080/parking
echo Backend:  http://localhost:8002/health

endlocal
