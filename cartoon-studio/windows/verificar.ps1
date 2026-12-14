# Verificación final de la instalación. No gasta créditos: las APIs se prueban con endpoints gratuitos
# (listar modelos) y los episodios se estiman en modo sin gasto.
# El resultado se guarda en data\logs\verificacion-<fecha>.txt

. "$PSScriptRoot\comun.ps1"
Actualizar-Path
Cargar-Entorno
$ErrorActionPreference = 'Continue'
$logs = Join-Path $Proyecto 'data\logs'
New-Item -ItemType Directory -Force -Path $logs | Out-Null
$informe = Join-Path $logs "verificacion-$(Get-Date -Format 'yyyyMMdd-HHmmss').txt"
Start-Transcript -Path $informe | Out-Null

$resultado = [ordered]@{}
function Anotar([string]$n, [bool]$bien, [string]$detalle) {
  $resultado[$n] = $bien
  if ($bien) { Ok "$n $detalle" } else { Fallo "$n $detalle" }
}

$a = Leer-Ajustes
$port = [int]$a.port
Push-Location $Proyecto
try {
  Paso 'Diagnóstico (herramientas, claves, límites, datos, APIs gratis)'
  & npm run -s factory -- doctor --online --panel "http://127.0.0.1:$port"
  Anotar 'Diagnóstico' ($LASTEXITCODE -eq 0) ''

  Paso 'Tipos de TypeScript'
  & npx tsc --noEmit
  Anotar 'TypeScript' ($LASTEXITCODE -eq 0) ''

  Paso 'Pruebas automáticas (sin red ni créditos)'
  & npm test 2>&1 | Select-String -Pattern '^# (tests|pass|fail)'
  Anotar 'Pruebas' ($LASTEXITCODE -eq 0) ''

  Paso 'Validación de un episodio'
  & npm run -s factory -- validate series/voz-tumba/episodes/ep01-la-voz-debajo-de-la-tumba.json
  Anotar 'Validación' ($LASTEXITCODE -eq 0) ''

  Paso 'Estimación sin gasto (debe dar 0 créditos: todo está en caché)'
  $env:FACTORY_OFFLINE = '1'
  $est = & npm run -s factory -- estimate series/dona-tere/episodes/ep01-dos-de-queso.json 2>&1 | Out-String
  Remove-Item env:FACTORY_OFFLINE
  Write-Host $est
  Anotar 'Caché de audio' ($est -match 'gastar: ~0\b') ''
} finally { Pop-Location }

Paso 'Servicio, red y respaldo'
Anotar 'Panel en marcha' (Panel-Activo $port) "(puerto $port)"
$t = Get-ScheduledTask -TaskName $TareaPanel -ErrorAction SilentlyContinue
$inicio = Join-Path ([Environment]::GetFolderPath('Startup')) 'Cartoon Studio.lnk'
Anotar 'Inicio automático' ([bool]$t -or (Test-Path $inicio)) $(if ($t) { '(tarea programada)' } elseif (Test-Path $inicio) { '(carpeta Inicio)' } else { '' })
Anotar 'Respaldo diario programado' ([bool](Get-ScheduledTask -TaskName $TareaRespaldo -ErrorAction SilentlyContinue)) ''
if ($a.host -eq '0.0.0.0') {
  $ip = IP-Local
  $regla = Get-NetFirewallRule -DisplayName 'Cartoon Studio - Panel' -ErrorAction SilentlyContinue
  Anotar 'Regla del firewall (red privada)' ([bool]$regla) ''
  $perfil = (Get-NetConnectionProfile -ErrorAction SilentlyContinue | Select-Object -First 1).NetworkCategory
  Anotar 'Red marcada como privada' ($perfil -ne 'Public') "($perfil)"
  if ($ip) {
    try { $r = Invoke-WebRequest "http://${ip}:$port/" -UseBasicParsing -TimeoutSec 5; Anotar 'Panel accesible en la red' ($r.StatusCode -eq 200) "(http://${ip}:$port)" }
    catch { Anotar 'Panel accesible en la red' $false "(http://${ip}:$port) $($_.Exception.Message)" }
  }
} else { Aviso 'El panel solo escucha en este equipo (sin acceso desde el iPhone). Cámbialo con instalar.ps1.' }
try { $r = Invoke-WebRequest "http://127.0.0.1:$port/api/overview" -UseBasicParsing -TimeoutSec 5; Anotar 'La API exige token' $false '(respondió sin token)' }
catch { Anotar 'La API exige token' ($_.Exception.Response.StatusCode.value__ -eq 401) '' }

$malos = @($resultado.GetEnumerator() | Where-Object { -not $_.Value })
Write-Host ''
if ($malos.Count -eq 0) { Write-Host 'TODO CORRECTO.' -ForegroundColor Green }
else { Write-Host "$($malos.Count) comprobación(es) con problemas: $(($malos | ForEach-Object { $_.Key }) -join ', ')" -ForegroundColor Red }
Write-Host "Informe guardado en $informe"
Stop-Transcript | Out-Null
if ($Host.Name -eq 'ConsoleHost') { Read-Host 'Pulsa Enter para cerrar' | Out-Null }
