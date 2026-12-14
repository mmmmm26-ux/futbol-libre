# Despliegue del panel y del lote diario

> **Servidor en la nube (sin computadora, solo iPhone):** usa `deploy/nube/` y la guía [docs/despliegue-nube.md](../docs/despliegue-nube.md) (Docker + Tailscale o Caddy, instalación con cloud-init).
>
> **Windows:** usa el asistente `windows\INSTALAR.cmd` y la guía [docs/instalacion-windows.md](../docs/instalacion-windows.md). Este documento cubre Linux y macOS.

La fábrica corre en **una máquina tuya** (computadora o servidor con Node 22+, FFmpeg y Chromium para Remotion).
El contenedor de Claude Code en la nube no acepta conexiones entrantes: desde ahí el panel no se puede abrir en el iPhone.

## 1. Panel

```bash
cd cartoon-studio
export DASHBOARD_TOKEN="$(openssl rand -base64 24)"   # guárdalo en tu gestor de contraseñas
export ELEVENLABS_API_KEY=...                         # solo en el entorno, nunca en archivos del repo
export ANTHROPIC_API_KEY=...                          # opcional: guionista automático (o `ant auth login`)
FACTORY_SCHEDULER=1 npm run dashboard                 # 127.0.0.1:4310 + programador del lote diario
```

### Abrirlo desde el iPhone

Por defecto el panel solo escucha en `127.0.0.1`. Elige una opción:

- **Red de casa (lo más simple):** `DASHBOARD_HOST=0.0.0.0 npm run dashboard` y abre `http://<IP-de-la-computadora>:4310` en Safari con el iPhone en la misma wifi. Es HTTP sin cifrar: úsalo solo en una red de confianza.
- **Fuera de casa:** una VPN privada entre tus dispositivos (por ejemplo Tailscale o WireGuard) o un túnel HTTPS con acceso restringido. No publiques el puerto 4310 directamente en internet.
- En Safari: Compartir → «Agregar a pantalla de inicio» para abrirlo como app.

El token se pide una vez y queda guardado en ese navegador. «Cerrar sesión» (sección Más) lo borra.

## 2. Lote diario sin el panel (cron)

`config/schedule.json` decide cuántos videos (3, 5 o 10), la rotación de series y los límites de gasto.
Con `budget` en 0 el lote escribe los guiones (si `config/writer.json` tiene límite > 0), estima y **se detiene antes de gastar en audio**.

Ejemplo de crontab (`crontab -e`): revisa cada 15 minutos y lanza el lote una sola vez al día, cuando el calendario está activado y ya pasó `runAt`:

```cron
*/15 * * * * cd /ruta/a/futbol-libre/cartoon-studio && . ./deploy/env.sh && npm run -s factory -- daily --if-due --by cron >> data/daily.log 2>&1
```

`--if-due` comparte el marcador diario con el programador del panel (`FACTORY_SCHEDULER=1`), así que el lote no se duplica aunque uses los dos. Desactivar el calendario en el panel también detiene el cron.

`deploy/env.sh` es un archivo tuyo, **fuera de Git** (está en `.gitignore`), que exporta las claves.

## 3. Copias de seguridad

`npm run -s factory -- db backup` copia `data/factory.db`. El estado de cada producción vive en `productions/<id>/` y se versiona con Git; los medios pesados no.
