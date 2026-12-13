# Arranca el panel (si no está en marcha) y lo abre en el navegador.

. "$PSScriptRoot\comun.ps1"
$a = Leer-Ajustes
$port = [int]$a.port
if (-not (Panel-Activo $port)) {
  $tarea = Get-ScheduledTask -TaskName $TareaPanel -ErrorAction SilentlyContinue
  if ($tarea) { Start-ScheduledTask -TaskName $TareaPanel }
  else { Start-Process powershell.exe -WindowStyle Hidden -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$PSScriptRoot\servicio.ps1`"") }
  for ($i = 0; $i -lt 60 -and -not (Panel-Activo $port); $i++) { Start-Sleep -Seconds 1 }
}
if (Panel-Activo $port) {
  Start-Process "http://localhost:$port"
} else {
  Write-Host "El panel no arrancó. Revisa los registros en $Proyecto\data\logs y ejecuta verificar.ps1." -ForegroundColor Red
  Read-Host 'Pulsa Enter para cerrar'
}
