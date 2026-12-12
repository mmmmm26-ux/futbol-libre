# Cartoon Studio — producción automatizada de series cartoon 2D

Motor para producir episodios verticales (1080×1920, 30 fps) en estilo cartoon 2D
a partir de archivos JSON. Personajes y escenarios son componentes SVG con piezas
articuladas; Remotion anima y renderiza, ElevenLabs genera voces, efectos y música,
y FFmpeg procesa y masteriza el audio.

**Episodio entregado:** `entregas/dona-tere-ep01-dos-de-queso.mp4`, de la serie
*Doña Tere y los pedidos de medianoche*, capítulo 1, "Dos de queso" (67,7 s, −14,8 LUFS).

## Uso

```bash
npm install
export ELEVENLABS_API_KEY=sk_...          # tu clave de ElevenLabs
npm run produce                           # audio -> timeline -> render -> master
npm run produce -- series/<serie>/episodes/<ep>.json   # otro episodio
```

Pasos sueltos:

| Comando | Qué hace |
|---|---|
| `npm run audio` | Voces (TTS con marcas de tiempo por carácter), efectos y música con ElevenLabs. Procesa el audio con FFmpeg (efectos de voz, loudnorm). Tiene caché por hash: solo regenera lo que cambió. |
| `npm run timeline` | Resuelve el JSON y las duraciones reales de los audios en `public/generated/<ep>/timeline.json`. |
| `npm run render` | Renderiza con Remotion y masteriza con FFmpeg (−14 LUFS, faststart) en `out/<ep>.mp4`. |
| `npm run still -- 12.5 40` | Renderiza fotogramas sueltos (en segundos) para revisarlos. |
| `npm run studio` | Abre Remotion Studio para previsualizar. |

Si Chrome headless no está en la ruta por defecto, define `REMOTION_BROWSER`.

## Estructura

```
series/<serie>/series.json            reparto: voz de ElevenLabs, efecto FFmpeg y color de subtítulo por personaje
series/<serie>/episodes/*.json        episodios
pipeline/                             audio.ts, timeline.ts, render.ts, produce.ts
src/characters/                       rig.ts (pose/cara/visemas), DonaTere.tsx, actions.ts, props.tsx
src/sets/                             PupuseriaInterior.tsx, VillageNight.tsx
src/engine/                           Episode.tsx (cámara, planos, audio), actor.ts, overlays.tsx, Subtitles.tsx
public/generated/<ep>/                audio generado + manifest.json + timeline.json
```

## Formato de episodio (JSON)

**Tiempos.** En cualquier campo `at`, `until`, `end` o `from`/`to` puedes usar un número
(segundos) o un ancla con desfase:

- `"n1.end+0.4"` — fin real del audio de la línea `n1`
- `"v1[mamá].start"` — instante exacto en que se pronuncia la palabra «mamá» (alineamiento de ElevenLabs)
- `"v2[3].end"` — fin de la cuarta palabra de `v2`
- `"s2_llamada.start+1.3"`, `"shot.end-0.5"`, `"scene.end"`

Gracias a estas anclas, las animaciones siguen la duración real de las voces:
si cambias un texto y regeneras el audio, todo se reacomoda solo.

```jsonc
{
  "lines": { "v1": { "speaker": "voz_misteriosa", "text": "…", "ttsText": "… (opcional)" } },
  "sfx":   { "toc": { "prompt": "One heavy muffled knock under a floor", "duration": 1 } },
  "music": [ { "id": "m2", "prompt": "Dark suspense underscore…", "from": "s2.start", "to": "s5.start" } ],
  "sets": [{
    "id": "pupuseria", "type": "pupuseria_interior",
    "state": [ { "at": "s1.start+13.45", "lights": 0, "blend": 0.1 }, { "at": 50, "knock": true } ],
    "actors": [{ "id": "tere", "character": "dona_tere", "x": 520, "y": 1880, "scale": 0.9,
      "track": [
        { "at": 0, "action": "clean", "hold": "rag", "expression": "tired" },
        { "at": "v1[mamá].start", "expression": "surprised" },
        { "at": 11.3, "action": "walk", "moveTo": { "x": 1235, "y": 1880 }, "duration": 1.6 },
        { "at": "v2[tercera].start", "look": [1540, 2187] }
      ] }]
  }],
  "scenes": [{
    "id": "s2", "lines": [ { "line": "t1", "at": 4.6 }, { "line": "v1", "at": "t1.end+0.75" } ],
    "sfx": [ { "sound": "timbre", "at": 0, "until": 3.4 } ],
    "end": "v1.end+2.3",
    "shots": [{
      "id": "E", "at": 0, "set": "pupuseria", "transitionIn": { "type": "flash" },
      "camera": [ { "at": 0, "x": 1620, "y": 1070, "zoom": 2.3 }, { "at": 0.25, "x": 1620, "y": 1080, "zoom": 2.9, "ease": "back" } ],
      "shake": [ { "at": 0, "intensity": 0.6, "duration": 1.3 } ],
      "overlays": [ { "type": "onomatopoeia", "props": { "text": "¡RIIING!", "x": 540, "y": 470 } } ],
      "grade": "eerie", "freezeAt": 4.4, "subtitles": "bottom"
    }]
  }],
  "decision": { "options": [ { "key": "A", "label": "Levantar\nla baldosa", "icon": "tile" } ], "cta": "COMENTÁ A o B" }
}
```

**Disponible en el motor:**

- **Acciones:** `idle`, `restHands`, `clean`, `count`, `walk`, `backstep`, `reach`, `flipSwitch`, `phone`, `phoneFrozen`, `lookAtReceiver`, `lookDown`, `startle`, `frozen`, `handsOnCheeks`, `drop`, `flinch`. Se mezclan con fundidos (`blend`).
- **Expresiones:** `neutral`, `tired`, `content`, `smile`, `annoyed`, `surprised`, `confused`, `scared`, `terrified`, `frozen`, `suspicious`, `sad`. El parpadeo es automático.
- **Lip-sync:** automático cuando habla la voz asociada al personaje (`cast.character`), con visemas derivados del alineamiento por carácter.
- **Objetos en mano:** `rag`, `receiver`, `coin`, `spatula`.
- **Transiciones:** `cut`, `fade`, `iris`, `flash`, `whip`, `zoomBlur`.
- **Etalonaje:** `freeze`, `cold`, `eerie`.
- **Overlays:** `title`, `caption`, `onomatopoeia`, `speedlines`, `heartbeat`, `vignette`, `choice`, `flash`.
- **Efectos de voz (FFmpeg):** `clean`, `narrator`, `room`, `phone_ghost`.

Para añadir un personaje o set nuevo: crea el componente con la misma interfaz
(`CharacterRenderProps` / `SetModule`) y regístralo en `src/engine/registry.ts`.
