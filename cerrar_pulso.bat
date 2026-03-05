@echo off
for /f "tokens=5" %%a in ('netstat -aon ^| findstr :5510 ^| findstr LISTENING') do (
  taskkill /F /PID %%a >nul 2>nul
)
echo Servidor Pulso Cambiario detenido (puerto 5510).
