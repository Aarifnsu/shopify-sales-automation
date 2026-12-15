@echo off
rem Shared launcher. Usage: launch.bat live   OR   launch.bat demo
setlocal
cd /d "%~dp0"

set "MODE=%~1"
if "%MODE%"=="" set "MODE=demo"

set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY (
  where python >nul 2>nul && set "PY=python"
)
if not defined PY (
  echo [ERROR] Python 3 not found. Install it from https://www.python.org/downloads/
  echo         During install, tick "Add python.exe to PATH".
  pause
  exit /b 1
)

if not exist ".venv\Scripts\python.exe" (
  echo Creating Python environment, first run only...
  %PY% -m venv .venv
  if errorlevel 1 (
    echo [ERROR] Could not create .venv
    pause
    exit /b 1
  )
)

echo Checking required packages...
".venv\Scripts\python.exe" -m pip install -q -r backend\requirements.txt
if errorlevel 1 (
  echo [ERROR] Package install failed. Check your internet connection.
  pause
  exit /b 1
)

set "DASHBOARD_MODE=%MODE%"
echo Starting dashboard in %MODE% mode...
start "" cmd /c "timeout /t 3 /nobreak >nul & start http://127.0.0.1:5000"
".venv\Scripts\python.exe" backend\app.py
if errorlevel 1 pause
