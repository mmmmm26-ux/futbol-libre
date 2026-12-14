# Ahorro: caché por hash, reutilización y previsualizaciones sin créditos

## Cómo decide la fábrica qué se paga (`pipeline/lib/audio-plan.ts`)

| Audio | Qué entra en el hash | Consecuencia |
|---|---|---|
| Voz (`lines`) | `{voiceId, model, settings, text: ttsText ?? text}` + cadena `VOICE_FX[fx]` + `tempo` | Cambiar una coma, una etiqueta `[whispers]`, la voz del reparto, el efecto o el tempo → se paga de nuevo |
| Efecto (`sfx`) | Todo el objeto `SfxDef` (prompt, duración, influencia, cadena ffmpeg) | Reordenar o renombrar el id no cuesta; cambiar el prompt o la duración sí |
| Música | `{prompt, lengthMs redondeado a 0,5 s}` | Si cambian las voces, cambian los tramos y la duración de cada cue → se recompone |

Estados del plan:
- `cached`: el manifiesto del episodio tiene ese hash y el archivo existe.
- `reuse`: otro episodio de `public/generated/*/manifest.json` tiene el mismo `kind:hash`; se
  copia el WAV y se anota `action: "reuse"` en el ledger (costo 0).
- `generate`: se paga.

## Reglas para no pagar dos veces

1. **No borres `public/generated/<episodio>/`** ni sus `manifest.json`: es la caché pagada y
   el índice global de reutilización. Lo único descartable es `public/generated/*__preview/`.
2. **Reutiliza efectos entre episodios** de la misma serie copiando la definición exacta
   (`prompt`, `duration`, `promptInfluence`, `ffmpeg`) del episodio anterior: el plan los
   marcará `reuse`. En `voz-tumba-ep01` los efectos son ~73 % del costo sin caché.
3. **Congela las voces antes de la música.** Cierra el texto de todas las líneas, genera
   `voices`, revisa, y solo después `music`. Cada retoque de voz posterior puede recomponer música.
4. **Corrección solo de subtítulos**: los subtítulos salen de las palabras de
   `ttsText ?? text`. Corregir una tilde cambia el hash → se paga esa línea (≈ 1 crédito por
   carácter en `eleven_v3`/`eleven_multilingual_v2`). Estima antes; es barato, pero no gratis.
5. **No cambies `VOICE_FX`** en `pipeline/lib/ffmpeg.ts` sin necesidad: invalida todas las
   voces que usan ese efecto, en todas las series.
6. **Líneas no usadas**: `validate` avisa «Línea definida pero no usada en ninguna escena
   (gastaría créditos)». Bórralas antes de `audio`.
7. **Efectos sin `duration`**: ElevenLabs cobra 200 créditos por generación automática;
   con duración fija, 40 créditos/s. Un efecto de 1–4 s con duración fija sale más barato.
8. **Modelo**: `eleven_flash_v2_5` y `eleven_turbo_v2_5` cuestan 0,5 créditos/carácter frente
   a 1 de `eleven_v3`. Cambiar el modelo de un personaje cambia su voz (decisión de
   `art-director`/casting y consistencia con la biblia), no solo el costo.

## Previsualizaciones sin créditos (antes de pedir presupuesto)

| Comando | Qué produce | Costo |
|---|---|---|
| `npm run -s factory -- validate <ep>` | Errores, avisos, voz estimada (`estimatedSpeechSeconds`) | 0 |
| `npm run -s factory -- storyboard <ep>` | Un cuadro por plano a escala 0,25 + `out/previews/<id>/storyboard.html` | 0 créditos, ~1 min de CPU |
| `npm run -s factory -- preview <ep> --scale 0.5` | Animatic 540×960, CRF 28, sin master, voces estimadas en silencio | 0 créditos, minutos de CPU |
| `FACTORY_OFFLINE=1 npm run audio -- <ep>` | Ensayo: muestra «pendiente de generar» y se detiene en la primera llamada | 0 |

Recomendación: storyboard → aprobación de guion → preview → estimación → aprobación de
presupuesto → `audio`. Cada vuelta en storyboard/preview evita regenerar audio pagado.

## Señales de gasto anómalo

- `pendingCredits` > 0 en un episodio que «ya estaba hecho» → alguien cambió texto, voz o
  efectos. Compara el JSON con `git diff` antes de aprobar.
- Muchos `generate` y ningún `reuse` en una serie con efectos repetidos → las definiciones
  de efectos difieren en algún campo.
- `reportados` (cabeceras) muy por encima de `estimados` → tarifas desactualizadas en
  `config/pricing.json`.
