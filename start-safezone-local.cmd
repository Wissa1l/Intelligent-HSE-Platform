@echo off
setlocal

set "ROOT=%~dp0"

set "FRONTEND_DIR=%ROOT%"
set "EPI_DIR=%ROOT%backend-EPI\backend-epi-main"
set "EPI_VENV=%EPI_DIR%\app\.venv\Scripts\python.exe"
set "PARKING_DIR=%ROOT%backend-parking\backend-parking-main"
set "PARKING_VENV=%PARKING_DIR%\.venv\Scripts\python.exe"
set "WALKWAY_DIR=%ROOT%backend-walkway"

if not exist "%FRONTEND_DIR%\package.json" (
  echo [ERREUR] Frontend introuvable : "%FRONTEND_DIR%"
  exit /b 1
)

if not exist "%EPI_DIR%\app\main.py" (
  echo [ERREUR] Backend EPI introuvable : "%EPI_DIR%\app\main.py"
  exit /b 1
)

if not exist "%PARKING_DIR%\app\api.py" (
  echo [ERREUR] Backend parking introuvable : "%PARKING_DIR%\app\api.py"
  exit /b 1
)

if not exist "%WALKWAY_DIR%\app\main.py" (
  echo [ERREUR] Backend walkway introuvable : "%WALKWAY_DIR%\app\main.py"
  exit /b 1
)

if exist "%EPI_VENV%" (
  start "SafeZone EPI Backend" cmd /k ""%EPI_VENV%" -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload --reload-dir app"
) else (
  start "SafeZone EPI Backend" cmd /k "cd /d "%EPI_DIR%" && py -3.11 -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload --reload-dir app"
)

if exist "%PARKING_VENV%" (
  start "SafeZone Parking Backend" cmd /k ""%PARKING_VENV%" -m uvicorn app.api:app --host 0.0.0.0 --port 8002 --reload --reload-dir app"
) else (
  start "SafeZone Parking Backend" cmd /k "cd /d "%PARKING_DIR%" && py -3.11 -m uvicorn app.api:app --host 0.0.0.0 --port 8002 --reload --reload-dir app"
)

start "SafeZone Walkway Backend" cmd /k "cd /d "%WALKWAY_DIR%" && py -3.11 -m uvicorn app.main:app --host 0.0.0.0 --port 8001 --reload --reload-dir app"
start "SafeZone Frontend" cmd /k "cd /d "%FRONTEND_DIR%" && npm run dev"

echo SafeZone local demarre.
echo Frontend : http://localhost:8080
echo EPI      : http://localhost:8080/epi
echo Walkway  : http://localhost:8080/walkway
echo Parking  : http://localhost:8080/parking

endlocal
