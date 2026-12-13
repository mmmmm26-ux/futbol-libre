# Mantiene el panel (y el programador del lote diario) en marcha. Lo lanza la tarea programada
# «Cartoon Studio - Panel» al iniciar sesión; no hace falta abrirlo a mano.
# Si el proceso se cae, lo reinicia. Para detenerlo de verdad, usa detener.ps1.

. "$PSScriptRoot\comun.ps1"
Actualizar-Path
Cargar-Entorno
if (Test-Path $Bandera) { Remove-Item $Bandera -Force }

$port = [int]$env:DASHBOARD_PORT
if (Panel-Activo $port) { Write-Host "El panel ya está en marcha en el puerto $port."; exit 0 }

$logs = Join-Path $Proyecto 'data\logs'
New-Item -ItemType Directory -Force -Path $logs | Out-Null
Get-ChildItem $logs -Filter 'panel-*' -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-30) } | Remove-Item -Force

$node = (Get-Command node -ErrorAction Stop).Source
$tsx = Join-Path $Proyecto 'node_modules\tsx\dist\cli.mjs'
$server = Join-Path $Proyecto 'dashboard\server\server.ts'
$fallos = 0
while ($true) {
  $marca = Get-Date -Format 'yyyyMMdd-HHmmss'
  $p = Start-Process -FilePath $node -ArgumentList @("`"$tsx`"", "`"$server`"") -WorkingDirectory $Proyecto -NoNewWindow -PassThru `
    -RedirectStandardOutput (Join-Path $logs "panel-$marca.log") -RedirectStandardError (Join-Path $logs "panel-$marca.err.log")
  $inicio = Get-Date
  $p.WaitForExit()
  if (Test-Path $Bandera) { Remove-Item $Bandera -Force; break }
  if (((Get-Date) - $inicio).TotalMinutes -gt 10) { $fallos = 0 }
  $fallos++
  Start-Sleep -Seconds ([Math]::Min(60, 5 * $fallos))
}
