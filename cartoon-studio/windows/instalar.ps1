# ASISTENTE DE INSTALACIÓN DE CARTOON STUDIO PARA WINDOWS 10/11
# Ábrelo con doble clic en INSTALAR.cmd. Se puede repetir sin problema: lo ya hecho se conserva.
#
# Qué hace (te pregunta antes de cada cosa que cambie tu equipo):
#   1. Instala Node.js LTS y FFmpeg con winget (si faltan).
#   2. Descarga los medios del piloto (Git LFS) e instala las dependencias (npm ci).
#   3. Prepara el navegador que usa Remotion para renderizar.
#   4. Guarda tus claves cifradas (DPAPI) y crea el token del panel.
#   5. Opcional: abre el panel a tu wifi para usarlo desde el iPhone (regla de firewall solo para redes privadas).
#   6. Inicio automático al entrar en Windows, respaldo diario y accesos directos.
#   7. Arranca el panel y ejecuta la verificación final.
# No genera videos ni gasta créditos: los límites de gasto quedan en 0 hasta que tú los subas en el panel.

. "$PSScriptRoot\comun.ps1"
$Host.UI.RawUI.WindowTitle = 'Cartoon Studio - Instalación'
Write-Host ''
Write-Host '  CARTOON STUDIO - instalación en Windows' -ForegroundColor White
Write-Host "  Carpeta del proyecto: $Proyecto"
if ($Proyecto.Length -gt 60) { Aviso 'La ruta es larga; si npm falla por rutas largas, clona el repositorio en C:\CartoonStudio.' }

# ---------------------------------------------------------------------------
Paso '1/7 Programas necesarios'
Actualizar-Path
if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
  Fallo 'No encuentro winget. Instala «App Installer» desde Microsoft Store y vuelve a abrir INSTALAR.cmd.'
  Read-Host 'Enter para salir'; exit 1
}
function Instalar([string]$id, [string]$nombre) {
  Write-Host "  Instalando $nombre ..."
  & winget install --id $id -e --silent --accept-source-agreements --accept-package-agreements | Out-Host
  Actualizar-Path
}
$nodeOk = $false
if (Get-Command node -ErrorAction SilentlyContinue) {
  $v = (& node -p 'process.versions.node').Split('.')
  $nodeOk = ([int]$v[0] -gt 22) -or ([int]$v[0] -eq 22 -and [int]$v[1] -ge 13)
}
if (-not $nodeOk) { Instalar 'OpenJS.NodeJS.LTS' 'Node.js LTS' }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Fallo 'Node.js no quedó disponible. Cierra esta ventana, vuelve a abrir INSTALAR.cmd.'; Read-Host 'Enter para salir'; exit 1 }
Ok "Node.js $(& node -v)"
if (-not (Get-Command ffmpeg -ErrorAction SilentlyContinue)) { Instalar 'Gyan.FFmpeg' 'FFmpeg' }
if (Get-Command ffmpeg -ErrorAction SilentlyContinue) { Ok 'FFmpeg' } else { Fallo 'FFmpeg no quedó en el PATH. Cierra esta ventana y vuelve a abrir INSTALAR.cmd.'; Read-Host 'Enter para salir'; exit 1 }
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { Instalar 'Git.Git' 'Git' }
Ok 'Git'

# ---------------------------------------------------------------------------
Paso '2/7 Medios del piloto y dependencias'
Push-Location $Repo
try {
  & git lfs install | Out-Null
  & git lfs pull
  if ($LASTEXITCODE -eq 0) { Ok 'Medios de Git LFS descargados.' } else { Aviso 'git lfs pull falló: el video del piloto quedará como puntero (no impide producir).' }
} finally { Pop-Location }
if ((Npm @('ci', '--no-audit', '--no-fund')) -ne 0) { Fallo 'npm ci falló. Revisa el mensaje de arriba.'; Read-Host 'Enter para salir'; exit 1 }
Ok 'Dependencias instaladas.'

# ---------------------------------------------------------------------------
Paso '3/7 Navegador de render'
Push-Location $Proyecto
try { & npx remotion browser ensure | Out-Host } finally { Pop-Location }
if ($LASTEXITCODE -eq 0) { Ok 'Navegador listo.' } else { Aviso 'No se pudo preparar ahora; Remotion lo descargará en el primer render.' }

# ---------------------------------------------------------------------------
Paso '4/7 Claves (se guardan cifradas solo para tu usuario)'
& "$PSScriptRoot\configurar-claves.ps1" -Asistente
Write-Host '  Puedes cambiarlas cuando quieras: menú Inicio > Cartoon Studio > Claves.' -ForegroundColor Gray

