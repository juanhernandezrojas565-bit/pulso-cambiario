@echo off
setlocal

set "APP_DIR=C:\Users\jfr99\OneDrive\Desktop\bcv"
set "PORT=5510"
set "HOST=0.0.0.0"
set "LAN_IP="

set "PY312=%LOCALAPPDATA%\Programs\Python\Python312\python.exe"
set "PY313=%LOCALAPPDATA%\Programs\Python\Python313\python.exe"
set "PYEXE="

if exist "%PY312%" set "PYEXE=%PY312%"
if exist "%PY313%" set "PYEXE=%PY313%"

if "%PYEXE%"=="" (
  echo No se encontro Python en AppData.
  pause
  exit /b 1
)

if not exist "%APP_DIR%\index.html" (
  echo No existe index.html en:
  echo %APP_DIR%
  pause
  exit /b 1
)

if not exist "%APP_DIR%\local_server.py" (
  echo No existe local_server.py en:
  echo %APP_DIR%
  pause
  exit /b 1
)

for /f "tokens=5" %%a in ('netstat -aon ^| findstr :%PORT% ^| findstr LISTENING') do (
  taskkill /F /PID %%a >nul 2>nul
)
timeout /t 1 >nul

for /f %%i in ('"%PYEXE%" -c "import socket;s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM);s.connect(('8.8.8.8',80));print(s.getsockname()[0]);s.close()" 2^>nul') do set "LAN_IP=%%i"

start "" "http://127.0.0.1:%PORT%/index.html"
echo Iniciando Pulso Cambiario en http://127.0.0.1:%PORT%/index.html
if not "%LAN_IP%"=="" echo Abre en tu movil (misma Wi-Fi): http://%LAN_IP%:%PORT%/index.html
echo Carpeta servida: %APP_DIR%
echo Presiona Ctrl + C para detener el servidor.
"%PYEXE%" "%APP_DIR%\local_server.py" --host %HOST% --port %PORT% --directory "%APP_DIR%"

endlocal
