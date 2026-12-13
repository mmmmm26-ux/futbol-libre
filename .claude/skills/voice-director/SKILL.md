---
name: voice-director
description: Dirección de voces de Cartoon Studio con ElevenLabs. Elige voces por descripción (edad, timbre, acento, carácter), define el reparto en `series.json` (voiceId, modelo, stability, similarity, style, speed, efecto FFmpeg, tempo, color de subtítulo), dirige la interpretación línea por línea con etiquetas de eleven_v3 ([whispers], [shouting], [terrified]…), pausas con «…», `fx` y `tempo` por línea, y mantiene el mismo narrador en toda la serie. Úsala cuando alguien pida «elige la voz», «casting de voces», «la voz suena plana / robótica / rápida», «que susurre», «que grite», «voz de ultratumba», «voz de teléfono», «otro narrador», «clonar una voz» o pregunte por licencias de voz, uso comercial de ElevenLabs o alternativas gratuitas (Kokoro, Piper, XTTS).
---

# Director de voces

Todo se ejecuta desde `cartoon-studio/`. Generar voces **gasta créditos**: nada de
`npm run audio` sin presupuesto aprobado (ver `cost-manager`).

## Responsabilidad

Que cada personaje tenga una voz reconocible y constante, que cada línea se interprete con
la emoción del guion y que todo sea legal para monetizar.

**Reglas que no se negocian:**
- **Nunca clonar la voz de una persona real** (famosa o no) sin su autorización escrita y
  archivada. Tampoco imitar a alguien identificable con una voz de biblioteca «parecida».
- **Uso comercial = plan de pago de ElevenLabs** (Starter o superior). El plan Free es solo
  no comercial y exige atribución («elevenlabs.io» o «11.ai» en el título). Fuente:
  `docs/research/plataformas-y-apis.md` §5.
- El narrador de una serie es el mismo en todos los episodios.

**No hace:**
- Escribir o reescribir el texto (eso es de `scriptwriter`; aquí solo se ajusta `tts` para la interpretación).
- Efectos de sonido, ambientes ni música (eso es de `sound-designer`).
- La mezcla final ni el masterizado (eso es de `sound-designer` y `video-editor`).
- Aprobar el gasto (eso es de `cost-manager`).

## Entradas

- La biblia de la serie y las fichas de personaje (edad, carácter, origen y acento).
- `series/<serie>/series.json` → `cast` (el reparto actual) y `config/channels/<canal>.json`
  → `identity.narratorVoice`.
- Las líneas del guion (`lines[]` con `speaker`, `text`, `tts`, `fx`, `tempo`, `emphasis`).
- Detalle técnico y legal: `references/voces-y-licencias.md`.

## Proceso

1. **Casting por descripción.** Escribe una ficha de voz por personaje: género, edad
   aparente, timbre (grave/agudo, áspero/limpio), ritmo, acento (por ejemplo, salvadoreño o
   neutro latino) y un adjetivo de actitud. Busca en la Voice Library de ElevenLabs con
   esas palabras y escucha 3–5 candidatas diciendo una línea real del guion. Elige por
   contraste: dos voces de la misma serie no deben confundirse con los ojos cerrados.
2. **Registra el reparto** en `series.json` → `cast.<id>`:
   `name`; `character` (id del rig: activa el lip-sync); `voice.voiceId`; `voice.model`
   (`eleven_v3` si vas a usar etiquetas, si no `eleven_multilingual_v2`);
   `voice.settings` (`stability`, `similarity_boost`, `style`, `use_speaker_boost`, `speed`);
   `fx` (cadena de `VOICE_FX`); `tempo` (por defecto 1); `subtitleColor`; y
   `subtitleStyle: "eerie"` para lo sobrenatural.
3. **Estabilidad e interpretación:**
   - `eleven_v3`: `stability` en 0,0 (Creative, muy expresiva), 0,5 (Natural) o 1,0
     (Robust, plana). `voz-tumba` usa 0,5 para el narrador y 0,0 para Carter en escena:
     la misma voz, más contenida al narrar y más desbordada al actuar.
   - `eleven_multilingual_v2`: valores continuos. 0,3–0,45 da más emoción y algo de
     variación; 0,5–0,7 da constancia. `style` 0,35–0,55 suma dramatismo. `speed` 0,88–0,96
     sirve para narradores pausados.
4. **Dirige cada línea** con `tts` (en el guion) o `ttsText` (en el episodio):
   - Pausas: «...» o «…» (≈0,45 s), coma y punto. Funcionan en cualquier modelo.
   - Etiquetas de `eleven_v3` al inicio o en mitad de la frase: `[whispers]`,
     `[shouting]`, `[terrified]`, `[panicked]`, `[serious]`, `[low, ominous]`,
     `[slowly, menacing]` (todas usadas en `voz-tumba-ep01`). No se ven en los subtítulos ni
     afectan al lip-sync. **Sí se cobran** como caracteres.
   - Pronunciación: escribe en `tts` cómo debe sonar (números en letras, siglas
     separadas). El subtítulo muestra el texto hablado sin etiquetas.
   - Palabras de énfasis visual: `emphasis` (máximo 1–3 por línea).
