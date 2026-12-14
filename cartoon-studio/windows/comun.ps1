# Cartoon Studio en Windows: funciones compartidas por los demás scripts.
# Las claves se guardan cifradas con DPAPI (solo tu usuario de Windows en este equipo puede leerlas)
# en %LOCALAPPDATA%\CartoonStudio\secretos.xml. Nunca se escriben en el repositorio.

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }   # la fábrica escribe en UTF-8 (tildes, ✓ ✖)
$Proyecto = Split-Path -Parent $PSScriptRoot            # ...\cartoon-studio
$Repo = Split-Path -Parent $Proyecto                    # raíz del repositorio
$Local = Join-Path $env:LOCALAPPDATA 'CartoonStudio'
$Secretos = Join-Path $Local 'secretos.xml'
$Ajustes = Join-Path $Local 'ajustes.json'
$Bandera = Join-Path $Local 'detener.flag'
$TareaPanel = 'Cartoon Studio - Panel'
$TareaRespaldo = 'Cartoon Studio - Respaldo'
$Rama = 'claude/charming-dirac-itwr74'
New-Item -ItemType Directory -Force -Path $Local | Out-Null

function Paso([string]$t) { Write-Host ''; Write-Host "== $t ==" -ForegroundColor Cyan }
function Ok([string]$t) { Write-Host "  [OK] $t" -ForegroundColor Green }
function Aviso([string]$t) { Write-Host "  [!]  $t" -ForegroundColor Yellow }
function Fallo([string]$t) { Write-Host "  [X]  $t" -ForegroundColor Red }

function Preguntar([string]$texto, [bool]$porDefecto = $true) {
  $op = 'S/n'; if (-not $porDefecto) { $op = 's/N' }
  $r = Read-Host "  $texto [$op]"
  if ([string]::IsNullOrWhiteSpace($r)) { return $porDefecto }
  return $r.Trim().ToLower().StartsWith('s')
}

function Actualizar-Path {
  $m = [Environment]::GetEnvironmentVariable('Path', 'Machine')
  $u = [Environment]::GetEnvironmentVariable('Path', 'User')
  $links = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Links'
  $env:Path = "$m;$u;$links"
}

function Leer-Ajustes {
  $def = [pscustomobject]@{ host = '127.0.0.1'; port = 4310; programador = $true; respaldo = '' }
  if (-not (Test-Path $Ajustes)) { return $def }
  $a = Get-Content $Ajustes -Raw -Encoding UTF8 | ConvertFrom-Json
  foreach ($p in $def.PSObject.Properties) { if (-not ($a.PSObject.Properties.Name -contains $p.Name)) { $a | Add-Member -NotePropertyName $p.Name -NotePropertyValue $p.Value } }
  return $a
}
function Guardar-Ajustes($a) { $a | ConvertTo-Json | Set-Content -Path $Ajustes -Encoding UTF8 }

# Deja el archivo accesible solo para el usuario actual.
function Proteger-Archivo([string]$f) {
  $sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  & icacls $f /inheritance:r /grant:r "*${sid}:(F)" | Out-Null
}

function Leer-Secretos {
  if (Test-Path $Secretos) { return Import-Clixml $Secretos }   # hashtable: nombre -> SecureString
  return @{}
}
function Guardar-Secretos([hashtable]$h) {
  $h | Export-Clixml -Path $Secretos
  Proteger-Archivo $Secretos
}
function A-Texto([System.Security.SecureString]$ss) { return [System.Net.NetworkCredential]::new('', $ss).Password }

# Token legible para escribirlo en el iPhone: 6 grupos de 4 caracteres sin letras ambiguas (~119 bits).
function Nuevo-Token {
  $alfabeto = 'abcdefghjkmnpqrstuvwxyz23456789'
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  $grupos = @()
  for ($g = 0; $g -lt 6; $g++) {
    $s = ''
    while ($s.Length -lt 4) {
      $b = New-Object byte[] 1; $rng.GetBytes($b)
      if ($b[0] -lt 248) { $s += $alfabeto[$b[0] % 31] }   # 248 = 31*8: sin sesgo
    }
    $grupos += $s
  }
  return ($grupos -join '-')
}

# Pone las claves y ajustes en el entorno de ESTE proceso (y de los procesos que lance).
function Cargar-Entorno {
  $s = Leer-Secretos
  foreach ($k in @('ELEVENLABS_API_KEY', 'ANTHROPIC_API_KEY', 'DASHBOARD_TOKEN')) {
    if ($s.ContainsKey($k)) { Set-Item -Path "env:$k" -Value (A-Texto $s[$k]) }
  }
  $a = Leer-Ajustes
  $env:DASHBOARD_HOST = [string]$a.host
  $env:DASHBOARD_PORT = [string]$a.port
  if ($a.programador) { $env:FACTORY_SCHEDULER = '1' } else { Remove-Item env:FACTORY_SCHEDULER -ErrorAction SilentlyContinue }
}

function IP-Local {
  $c = Get-NetIPConfiguration -ErrorAction SilentlyContinue | Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' } | Select-Object -First 1
  if ($c) { return $c.IPv4Address[0].IPAddress }
  return $null
}

function Panel-Activo([int]$port) {
  return [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
}

function Procesos-Panel {
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine -like '*server.ts*' -and $_.CommandLine -like "*$Proyecto*" }
}

function Npm([string[]]$argumentos) {
  Push-Location $Proyecto
  try { & npm @argumentos; return $LASTEXITCODE } finally { Pop-Location }
}
