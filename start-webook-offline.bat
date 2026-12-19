@echo off
setlocal
cd /d "%~dp0"

echo Starting WeBook (offline/local)...
echo.

where python >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Python was not found in PATH.
  echo Install Python or add it to PATH, then run this file again.
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] npm was not found in PATH.
  echo Install Node.js, then run this file again.
  pause
  exit /b 1
)

if not exist "backend\.env" (
  echo [ERROR] Missing backend\.env configuration.
  pause
  exit /b 1
)

echo [1/2] Starting Flask backend on http://127.0.0.1:5000 ...
start "WeBook Backend" cmd /k "cd /d ""%~dp0backend"" && python run.py"

echo [2/2] Starting Vite frontend on http://127.0.0.1:5173 ...
start "WeBook Frontend" cmd /k "cd /d ""%~dp0frontend"" && npm run dev -- --host 127.0.0.1 --port 5173 --strictPort"

timeout /t 3 /nobreak >nul
start "" "http://127.0.0.1:5173/login"

echo.
echo WeBook is starting.
echo - Login page: http://127.0.0.1:5173/login
echo - Backend health: http://127.0.0.1:5000/api/health
echo.
echo Keep both opened terminal windows running while testing.
echo If login fails, make sure MySQL is running and backend\.env matches it.
pause
