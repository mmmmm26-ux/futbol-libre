# Cartoon Studio en un servidor en la nube (solo con un iPhone)

Archivos: `deploy/nube/` (Dockerfile, docker-compose.yml, entrypoint.sh, instalar.sh, cloud-init.yaml, Caddyfile y el script de administración `cs`).

Estado: la imagen Docker se construyó y se probó en Ubuntu 24.04 x86-64 (panel, `npm test` 12/12, `factory doctor`, render real de 10 s 1080×1920, claves desde el panel, respaldo, reinicio tras caída, bloqueo de intentos por IP detrás de proxy, `cs actualizar` con un conflicto real resuelto). **No se ha probado todavía en un servidor contratado**: `instalar.sh`, cloud-init, Tailscale y Caddy se ejecutarán por primera vez en tu servidor. Si algo falla, `sudo cs logs` y `/var/log/cartoon-studio-instalacion.log` dicen dónde.

## 1. Qué necesita la fábrica (medido)

Render del piloto «3:17» (1080×1920, 30 fps) en esta máquina de pruebas, primeros 10 s:

| Núcleos | Tiempo por segundo de video | Memoria máxima (todos los procesos) | Render de un video de 60 s |
|---|---|---|---|
| 1 | 10,8 s | ~2,1 GB | ~11 min |
| 2 | 5,8 s | ~2,5 GB | ~6 min |
| 4 | 3,2 s (también dentro de Docker: 3,1 s) | ~3,2 GB | ~3,3 min |

Las vCPU baratas de un VPS compartido suelen rendir menos que esta máquina: toma estos tiempos como un mínimo, no como promesa. A eso se suma la mezcla de audio, el QC y la portada (1–2 min).

- **GPU: no hace falta.** Remotion renderiza con Chrome en la CPU; FFmpeg también usa CPU.
- **Mínimo:** 2 vCPU, 4 GB de RAM + 4 GB de swap (el instalador la crea), 40 GB de disco. Un video de 60 s tarda ~6–10 min. Sirve para 3–5 videos al día.
- **Recomendado:** 4 vCPU, 8 GB, 80 GB. ~3–5 min por video; 10 al día sin problema.
- **Disco:** sistema + imagen Docker (1,2 GB) + dependencias (0,8 GB) + repositorio con el piloto (0,6 GB) ≈ 5 GB. Cada episodio: ~25 MB el MP4 final y 100–150 MB de trabajo intermedio y audio. Cada respaldo diario ocupa lo que ocupen los episodios (hoy ~320 MB); se guardan 3.
- **Sistema:** Ubuntu 24.04 LTS. Docker usa `ubuntu:24.04` dentro, así que también funciona sobre otra distribución con Docker, pero el instalador está escrito para Ubuntu.
- **ARM64** (Hetzner CAX, Oracle Ampere): la imagen lo admite (Node y Remotion tienen versión ARM64), pero **no está probado**.

## 2. Proveedores y costo mensual

Precios consultados en diciembre de 2026, **verifícalos al contratar**: cambian por país, impuestos e IPv4 (Hetzner los subió en junio de 2026).

| Opción | Recursos | Precio aproximado/mes | Comentario |
|---|---|---|---|
| Hetzner CX23 | 2 vCPU · 4 GB · 40 GB | €5,49–5,99 + IVA | La más barata útil. A veces no hay stock. |
| Hetzner CX33 | 4 vCPU · 8 GB · 80 GB | €8,49–8,99 + IVA | **Recomendada** por precio/rendimiento. |
| DigitalOcean Basic | 2 vCPU · 4 GB · 80 GB | ~USD 24 | Más cara; consola web muy cómoda. |
| DigitalOcean Basic | 4 vCPU · 8 GB · 160 GB | ~USD 48 | |
| Oracle Cloud «Always Free» | ARM, hasta 2 OCPU · 12 GB, 200 GB | USD 0 | Gratis pero ARM (sin probar), pide tarjeta para verificar identidad y a menudo no hay capacidad. |
| Copias automáticas del proveedor | — | ~20 % del precio del servidor (Hetzner, DigitalOcean semanal) | Muy recomendable. |
| Tailscale Personal | — | USD 0 | Uso personal; acceso HTTPS privado. |
| Dominio propio (solo opción Caddy) | — | precio del registrador | No hace falta con Tailscale. |

