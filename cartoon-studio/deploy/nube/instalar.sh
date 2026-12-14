#!/usr/bin/env bash
# Instalador de Cartoon Studio para un servidor Ubuntu 24.04 (x86-64 o ARM64).
# Se puede volver a ejecutar sin perder datos (idempotente).
#
#   sudo bash instalar.sh [archivo-de-ajustes]
#
# El archivo de ajustes (opcional; lo escribe cloud-init.yaml) puede definir:
#   CS_MODO=tailscale|publico|local   (por defecto tailscale)
#   TS_AUTHKEY=tskey-auth-...         clave de un solo uso para unir el servidor a tu Tailscale
#   CS_TOKEN=...                      contraseña del panel (mín. 16 caracteres). Vacío = se genera
#   CS_DOMINIO=panel.midominio.com    solo en modo publico
#   CS_RAMA=claude/charming-dirac-itwr74
#   CS_TZ=America/El_Salvador
set -euo pipefail

AJUSTES=${1:-}
if [ -n "$AJUSTES" ] && [ -f "$AJUSTES" ]; then set -a; . "$AJUSTES"; set +a; fi
case "${TS_AUTHKEY:-}" in *PEGA-AQUI*) echo "Aviso: TS_AUTHKEY sigue con el texto de ejemplo; no la uso."; TS_AUTHKEY= ;; esac
case "${CS_TOKEN:-}" in elige-una-contrasena*) echo "Aviso: CS_TOKEN sigue con el texto de ejemplo; genero uno (míralo con: sudo cs token)."; CS_TOKEN= ;; esac
CS_MODO=${CS_MODO:-tailscale}
CS_RAMA=${CS_RAMA:-claude/charming-dirac-itwr74}
CS_TZ=${CS_TZ:-America/El_Salvador}
CS_REPO_URL=${CS_REPO_URL:-https://github.com/mmmmm26-ux/futbol-libre.git}
BASE=/opt/cartoon-studio
REPO=$BASE/repo

paso() { echo; echo "==> $*"; }
falla() { echo "ERROR: $*" >&2; exit 1; }

[ "$(id -u)" = 0 ] || falla "Ejecuta como root (sudo bash instalar.sh)."
. /etc/os-release
[ "${ID:-}" = ubuntu ] || echo "Aviso: probado en Ubuntu 24.04; este sistema es ${PRETTY_NAME:-desconocido}."
case "$(dpkg --print-architecture)" in amd64|arm64) ;; *) falla "Arquitectura no admitida: $(dpkg --print-architecture)";; esac
case "$CS_MODO" in tailscale|publico|local) ;; *) falla "CS_MODO debe ser tailscale, publico o local.";; esac
[ "$CS_MODO" != publico ] || [ -n "${CS_DOMINIO:-}" ] || falla "En modo publico define CS_DOMINIO."

RAM_MB=$(free -m | awk '/^Mem:/{print $2}')
CPUS=$(nproc)
DISCO_GB=$(df -BG --output=avail / | tail -1 | tr -dc 0-9)
echo "Servidor: $CPUS vCPU, $RAM_MB MB de RAM, $DISCO_GB GB libres, modo $CS_MODO."
[ "$RAM_MB" -ge 3500 ] || echo "Aviso: con menos de 4 GB de RAM el render puede fallar."
[ "$DISCO_GB" -ge 15 ] || falla "Hacen falta al menos 15 GB libres."

paso "1/8 Paquetes del sistema (Docker, Git, cortafuegos)"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q docker.io docker-compose-v2 docker-buildx git git-lfs ufw curl ca-certificates unattended-upgrades cron
systemctl enable --now docker cron
git lfs install --system >/dev/null

paso "2/8 Memoria de intercambio (swap)"
if [ "$(swapon --show --noheadings | wc -l)" -eq 0 ] && [ "$RAM_MB" -lt 12000 ]; then
  fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  echo "Swap de 4 GB creada."
else
  echo "Ya hay swap (o RAM de sobra): no cambio nada."
fi
timedatectl set-timezone "$CS_TZ" 2>/dev/null || true

paso "3/8 Código de Cartoon Studio"
mkdir -p "$BASE"; chmod 755 "$BASE"
if [ -d "$REPO/.git" ]; then
  echo "Ya existe $REPO: no lo toco (para actualizar: sudo cs actualizar)."
else
  git clone --branch "$CS_RAMA" --single-branch "$CS_REPO_URL" "$REPO"
fi
git -C "$REPO" lfs pull

