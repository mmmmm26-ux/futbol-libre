# Detiene el panel, el programador y cualquier producción en curso (con sus renders y FFmpeg).
# Lo ya terminado queda guardado; la etapa interrumpida se repite al continuar (el audio en caché no se paga otra vez).

. "$PSScriptRoot\comun.ps1"
New-Item -ItemType File -Force -Path $Bandera | Out-Null
$procs = @(Procesos-Panel)
foreach ($p in $procs) { & taskkill /PID $p.ProcessId /T /F | Out-Null }
Stop-ScheduledTask -TaskName $TareaPanel -ErrorAction SilentlyContinue
Start-Sleep -Seconds 2
$a = Leer-Ajustes
if (Panel-Activo ([int]$a.port)) { Fallo "Algo sigue escuchando en el puerto $($a.port)." }
elseif ($procs.Count) { Ok 'Cartoon Studio detenido.' }
else { Ok 'Cartoon Studio no estaba en marcha.' }
if ($Host.Name -eq 'ConsoleHost' -and -not $env:CS_SIN_PAUSA) { Start-Sleep -Seconds 2 }