**Total típico:** Hetzner CX33 + copias ≈ €11/mes; CX23 + copias ≈ €7/mes. ElevenLabs y Anthropic se pagan aparte y los controla el presupuesto de la fábrica (hoy en 0).

No hay alternativa gratuita fiable 24/7 aparte de Oracle: los planes gratis de Render, Railway, Fly.io o Codespaces se duermen, tienen poca RAM o limitan horas, y un render necesita ~3 GB.

## 3. Cómo queda montado

```
Servidor Ubuntu
├── /opt/cartoon-studio/repo         ← clon de la rama; episodios, videos, base de datos y config viven aquí
├── /opt/cartoon-studio/panel.env    ← DASHBOARD_TOKEN (permisos 600, fuera de Git)
├── /opt/cartoon-studio/cs.conf      ← modo de acceso, núcleos, zona horaria
├── /opt/cartoon-studio/respaldos    ← respaldo diario (03:30), se guardan 3
└── Docker: contenedor cartoon-studio-panel-1
      · monta /opt/cartoon-studio/repo en /app
      · panel en 127.0.0.1:4310 (no visible desde Internet)
      · restart: unless-stopped + healthcheck; cron cada 5 min (`cs vigilar`) lo levanta si queda «unhealthy»
```

- **Persistencia:** todo está en el disco del servidor, no dentro del contenedor. Reiniciar, actualizar o reconstruir la imagen no borra nada.
- **Claves:** `ANTHROPIC_API_KEY` y `ELEVENLABS_API_KEY` se escriben en el panel (Más → Configuración → Claves de API, confirmando con «GUARDAR CLAVE»). Se guardan en `data/secrets/claves.env` (permisos 600, ignorado por Git, excluido del respaldo), se aplican sin reiniciar y nunca se devuelven.
- **HTTPS:** opción recomendada, **Tailscale**: el panel no queda expuesto a Internet; solo tus dispositivos de Tailscale lo ven, en `https://cartoon-studio.<tu-tailnet>.ts.net` con certificado válido. Alternativa, **Caddy** (`CS_MODO=publico` + `CS_DOMINIO`): HTTPS público con Let's Encrypt; requiere un dominio que apunte al servidor. En ambos casos el panel sigue pidiendo el token, con bloqueo de 15 min tras 10 intentos fallidos por IP.
- **Reinicio automático:** Docker reinicia el panel si se cae (comprobado: vuelve en ~6 s) y al encender el servidor; el cron lo vigila cada 5 minutos.
- **Actualizaciones de seguridad:** Ubuntu instala las suyas solo (`unattended-upgrades`). El cortafuegos (`ufw`) deja abierto solo SSH (y 80/443 en modo Caddy).

## 4. Pasos desde el iPhone (Hetzner + Tailscale)

Necesitas: Safari, la app **Tailscale** (App Store, gratis) y unos 30 minutos.

1. **Tailscale.** Instala la app en el iPhone e inicia sesión (cuenta de Apple, Google o Microsoft). En Safari abre `login.tailscale.com/admin`:
   - **DNS**: comprueba que **MagicDNS** y **HTTPS Certificates** estén activados (en tailnets nuevas vienen activos).
   - **Settings → Keys → Generate auth key**: sin «Reusable», caducidad de 1 día. Copia la clave (`tskey-auth-…`).
2. **Configuración de instalación.** En Safari abre el archivo `cartoon-studio/deploy/nube/cloud-init.yaml` de la rama `claude/charming-dirac-itwr74` en GitHub, pulsa «Raw» y copia todo el texto.
3. **Servidor.** Crea una cuenta en Hetzner Cloud (`console.hetzner.cloud`) y un proyecto. «Add server»:
   - Ubicación: la que quieras (Ashburn o Hillsboro están más cerca de El Salvador; mira si el tipo elegido está disponible allí).
   - Imagen: **Ubuntu 24.04**. Tipo: **CX33** (o CX23).
   - SSH key: opcional. Sin ella, Hetzner te envía por correo la contraseña de root para la consola web.
   - **Cloud config**: pega el texto del paso 2 y cambia `TS_AUTHKEY` (la clave del paso 1) y `CS_TOKEN` (inventa una contraseña de 20+ letras y números, sin espacios; guárdala en el llavero del iPhone).
   - Backups: actívalos si quieres copias automáticas (+20 %).
   - «Create & Buy now». **Este paso es el que cobra.**
