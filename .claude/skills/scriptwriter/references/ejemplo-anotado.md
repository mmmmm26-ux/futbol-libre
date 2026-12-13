# Ejemplo anotado: `dona-tere-ep02` «La tercera baldosa»

Archivo: [ejemplo-dona-tere-ep02.script.json](ejemplo-dona-tere-ep02.script.json) (ficción original
inventada para la skill; no es un episodio publicado). Compilado con:

```bash
cd cartoon-studio
npm run -s factory -- compile ../.claude/skills/scriptwriter/references/ejemplo-dona-tere-ep02.script.json --out /tmp/ep02.json
# Validación de dona-tere-ep02: OK (0 errores, 0 avisos)
# Estadísticas: lines=11, scenes=7, shots=21, sfx=5, music=1, estimatedSpeechSeconds=60.5
npm run -s factory -- estimate /tmp/ep02.json
# Créditos a gastar: ~2632 (tarifas con verificación parcial)
```

Usa `--out` a una ruta temporal para no crear `series/dona-tere/episodes/dona-tere-ep02.json`.
Para producirlo de verdad, cópialo a `series/dona-tere/scripts/dona-tere-ep02.script.json` y compila sin `--out`.

## Decisiones, escena por escena

| Escena | Caracteres | Decisión de guion | Por qué |
|---|---|---|---|
| `s1_gancho` | 112 | Primera línea con `gap: 0.2`; plano 1 `framing: "set"`, `subject: "baldosa"` con `grade: "eerie"`. | La primera palabra suena a 0.2 s y lo primero que se ve es el objeto del misterio. |
| | | `beats` con `state.tileGlow` en la palabra «respirara». | El set reacciona a la palabra clave: imagen y sonido dicen lo mismo. |
| | | `tts` con «...» (sin etiquetas v3). | La serie usa `eleven_multilingual_v2`. |
| `s2_contexto` | 145 | Cambio de set a `pueblo` (`village_night`) con `tiltDown` cielo → fachada → ventana. | Contraste visual y respiro; el contexto se cuenta con imágenes, no con más diálogo. |
| | | `transitionOut: "whip"` en el último plano. | Vuelta brusca al interior: el respiro termina. |
| `s3_llamada` | 93 | `gap: 1.4` en la primera línea de la escena; `beats` con `phoneRing` 0→1.2 s y `sfx timbre` con `until: 1.2`. | El timbre ocupa el hueco antes de la voz. |
| | | `blocking` mueve a Tere a la marca `telefono` con `hold: "receiver"`. | Corte duro: la escena empieza con ella ya contestando. |
| `s4_golpes` | 80 | Tres `beats` con el evento `knock: true` en «Uno», «Dos», «Tres». | Los eventos (`eventKeys`) se disparan en palabras exactas. |
| | | Plano 2 con `shake: 0.6` y `pushInFast`. | El golpe se siente en cámara. |
| `s5_grieta` | 87 | `endPad: 1.3`. | Silencio antes de la revelación (el público se inclina). |
| | | `backstep` con `params.speed: 0.6`. | Tere retrocede mientras la baldosa se parte. |
| `s6_revelacion` | 46 | Línea corta; `scene.state` sube `ghost` a 1; último plano `grade: "void"`. | La revelación es una frase; el resto lo hace la imagen. |
| `s7_decision` | 89 | `choice` con `ctaWord: "Comentá"` y `likeWord: "like"`, `decision` con iconos `tile` y `run`. | Un solo CTA, al final, después del payoff. |

Total: 652 caracteres hablados → `estimatedSpeechSeconds=60.5` (objetivo 60, rango 55–65).

## Ritmo de planos

21 planos en ~60 s ≈ 2.9 s de media. Cada escena tiene 3–4 planos; los cortes caen en
palabras clave (`"n2[muerta]"`, `"n4[Uno]"`, `"cta[like]"`).

## Qué cambiar si...

- **El compile dice que la voz supera el máximo**: recorta `s2_contexto` primero (es la escena de contexto).
- **Falta la lata como objeto visible**: hoy no existe un prop «lata» en el catálogo; la narración
  la nombra y la cámara muestra la baldosa brillando. Para mostrarla, pide el prop a `character-designer`
  (props de mano) o un estado nuevo del set a `environment-designer`.
- **La serie cambia a `eleven_v3`**: añade etiquetas en `tts` (`[whispers]` en la revelación).
