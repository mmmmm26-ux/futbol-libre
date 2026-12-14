# Guarda, cambia o borra las claves de Anthropic y ElevenLabs y el token del panel.
# Se guardan cifradas con DPAPI en %LOCALAPPDATA%\CartoonStudio\secretos.xml (solo tu usuario puede leerlas).
# Uso: configurar-claves.ps1            (menú)
#      configurar-claves.ps1 -Asistente (pregunta todo en orden; lo usa instalar.ps1)

param([switch]$Asistente)
. "$PSScriptRoot\comun.ps1"

function Pedir-Clave([string]$nombre, [string]$donde, [string]$prefijo) {
  Write-Host ''
  Write-Host "  $donde" -ForegroundColor Gray
  $ss = Read-Host "  Pega la clave $nombre (no se verá; Enter vacío = no cambiar)" -AsSecureString
  if ($ss.Length -eq 0) { return $null }
  $txt = A-Texto $ss
  if ($prefijo -and -not $txt.StartsWith($prefijo)) { Aviso "La clave no empieza por «$prefijo». Se guarda igual; verificar.ps1 dirá si funciona." }
  return $ss
}

function Guardar([string]$k, $ss) {
  $s = Leer-Secretos
  $s[$k] = $ss
  Guardar-Secretos $s
  Ok "$k guardada (cifrada)."
}

function Mostrar-Token {
  $s = Leer-Secretos
  if (-not $s.ContainsKey('DASHBOARD_TOKEN')) { Aviso 'Todavía no hay token.'; return }
  $t = A-Texto $s['DASHBOARD_TOKEN']
  Write-Host ''
  Write-Host "  Token del panel:  $t" -ForegroundColor White
  try { Set-Clipboard -Value $t; Write-Host '  (copiado al portapapeles)' -ForegroundColor Gray } catch { }
}

function Nuevo-TokenPanel {
  Guardar 'DASHBOARD_TOKEN' (ConvertTo-SecureString (Nuevo-Token) -AsPlainText -Force)
  Mostrar-Token
  Write-Host '  Las sesiones abiertas con el token anterior dejarán de funcionar.' -ForegroundColor Gray
}

function Reiniciar-SiActivo {
  $a = Leer-Ajustes
  if (Panel-Activo ([int]$a.port)) {
    Write-Host '  Reiniciando el panel para aplicar los cambios...'
    $env:CS_SIN_PAUSA = '1'
    & "$PSScriptRoot\detener.ps1"
    & "$PSScriptRoot\iniciar.ps1"
  }
}

$anthropic = 'Consíguela en https://platform.claude.com -> API keys. El gasto real lo limitan los topes del panel (por defecto 0).'
$eleven = 'Consíguela en https://elevenlabs.io -> Developers -> API keys. Permisos mínimos: Text to Speech, Sound Effects, Music y Voices (lectura).'

if ($Asistente) {
  $s = Leer-Secretos
  if (-not $s.ContainsKey('DASHBOARD_TOKEN')) { Nuevo-TokenPanel } else { Ok 'Ya hay un token del panel (se conserva).' }
  $ss = Pedir-Clave 'de Anthropic (guionista automático)' $anthropic 'sk-ant-'; if ($ss) { Guardar 'ANTHROPIC_API_KEY' $ss }
  $ss = Pedir-Clave 'de ElevenLabs (voces, efectos y música)' $eleven 'sk_'; if ($ss) { Guardar 'ELEVENLABS_API_KEY' $ss }
  return
}

while ($true) {
  $s = Leer-Secretos
  $estado = { param($k) if ($s.ContainsKey($k)) { 'guardada' } else { 'NO definida' } }
  Write-Host ''
  Write-Host 'CARTOON STUDIO - CLAVES' -ForegroundColor Cyan
  Write-Host "  1. Clave de Anthropic     ($(& $estado 'ANTHROPIC_API_KEY'))"
  Write-Host "  2. Clave de ElevenLabs    ($(& $estado 'ELEVENLABS_API_KEY'))"
  Write-Host '  3. Mostrar el token del panel'
  Write-Host '  4. Crear un token nuevo para el panel'
  Write-Host '  5. Borrar una clave'
  Write-Host '  0. Salir'
  switch (Read-Host '  Opción') {
    '1' { $ss = Pedir-Clave 'de Anthropic' $anthropic 'sk-ant-'; if ($ss) { Guardar 'ANTHROPIC_API_KEY' $ss; Reiniciar-SiActivo } }
    '2' { $ss = Pedir-Clave 'de ElevenLabs' $eleven 'sk_'; if ($ss) { Guardar 'ELEVENLABS_API_KEY' $ss; Reiniciar-SiActivo } }
    '3' { Mostrar-Token }
    '4' { if (Preguntar '¿Seguro? Tendrás que volver a entrar en el iPhone.' $false) { Nuevo-TokenPanel; Reiniciar-SiActivo } }
    '5' {
      $k = Read-Host '  ¿Cuál? (anthropic / elevenlabs)'
      $n = @{ anthropic = 'ANTHROPIC_API_KEY'; elevenlabs = 'ELEVENLABS_API_KEY' }[$k.Trim().ToLower()]
      if ($n -and $s.ContainsKey($n)) { $s.Remove($n); Guardar-Secretos $s; Ok "$n borrada."; Reiniciar-SiActivo } else { Aviso 'Nada que borrar.' }
    }
    '0' { return }
    default { }
  }
}