4. **Espera 10–15 minutos.** El servidor aparece en la app Tailscale como `cartoon-studio`.
5. **Abre el panel.** Con Tailscale conectado en el iPhone, entra en Safari a `https://cartoon-studio.<tu-tailnet>.ts.net` (el nombre exacto sale en la app Tailscale, en el dispositivo `cartoon-studio`). Escribe tu `CS_TOKEN`. Luego Compartir → «Agregar a pantalla de inicio».
6. **Claves.** En el panel: Más → Configuración → Claves de API. Guarda `ELEVENLABS_API_KEY` y, si usarás el guionista, `ANTHROPIC_API_KEY`.
7. **Comprobación.** En la consola web de Hetzner (servidor → «>_ Console», usuario `root`) escribe `cs verificar`. Debe terminar en «Sin problemas bloqueantes».

Si el panel no aparece: en la consola web, `cs estado`, `cs logs` y `tail -50 /var/log/cartoon-studio-instalacion.log`. Si `tailscale serve` no pudo activar HTTPS, activa «HTTPS Certificates» en la consola de Tailscale y ejecuta `tailscale serve --bg 4310`.

## 5. Administración diaria

Desde el **panel** (todo lo habitual): iniciar, pausar y detener la producción; ideas, guiones, lotes de 3/5/10; aprobar, rechazar y corregir episodios; ver videos y portadas; límites de gasto diario y mensual; claves.

Desde la **consola web** del proveedor o una app SSH (solo para mantenimiento):

| Orden | Para qué |
|---|---|
| `cs estado` | salud del panel, dirección, disco, memoria, respaldos |
| `cs url` / `cs token` | ver la dirección y el token |
| `cs nuevo-token` | cambiar la contraseña del panel |
| `cs logs 100` | últimos mensajes del panel |
| `cs verificar` | diagnóstico completo, prueba las claves contra las APIs |
| `cs actualizar` | guarda el estado local en un commit local, baja la versión nueva de la rama y reinicia. En un conflicto conserva los datos del servidor (producciones, configuración, votos) y toma el código nuevo; si aun así no puede combinar, no cambia nada. Si la imagen nueva no arranca, el panel anterior sigue funcionando y `cs` dice cómo volver atrás |
| `cs respaldo` | respaldo inmediato |
| `cs detener` / `cs iniciar` / `cs reiniciar` | |
| `cs factory status` | cualquier comando de la fábrica |

**Bajar videos al iPhone:** desde el panel (Revisar → el episodio → video), en Safari mantén pulsado el video → «Descargar» o Compartir → «Guardar video».

## 6. Riesgos y límites

- **Un solo disco:** el respaldo diario está en el mismo servidor. Activa las copias del proveedor para sobrevivir a un fallo de disco o a un borrado.
- **El render ocupa la CPU:** mientras renderiza, el panel puede ir lento. Una producción a la vez.
- **Gasto:** el servidor es el único gasto fijo. El audio y el guionista siguen en 0 hasta que tú los subas en el panel.
- **Tailscale publica el nombre de la máquina** (`cartoon-studio`) en el registro público de certificados; el nombre de tu tailnet es aleatorio.
- **Licencia de Remotion:** gratuita para personas y empresas de hasta 3 personas; si el equipo crece, revisa la licencia.
- **No probado aún:** instalación real en el proveedor, ARM64, modo Caddy.

## Fuentes

- Remotion en Linux y Docker: https://www.remotion.dev/docs/docker · https://www.remotion.dev/docs/miscellaneous/linux-dependencies
- Hetzner: https://www.hetzner.com/cloud/cost-optimized · https://docs.hetzner.com/general/infrastructure-and-availability/price-adjustment/ · https://community.hetzner.com/tutorials/basic-cloud-config
- Tailscale HTTPS y Serve: https://tailscale.com/kb/1153/enabling-https · https://tailscale.com/kb/1312/serve · https://tailscale.com/pricing
- Oracle Always Free: https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm
