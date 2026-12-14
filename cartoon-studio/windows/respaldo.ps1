# Copia de seguridad de todo lo que produce la fábrica: episodios, guiones, producciones, audio en caché,
# videos, configuración y base de datos. Copia aditiva: nunca borra nada en el destino.
# La tarea «Cartoon Studio - Respaldo» la ejecuta cada día; también puedes lanzarla a mano.

param([string]$Destino)
. "$PSScriptRoot\comun.ps1"
Actualizar-Path
$a = Leer-Ajustes
if (-not $Destino) { $Destino = [string]$a.respaldo }
if (-not $Destino) { $Destino = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'CartoonStudio-respaldo' }
New-Item -ItemType Directory -Force -Path $Destino | Out-Null

Push-Location $Proyecto
try { & npm run -s factory -- db backup | Out-Null } finally { Pop-Location }

$carpetas = @('series', 'productions', 'entregas', 'public\generated', 'config', 'data', 'out\writer')
$errores = 0
foreach ($c in $carpetas) {
  $src = Join-Path $Proyecto $c
  if (-not (Test-Path $src)) { continue }
  & robocopy $src (Join-Path $Destino $c) /E /R:1 /W:1 /NP /NFL /NDL /NJH /NJS /XF '*.lock' 'factory.db-wal' 'factory.db-shm' | Out-Null
  if ($LASTEXITCODE -ge 8) { $errores++; Fallo "No se pudo copiar $c (robocopy $LASTEXITCODE)." }
}
$linea = "$(Get-Date -Format s)  respaldo en $Destino  ($errores error(es))"
Add-Content -Path (Join-Path $Destino 'respaldos.log') -Value $linea -Encoding UTF8
if ($errores) { exit 1 }
Ok "Respaldo completo en $Destino"