paso "4/8 Ajustes y secretos (fuera de Git, permisos 600)"
ENVF=$BASE/panel.env
if [ ! -f "$ENVF" ]; then
  if [ -n "${CS_TOKEN:-}" ]; then
    [ "${#CS_TOKEN}" -ge 16 ] || falla "CS_TOKEN debe tener al menos 16 caracteres."
    printf '%s' "$CS_TOKEN" | grep -q '^[A-Za-z0-9._~-]*$' || falla "CS_TOKEN solo admite letras, números, punto, guion y guion bajo."
    TOKEN=$CS_TOKEN
  else
    TOKEN=$(tr -dc 'abcdefghjkmnpqrstuvwxyz23456789' </dev/urandom | head -c 24 | sed 's/.\{4\}/&-/g; s/-$//')
  fi
  umask 077
  cat > "$ENVF" <<EOF
# Secretos del panel de Cartoon Studio. No lo subas a ningún sitio.
# Las claves de Anthropic y ElevenLabs se guardan mejor desde el panel (Más → Configuración).
DASHBOARD_TOKEN=$TOKEN
EOF
  umask 022
fi
chmod 600 "$ENVF"
cat > $BASE/cs.conf <<EOF
CS_MODO=$CS_MODO
CS_DOMINIO=${CS_DOMINIO:-}
CS_RAMA=$CS_RAMA
CS_TZ=$CS_TZ
CS_CONCURRENCY=$CPUS
EOF
ln -sf "$REPO/cartoon-studio/deploy/nube/cs" /usr/local/bin/cs
chmod 755 "$REPO/cartoon-studio/deploy/nube/cs"

paso "5/8 Cortafuegos"
ufw allow OpenSSH >/dev/null
if [ "$CS_MODO" = publico ]; then ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null; fi
ufw --force enable >/dev/null
echo "Abiertos: SSH$([ "$CS_MODO" = publico ] && echo ', 80 y 443'). El panel solo escucha en 127.0.0.1."

paso "6/8 Contenedor (la primera vez instala dependencias: 5–10 minutos)"
cs iniciar
for i in $(seq 1 90); do
  s=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' cartoon-studio-panel-1 2>/dev/null || echo "?")
  if [ "$s" = healthy ] || curl -fsS -o /dev/null http://127.0.0.1:4310/ 2>/dev/null; then echo "Panel en marcha."; break; fi
  [ "$i" = 90 ] && { cs logs 60; falla "El panel no arrancó en 15 minutos (arriba, sus últimos mensajes)."; }
  sleep 10
done

paso "7/8 Acceso HTTPS"
if [ "$CS_MODO" = tailscale ]; then
  if ! command -v tailscale >/dev/null; then
    # Instalador oficial de Tailscale (añade su repositorio de paquetes firmado).
    curl -fsSL https://tailscale.com/install.sh | sh
  fi
  if [ -n "${TS_AUTHKEY:-}" ]; then
    tailscale up --authkey "$TS_AUTHKEY" --hostname cartoon-studio
  elif ! tailscale status >/dev/null 2>&1; then
    echo "Sin TS_AUTHKEY: ejecuta «sudo tailscale up --hostname cartoon-studio» y abre el enlace que muestra."
  fi
  if tailscale status >/dev/null 2>&1; then
    tailscale serve --bg 4310 || echo "No se pudo activar HTTPS: en la consola de Tailscale activa MagicDNS y «HTTPS Certificates» y repite «sudo tailscale serve --bg 4310»."
  fi
elif [ "$CS_MODO" = publico ]; then
  echo "Caddy pide el certificado para $CS_DOMINIO (el dominio debe apuntar ya a esta IP)."
fi

paso "8/8 Vigilancia y respaldo automáticos"
cat > /etc/cron.d/cartoon-studio <<'EOF'
# Cartoon Studio: reinicia el panel si se cae y hace un respaldo diario.
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
*/5 * * * * root /usr/local/bin/cs vigilar >/dev/null 2>&1
30 3 * * * root /usr/local/bin/cs respaldo >> /var/log/cartoon-studio-respaldo.log 2>&1
EOF
chmod 644 /etc/cron.d/cartoon-studio
[ -n "$AJUSTES" ] && [ -f "$AJUSTES" ] && shred -u "$AJUSTES" 2>/dev/null || true

echo
echo "================ CARTOON STUDIO INSTALADO ================"
echo "Panel:  $(cs url)"
echo "Token:  el que pusiste en CS_TOKEN (o míralo con: sudo cs token)"
echo "Diagnóstico completo:     sudo cs verificar"
echo "=========================================================="