# ---------------------------------------------------------------------------
Paso '5/7 Acceso desde el iPhone'
$a = Leer-Ajustes
Write-Host '  Para abrir el panel desde el iPhone, el equipo y el iPhone deben estar en la misma wifi.'
Write-Host '  El panel exige el token y bloquea 15 min tras 10 intentos fallidos. La conexión es HTTP sin cifrar:'
Write-Host '  úsalo solo en tu red de casa (para fuera de casa, ver docs\instalacion-windows.md: Tailscale).'
if (Preguntar '¿Permitir el acceso desde el iPhone en tu wifi?' $true) {
  $a.host = '0.0.0.0'
  $perfil = Get-NetConnectionProfile -ErrorAction SilentlyContinue | Where-Object { $_.IPv4Connectivity -eq 'Internet' } | Select-Object -First 1
  $cmds = @("Get-NetFirewallRule -DisplayName 'Cartoon Studio - Panel' -ErrorAction SilentlyContinue | Remove-NetFirewallRule",
    "New-NetFirewallRule -DisplayName 'Cartoon Studio - Panel' -Direction Inbound -Protocol TCP -LocalPort $($a.port) -Action Allow -Profile Private -RemoteAddress LocalSubnet | Out-Null")
  if ($perfil -and $perfil.NetworkCategory -eq 'Public') {
    Aviso "Tu red «$($perfil.Name)» está marcada como PÚBLICA: Windows bloquea el acceso desde otros equipos."
    if (Preguntar "¿Es tu wifi de casa y quieres marcarla como privada?" $true) { $cmds += "Set-NetConnectionProfile -InterfaceIndex $($perfil.InterfaceIndex) -NetworkCategory Private" }
  }
  Write-Host '  Windows pedirá permiso de administrador para crear la regla del firewall.'
  try {
    Start-Process powershell.exe -Verb RunAs -Wait -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ($cmds -join '; '))
    Ok 'Regla del firewall creada (solo redes privadas, solo tu subred).'
  } catch { Aviso 'No se concedió el permiso: el iPhone no podrá conectarse hasta crear la regla (vuelve a ejecutar INSTALAR.cmd).' }
  Write-Host '  Si Windows muestra «Firewall de Windows Defender bloqueó algunas características» para Node.js,' -ForegroundColor Gray
  Write-Host '  marca SOLO «Redes privadas» y pulsa «Permitir acceso».' -ForegroundColor Gray
} else { $a.host = '127.0.0.1' }
Guardar-Ajustes $a

# ---------------------------------------------------------------------------
Paso '6/7 Inicio automático, respaldo y accesos directos'
$ps = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$usuario = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$principal = New-ScheduledTaskPrincipal -UserId $usuario -LogonType Interactive -RunLevel Limited
$ajustesTarea = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
$accion = New-ScheduledTaskAction -Execute $ps -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$PSScriptRoot\servicio.ps1`"" -WorkingDirectory $Proyecto
try {
  Register-ScheduledTask -TaskName $TareaPanel -Action $accion -Trigger (New-ScheduledTaskTrigger -AtLogOn -User $usuario) -Principal $principal -Settings $ajustesTarea -Description 'Panel y programador de Cartoon Studio' -Force | Out-Null
  Ok 'El panel arrancará solo cada vez que entres en Windows (tarea programada).'
} catch {
  $sh = New-Object -ComObject WScript.Shell
  $l = $sh.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Startup')) 'Cartoon Studio.lnk'))
  $l.TargetPath = $ps; $l.Arguments = "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$PSScriptRoot\servicio.ps1`""; $l.WorkingDirectory = $Proyecto; $l.WindowStyle = 7; $l.Save()
  Ok 'El panel arrancará solo al entrar en Windows (carpeta Inicio).'
}

