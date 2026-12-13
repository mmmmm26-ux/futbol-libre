# Trae la última versión de Cartoon Studio desde GitHub sin perder tus datos.
# 1) detiene el panel; 2) guarda tus cambios locales en un commit LOCAL (no se sube a ningún sitio);
# 3) fusiona la rama remota; 4) descarga los medios LFS; 5) reinstala dependencias si cambiaron; 6) arranca.

. "$PSScriptRoot\comun.ps1"
Actualizar-Path
$env:CS_SIN_PAUSA = '1'
& "$PSScriptRoot\detener.ps1"

Push-Location $Repo
try {
  if (-not (& git config user.email)) { & git config user.email 'cartoon-studio@localhost'; & git config user.name 'Cartoon Studio (equipo local)' }
  $antes = (Get-FileHash (Join-Path $Proyecto 'package-lock.json')).Hash
  if (& git status --porcelain) {
    & git add -A
    & git commit -q -m "Datos locales de producción ($(Get-Date -Format 'yyyy-MM-dd HH:mm'))"
    Ok 'Cambios locales guardados en un commit local.'
  }
  & git pull --no-rebase --no-edit origin $Rama
  if ($LASTEXITCODE -ne 0) {
    try { & git merge --abort } catch { }
    Fallo 'La actualización choca con cambios locales. No se cambió nada. Pide ayuda con el mensaje de arriba.'
    exit 1
  }
  & git lfs pull
  $despues = (Get-FileHash (Join-Path $Proyecto 'package-lock.json')).Hash
  if ($antes -ne $despues) { Paso 'Dependencias nuevas'; if ((Npm @('ci')) -ne 0) { Fallo 'npm ci falló.'; exit 1 } }
  Ok 'Actualizado.'
} finally { Pop-Location }

& "$PSScriptRoot\iniciar.ps1"
