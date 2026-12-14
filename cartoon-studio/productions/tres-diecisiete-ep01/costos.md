# Costo real de producción — «3:17 — La mirilla» (tres-diecisiete-ep01)

Fecha: 2026-12-13. Fuente principal: `data/ledger.jsonl` (una fila por llamada de pago, con la cabecera
`character-cost` que devuelve ElevenLabs). Lo que no se pudo medir dice **sin datos** o **estimado**.

## 1. ElevenLabs

| Concepto | Llamadas | Unidades | Créditos | Calidad del dato |
|---|---|---|---|---|
| Voces (eleven_v3, 16 líneas) | 16 | 750 caracteres | **300** | Real (cabecera `character-cost`) |
| Efectos de sonido | 12 (8 nuevos, 4 reutilizados de caché) | 43,5 s | **295** | Real (cabecera `character-cost`) |
| Música (2 piezas) | 2 | 53,2 s | **≈798** | **Estimado**: la API de música no devuelve el costo; tarifa de 15 créditos/s de `config/pricing.json` |
| **Total** | 30 | | **≈1393** | 595 reales + ≈798 estimados |

- No se pudo confirmar el saldo de la cuenta: la clave disponible no tiene los permisos `user_read` ni
  `speech_history_read` (la API respondió 401 a `/v1/user/subscription` y `/v1/history`). Para verificar la
  música, mira el consumo en la web de ElevenLabs (Subscription → Usage) del 2026-12-13.
- Conversión a dólares (aproximada, depende de tu plan; cifras de `config/pricing.json`, verifícalas en tu cuenta):
  - Creator (USD 22 / 121 000 créditos): **≈ USD 0,25**.
  - Starter (USD 6 / 30 000 créditos): **≈ USD 0,28**.
- Las voces de la biblioteca compartida («Nicole», «Amelia») se añadieron gratis a la cuenta.
- Las dos regeneraciones posteriores (QC, portada, paquetes, subtítulos) costaron **0 créditos**: todo sale de la caché.
- La estimación previa (cota superior para aprobar presupuesto) era de 2728 créditos; el real fue ≈51 % de eso.

## 2. Claude (Claude Code)

**Sin datos.** Desde dentro de la sesión no hay acceso al consumo de tokens ni a la facturación. El trabajo
se hizo dentro de tu suscripción de Claude; su costo depende del plan y no se reparte por video. Para el
costo marginal real, revisa el uso en claude.ai (Settings → Usage) o la consola si usas la API.

Nota de diseño: producir un episodio nuevo **no requiere** Claude. Con un guion JSON escrito, la fábrica
(`npm run factory -- produce <brief.json>`) hace audio, animación, render, QC, portada, subtítulos y paquetes.

## 3. Otros servicios

| Servicio | Costo | Detalle |
|---|---|---|
| Remotion (render) | USD 0 | Render local en el contenedor. Licencia gratuita para personas y empresas de hasta 3 empleados; por encima se requiere licencia de empresa (verifica en remotion.pro/license). |
| FFmpeg | USD 0 | Software libre. |
| Cómputo | USD 0 adicional | Contenedor de la sesión en la nube. |
| GitHub Git LFS | USD 0 dentro de la cuota | 51,8 MB guardados (MP4 24,3 MB + 30 WAV 27,5 MB) de 10 GB gratis de almacenamiento. Cada descarga completa del MP4 consume ~24 MB de los 10 GB/mes de ancho de banda gratis (~400 descargas/mes). |
| Plataformas sociales | USD 0 | No se ha publicado nada. |

## 4. Costo por video, hacia adelante (estimado)

- Episodio nuevo de esta serie con música nueva: ≈1000–1400 créditos (≈ USD 0,18–0,28).
- Reutilizando música y ambientes de la caché: ≈600 créditos (voces + efectos nuevos).
- Re-render, cambios de cámara, subtítulos, portada: 0 créditos.