$dest = [string]$a.respaldo
if (-not $dest) {
  $od = $env:OneDrive
  if ($od) { $dest = Join-Path $od 'CartoonStudio-respaldo' } else { $dest = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'CartoonStudio-respaldo' }
}
$r = Read-Host "  Carpeta del respaldo diario [$dest]"
if (-not [string]::IsNullOrWhiteSpace($r)) { $dest = $r.Trim() }
$a.respaldo = $dest; Guardar-Ajustes $a
$accionR = New-ScheduledTaskAction -Execute $ps -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$PSScriptRoot\respaldo.ps1`"" -WorkingDirectory $Proyecto
try {
  Register-ScheduledTask -TaskName $TareaRespaldo -Action $accionR -Trigger (New-ScheduledTaskTrigger -Daily -At '13:15') -Principal $principal -Settings (New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries) -Description 'Respaldo diario de Cartoon Studio' -Force | Out-Null
  Ok "Respaldo diario a las 13:15 (o al encender el equipo si estaba apagado) en $dest"
} catch { Aviso "No se pudo programar el respaldo: ejecútalo a mano (menú Inicio > Cartoon Studio > Respaldo)." }

if (Preguntar '¿Evitar que el equipo entre en suspensión mientras está enchufado? (los renders se cortan si se suspende)' $true) {
  & powercfg /change standby-timeout-ac 0 | Out-Null
  Ok 'Suspensión desactivada con el equipo enchufado (la pantalla sí puede apagarse).'
}

$sh = New-Object -ComObject WScript.Shell
$menu = Join-Path ([Environment]::GetFolderPath('Programs')) 'Cartoon Studio'
New-Item -ItemType Directory -Force -Path $menu | Out-Null
function Acceso([string]$archivo, [string]$script, [bool]$oculto, [string]$desc) {
  $l = $sh.CreateShortcut($archivo)
  $l.TargetPath = $ps
  $estilo = ''; if ($oculto) { $estilo = '-WindowStyle Hidden ' }
  $l.Arguments = "-NoProfile $estilo-ExecutionPolicy Bypass -File `"$PSScriptRoot\$script`""
  $l.WorkingDirectory = $Proyecto; $l.Description = $desc
  $l.IconLocation = "$env:SystemRoot\System32\imageres.dll,18"
  $l.Save()
}
Acceso (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Cartoon Studio.lnk') 'iniciar.ps1' $false 'Abrir el panel de Cartoon Studio'
Acceso (Join-Path $menu 'Abrir panel.lnk') 'iniciar.ps1' $false 'Arranca (si hace falta) y abre el panel'
Acceso (Join-Path $menu 'Detener.lnk') 'detener.ps1' $false 'Detiene el panel y las producciones en curso'
Acceso (Join-Path $menu 'Verificar.lnk') 'verificar.ps1' $false 'Comprueba toda la instalación sin gastar'
Acceso (Join-Path $menu 'Claves y token.lnk') 'configurar-claves.ps1' $false 'Claves de Anthropic y ElevenLabs y token del panel'
Acceso (Join-Path $menu 'Actualizar.lnk') 'actualizar.ps1' $false 'Trae la última versión desde GitHub'
Acceso (Join-Path $menu 'Respaldo ahora.lnk') 'respaldo.ps1' $false 'Copia de seguridad inmediata'
Ok 'Accesos directos: escritorio «Cartoon Studio» y menú Inicio > Cartoon Studio.'

# ---------------------------------------------------------------------------
Paso '7/7 Arranque y verificación'
$env:CS_SIN_PAUSA = '1'
& "$PSScriptRoot\detener.ps1"
$tarea = Get-ScheduledTask -TaskName $TareaPanel -ErrorAction SilentlyContinue
if ($tarea) { Start-ScheduledTask -TaskName $TareaPanel } else { Start-Process $ps -WindowStyle Hidden -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$PSScriptRoot\servicio.ps1`"") }
for ($i = 0; $i -lt 90 -and -not (Panel-Activo ([int]$a.port)); $i++) { Start-Sleep -Seconds 1 }
if (Panel-Activo ([int]$a.port)) { Ok "Panel en marcha: http://localhost:$($a.port)" } else { Fallo "El panel no arrancó; mira $Proyecto\data\logs" }

& "$PSScriptRoot\verificar.ps1"

$s = Leer-Secretos
Write-Host ''
Write-Host '  LISTO.' -ForegroundColor Green
Write-Host "  En este equipo:   http://localhost:$($a.port)"
if ($a.host -eq '0.0.0.0') {
  $ip = IP-Local
  Write-Host "  En el iPhone:     http://${ip}:$($a.port)   (misma wifi; Safari > Compartir > Agregar a pantalla de inicio)" -ForegroundColor White
}
if ($s.ContainsKey('DASHBOARD_TOKEN')) { Write-Host "  Token del panel:  $(A-Texto $s['DASHBOARD_TOKEN'])" -ForegroundColor White }
Write-Host '  Los límites de gasto están en 0: nada se paga hasta que los subas en Producir (con tu nombre y AUTORIZO GASTO).'
Read-Host '  Pulsa Enter para cerrar'
