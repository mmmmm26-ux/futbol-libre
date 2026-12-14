# Quita el inicio automático, el respaldo programado, la regla del firewall y los accesos directos.
# NO borra el repositorio, tus episodios, videos ni respaldos. Con -BorrarClaves borra también las claves guardadas.

param([switch]$BorrarClaves)
. "$PSScriptRoot\comun.ps1"
$env:CS_SIN_PAUSA = '1'
& "$PSScriptRoot\detener.ps1"
foreach ($t in @($TareaPanel, $TareaRespaldo)) { Unregister-ScheduledTask -TaskName $t -Confirm:$false -ErrorAction SilentlyContinue }
$lnks = @(
  (Join-Path ([Environment]::GetFolderPath('Startup')) 'Cartoon Studio.lnk'),
  (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Cartoon Studio.lnk'),
  (Join-Path ([Environment]::GetFolderPath('Programs')) 'Cartoon Studio')
)
foreach ($l in $lnks) { if (Test-Path $l) { Remove-Item $l -Recurse -Force } }
if (Get-NetFirewallRule -DisplayName 'Cartoon Studio - Panel' -ErrorAction SilentlyContinue) {
  Start-Process powershell.exe -Verb RunAs -Wait -ArgumentList @('-NoProfile', '-Command', "Remove-NetFirewallRule -DisplayName 'Cartoon Studio - Panel'")
}
if ($BorrarClaves -and (Test-Path $Secretos)) { Remove-Item $Secretos -Force; Ok 'Claves borradas.' }
Ok "Desinstalado. Tus datos siguen en $Proyecto."