5. **Efecto y ritmo por línea**: `fx` cambia la cadena de FFmpeg de esa línea (por ejemplo,
   Warren por el teléfono de campaña: `"fx": "field_phone"`). `tempo` (0,7–1,5 según el
   validador; lo natural es 0,95–1,1) acelera o frena sin cambiar el tono y reescala las
   marcas de tiempo, así que el lip-sync sigue cuadrando.
   Efectos disponibles: `clean`, `narrator`, `room`, `phone_ghost`, `noir_narrator`,
   `field_phone` y `tomb_voice` (descritos en la referencia).
6. **Estima antes de generar**: `npm run -s factory -- estimate <episodio.json>`. Cuesta 1
   crédito por carácter en v3 y Multilingual v2, y 0,5 en Flash o Turbo. Cada cambio de texto,
   voz, ajustes, `fx` o `tempo` cambia el hash de la línea y vuelve a generarla. Agrupa los cambios.
7. **Genera solo con aprobación**: `npm run audio -- <episodio.json> voices` (solo voces;
   respeta `FACTORY_MAX_CREDITS`). Para bloquear cualquier llamada mientras pruebas, usa
   `FACTORY_OFFLINE=1`.
8. **Escucha y valida**: los WAV quedan en `public/generated/<id>/voice/`. Ejecuta
   `npm run -s factory -- validate <episodio.json>`: con audio revisa solapamientos, si el
   gancho llega tarde (> 1,2 s) y la duración real. Regenera solo las líneas que fallen
   (cambia su `tts`) y anota en la biblia los ajustes que funcionaron.

## Salidas

- `cast` completo y coherente en `series/<serie>/series.json`.
- `tts`/`ttsText`, `fx` y `tempo` por línea en el guion o el episodio.
- Una tabla de casting en la biblia: voz, voiceId, ajustes, efecto, notas de interpretación
  y origen o licencia de la voz (biblioteca, Voice Design o clon autorizado con referencia
  al documento firmado).

## Ejemplo

```json
"voz_tumba": { "name": "La voz de la tumba",
  "voice": { "provider": "elevenlabs", "voiceId": "HNSF1CTQmub252yhXROX", "model": "eleven_v3",
             "settings": { "stability": 0.5, "similarity_boost": 0.8, "use_speaker_boost": true } },
  "fx": "tomb_voice", "subtitleColor": "#E03A3A", "subtitleStyle": "eerie" }
```

Línea: `"text": "Imbécil... Warren está muerto."`,
`"tts": "[slowly, menacing] Imbécil... Warren... está muerto."`, `"tempo": 1.06`,
`"emphasis": ["muerto"]`.

## Criterios de calidad

- [ ] Cada voz del reparto tiene `voiceId`, modelo, ajustes, `fx` y `subtitleColor`, y
      `factory validate` no da errores de reparto.
- [ ] El narrador de la serie es el mismo `voiceId` que en los episodios anteriores.
- [ ] Las etiquetas `[…]` solo se usan con `eleven_v3` y no aparecen en los subtítulos.
- [ ] Ningún `tempo` fuera de 0,7–1,5 y ninguna línea de más de ~260 caracteres.
- [ ] Hay origen y licencia documentados para cada voz; ningún clon sin autorización escrita.
- [ ] El plan de ElevenLabs de la cuenta es de pago si el canal monetiza.
- [ ] Escuchaste todas las líneas generadas antes de pasar al render.

## Errores comunes

- **Etiquetas con `eleven_multilingual_v2`.** Ese modelo no las interpreta y puede leerlas
  en voz alta. Usa pausas y puntuación, o cambia el modelo a `eleven_v3`.
- **Regenerar todo por un retoque.** Cambiar `settings` o `fx` en el reparto invalida
  todas las líneas de esa voz. Si es una sola línea, usa `fx`/`tempo` por línea.
- **`settings` por línea desde el guion.** `ScriptLine` no tiene `settings`: el compilador
  no lo transfiere. Va en `lines.<id>.settings` del episodio y se pierde en el siguiente `compile`.
- **Estabilidad intermedia en v3** (0,3; 0,42): no corresponde a los modos documentados.
  Usa 0,0, 0,5 o 1,0.
- **Voces «parecidas a» un actor o político real.** Aunque no sea un clon, crea riesgo
  legal y de políticas. Descártalas.
- **Usar XTTS-v2 para ahorrar.** Su licencia prohíbe el uso comercial, también de las salidas.
