$pythonCandidates = @(
  "$env:LOCALAPPDATA\Programs\Python\Python312\python.exe",
  "$env:LOCALAPPDATA\Programs\Python\Python313\python.exe"
)

$python = $pythonCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1

if (-not $python) {
  Write-Error "No se encontró Python en rutas conocidas."
  exit 1
}

$appDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$serverScript = Join-Path $appDir "local_server.py"

if (-not (Test-Path $serverScript)) {
  Write-Error "No se encontró local_server.py en $appDir"
  exit 1
}

$port = 5510
$hostIp = "0.0.0.0"
$lanIp = ([System.Net.Dns]::GetHostAddresses([System.Net.Dns]::GetHostName()) |
  Where-Object { $_.AddressFamily -eq [System.Net.Sockets.AddressFamily]::InterNetwork -and $_.IPAddressToString -notlike "127.*" } |
  Select-Object -First 1).IPAddressToString

Write-Host "Usando Python: $python"
Write-Host "Servidor local en http://127.0.0.1:$port/index.html"
if ($lanIp) {
  Write-Host "Servidor movil (misma Wi-Fi) en http://${lanIp}:$port/index.html"
}
Write-Host "Ctrl + C para detener"
& $python $serverScript --host $hostIp --port $port --directory $appDir
