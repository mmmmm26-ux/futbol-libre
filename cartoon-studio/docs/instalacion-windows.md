# Cartoon Studio en Windows: instalación y uso

Esta guía deja la fábrica funcionando en tu computadora con Windows 10 u 11 y el panel accesible desde tu iPhone.
La instalación **no genera videos ni gasta créditos**: los límites de gasto quedan en 0 hasta que tú los subas.

> Estado de la verificación: los scripts de `windows\` se comprobaron con el analizador de PowerShell y sus funciones
> básicas (token, ajustes, claves) en un entorno de pruebas; la fábrica, el panel y los controles se probaron en Linux.
> **Todavía no se han ejecutado en un Windows real.** Si un paso falla, `Verificar` y los registros de `data\logs`
> dicen dónde.

## Requisitos

- Windows 10 (21H2 o posterior) u 11, con tu usuario normal (no hace falta ser administrador salvo para el firewall).
- 8 GB de RAM como mínimo (16 GB recomendados: el render usa Chrome y toda la CPU).
- 15 GB libres en el disco `C:`.
- Conexión a internet durante la instalación.
- Opcional, para producir: una clave de API de **Anthropic** (guionista) y una de **ElevenLabs** (voces, efectos y música).

## 1. Descargar el repositorio (una sola vez)

1. Abre **Windows PowerShell**: menú Inicio → escribe `PowerShell` → «Windows PowerShell». No hace falta «Ejecutar como administrador».
2. Instala Git (trae Git LFS incluido):

   ```powershell
   winget install --id Git.Git -e --source winget
   ```

   Si `winget` no existe, instala «App Installer» desde Microsoft Store y repite.
3. **Cierra PowerShell y ábrelo de nuevo** (para que reconozca `git`).
4. Descarga el proyecto en `C:\CartoonStudio` (una ruta corta evita problemas de rutas largas de Windows):

   ```powershell
   git clone --branch claude/charming-dirac-itwr74 https://github.com/mmmmm26-ux/futbol-libre.git C:\CartoonStudio
   ```

## 2. Ejecutar el asistente

```powershell
C:\CartoonStudio\cartoon-studio\windows\INSTALAR.cmd
```

(También puedes abrir esa carpeta en el Explorador y hacer doble clic en `INSTALAR.cmd`.)

El asistente hace siete pasos y te pregunta antes de cambiar algo:

| Paso | Qué hace | Qué debes hacer tú |
|---|---|---|
| 1. Programas | Instala Node.js LTS y FFmpeg con `winget` si faltan | Acepta si Windows pregunta. Si dice que cierres y vuelvas a abrir, hazlo y ejecuta `INSTALAR.cmd` otra vez |
| 2. Medios y dependencias | `git lfs pull` (video y audio del piloto) y `npm ci` | Esperar (5–10 min la primera vez) |
| 3. Navegador de render | Descarga el Chrome que usa Remotion | Esperar |
| 4. Claves | Crea el **token del panel** y te pide las claves de Anthropic y ElevenLabs | Pega cada clave con **clic derecho** (no se ve al pegar) y Enter. Puedes dejarlas vacías y ponerlas después |
| 5. iPhone | Abre el panel a tu wifi: regla del firewall solo para **redes privadas** y tu subred | Responde «s». Acepta el aviso de administrador. Si tu wifi aparece como «pública» y es la de tu casa, deja que la marque como privada |
| 6. Inicio automático | Tarea programada que arranca el panel al entrar en Windows; respaldo diario; accesos directos; evita la suspensión con el equipo enchufado | Elige la carpeta del respaldo (por defecto, OneDrive o Documentos) |
| 7. Verificación | Arranca el panel y ejecuta todas las comprobaciones | Debe terminar con **TODO CORRECTO** |

Al final verás tres datos. **Guárdalos:**

```
En este equipo:   http://localhost:4310
En el iPhone:     http://192.168.x.x:4310
Token del panel:  abcd-efgh-jkmn-pqrs-tuvw-xyz2
```

Si Windows muestra «Firewall de Windows Defender bloqueó algunas características de Node.js», marca **solo «Redes privadas»** y pulsa «Permitir acceso».

## 3. Abrir el panel en el iPhone

1. El iPhone debe estar en **la misma wifi** que la computadora.
2. Abre **Safari** y escribe la dirección `http://192.168.x.x:4310` que mostró el asistente.
3. Escribe el token. Safari puede guardarlo como contraseña.
4. Pulsa **Compartir → Agregar a pantalla de inicio**: tendrás el icono «Cartoon Studio» como una app.

Si la dirección deja de funcionar un día, probablemente el router le dio otra IP a la computadora. Ejecuta **Verificar**: muestra la dirección actual. Para que no cambie, reserva la IP de la computadora en la configuración DHCP de tu router.

**Fuera de casa (opcional, no probado):** instala [Tailscale](https://tailscale.com) en la computadora y en el iPhone con la misma cuenta y abre `http://<IP-de-Tailscale>:4310`. Hace falta una regla más, en PowerShell **como administrador**:

```powershell
New-NetFirewallRule -DisplayName 'Cartoon Studio - Panel (Tailscale)' -Direction Inbound -Protocol TCP -LocalPort 4310 -Action Allow -RemoteAddress 100.64.0.0/10
```

No abras el puerto 4310 en el router: el panel usa HTTP sin cifrar.

## 4. Uso diario

| Quiero… | Dónde |
|---|---|
| Abrir el panel | Icono «Cartoon Studio» del escritorio, o la app en el iPhone |
| **Iniciar** las producciones detenidas | Panel → Inicio o Producir → **Iniciar** |
| **Pausar** la fábrica (termina la etapa en curso y no empieza nada más) | Panel → **Pausar**; luego **Reanudar** |
| **Detener** un trabajo ya mismo (corta el render) | Panel → Producir → Cola de trabajos → **Detener** |
| Apagar todo el servicio | Menú Inicio → Cartoon Studio → **Detener** (vuelve a arrancar al entrar en Windows, o con «Abrir panel») |
| Cambiar claves o ver el token | Menú Inicio → Cartoon Studio → **Claves y token** |
| Comprobar que todo funciona | Menú Inicio → Cartoon Studio → **Verificar** |
| Actualizar a la última versión | Menú Inicio → Cartoon Studio → **Actualizar** |
| Copia de seguridad inmediata | Menú Inicio → Cartoon Studio → **Respaldo ahora** |

El servicio se inicia cuando **entras en tu sesión de Windows** (no antes), porque las claves están cifradas para tu usuario. Si la computadora se reinicia, entra en tu sesión y el panel arranca solo.

## 5. Presupuesto y gasto

Todo empieza en **0**. Con 0 la fábrica no paga nada: escribe solo si el guionista tiene límite, y cada episodio se detiene a pedir aprobación antes de generar audio.

| Límite | Dónde se cambia | Qué controla |
|---|---|---|
| Guionista: USD por día, por mes y por guion; modelo (Sonnet 5.5 predeterminado, Opus 5.5 o Haiku 5.5) | Panel → Producir → Guionista automático | Llamadas a la API de Claude |
| Audio automático: créditos por episodio, por día y por mes | Panel → Producir → Calendario diario | ElevenLabs sin preguntarte (los tres deben ser > 0) |
| Aprobación manual de un episodio | Panel → Revisar → episodio → Aprobar presupuesto | Un episodio concreto |

Para cambiar cualquier límite el panel pide **tu nombre** y escribir **AUTORIZO GASTO**; queda registrado.

Primera prueba real sugerida (cuando decidas gastar):
1. Guionista: 1 USD por día y 5 USD por mes, modelo Sonnet 5.5.
2. Producir → Nueva idea → «Escribir guion ahora». Revisa el guion en Revisar.
3. Aprueba el presupuesto de audio **solo de ese episodio** (unos 1000–1400 créditos según el piloto) y deja el audio automático en 0.

## 6. Dónde se guarda todo

Todo vive en `C:\CartoonStudio\cartoon-studio`, en tu disco. No se pierde al apagar.

| Qué | Carpeta |
|---|---|
| Series, guiones, episodios, personajes, votos | `series\` |
| Producciones (estado, informes, paquetes de publicación, portadas) | `productions\` |
| Videos finales | `productions\<id>\work\master.mp4` y `entregas\` |
| Audio generado (caché: no se paga dos veces) | `public\generated\` |
| Base de datos, gastos, registros | `data\` |
| Claves cifradas y ajustes del servicio | `%LOCALAPPDATA%\CartoonStudio\` (fuera del repositorio) |

El **respaldo diario** copia `series`, `productions`, `entregas`, `public\generated`, `config` y `data` a la carpeta que elegiste. Nunca borra nada en el destino. Si eliges OneDrive, también queda en la nube.

Los videos y audios nuevos **no se suben a GitHub** (son pesados): el respaldo es la copia de seguridad.

## 7. Problemas frecuentes

| Síntoma | Solución |
|---|---|
| `INSTALAR.cmd` dice que no encuentra Node o FFmpeg tras instalarlos | Cierra la ventana y vuelve a abrir `INSTALAR.cmd` |
| El iPhone no abre la dirección | Misma wifi; Verificar → «Regla del firewall» y «Red marcada como privada»; revisa si la IP cambió |
| «Demasiados intentos fallidos» | Espera 15 minutos; copia el token desde «Claves y token» |
| Olvidé el token | Menú Inicio → Cartoon Studio → Claves y token → 3 (mostrar) |
| El panel no arranca | Mira `data\logs\panel-*.err.log` y ejecuta Verificar |
| Un render se cortó | El equipo se suspendió o se detuvo el trabajo. Panel → **Iniciar**: repite solo la etapa interrumpida |
| Actualizar dice que choca con cambios locales | No se cambió nada; guarda el mensaje y pide ayuda |

## 8. Desinstalar

`powershell -ExecutionPolicy Bypass -File C:\CartoonStudio\cartoon-studio\windows\desinstalar.ps1` quita el inicio automático, el respaldo programado, la regla del firewall y los accesos directos. **No borra** tus episodios, videos ni respaldos. Con `-BorrarClaves` borra también las claves guardadas.
