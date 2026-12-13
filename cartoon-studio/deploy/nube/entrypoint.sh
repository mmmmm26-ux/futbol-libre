#!/bin/sh
# Arranque del contenedor de Cartoon Studio.
# 1) Instala las dependencias de npm si package-lock.json cambió (primer arranque o tras actualizar).
# 2) Se asegura de que el Chrome headless de Remotion esté descargado.
# 3) Arranca el panel (por defecto) o ejecuta un comando de la fábrica.
set -eu
cd /app/cartoon-studio
if [ ! -f package.json ]; then
  echo "No encuentro /app/cartoon-studio/package.json: monta la carpeta del repositorio en /app." >&2
  exit 1
fi
mkdir -p data/logs data/secrets
chmod 700 data/secrets

lock=$(sha256sum package-lock.json | cut -c1-64)
if [ ! -d node_modules ] || [ "$(cat node_modules/.cartoon-lock 2>/dev/null || true)" != "$lock" ]; then
  echo "[cartoon-studio] Instalando dependencias (npm ci)…"
  npm ci --no-audit --no-fund
  echo "$lock" > node_modules/.cartoon-lock
fi
if [ -n "${REMOTION_BROWSER:-}" ] && [ -x "$REMOTION_BROWSER" ]; then
  : # Chrome propio indicado en REMOTION_BROWSER
elif ! npx --no-install remotion browser ensure >/tmp/browser.log 2>&1; then
  cat /tmp/browser.log >&2
  echo "[cartoon-studio] No se pudo preparar el Chrome de Remotion." >&2
  exit 1
fi

case "${1:-panel}" in
  panel)   exec npx --no-install tsx dashboard/server/server.ts ;;
  factory) shift; exec npx --no-install tsx factory/cli.ts "$@" ;;
  *)       exec "$@" ;;
esac
