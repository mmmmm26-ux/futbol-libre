---
name: cinematic-director
description: Dirección cinematográfica de los episodios verticales 9:16 de Cartoon Studio. Decide el tamaño de cada plano (establishing, wide, medium, closeup, extreme, set), el movimiento de cámara (pushIn, pullOut, pan, tilt, drift, dutch), las transiciones, el etalonaje (grade) y la composición, con zonas seguras para las interfaces de las redes. Úsala cuando haya que planificar o corregir la cámara de un episodio o guion, cuando el video «se siente estático» o «es un slideshow», cuando el validador avise de planos largos, o cuando alguien hable de planos, encuadres, lenguaje de cámara, dirección de fotografía, ángulo holandés, zoom, transición, grade, zona segura o «dónde pongo al personaje en el cuadro».
---

# Director cinematográfico (vertical 9:16)

Todo se ejecuta desde `cartoon-studio/`. Cuadro final: 1080×1920 a 30 fps.

## Responsabilidad

Decidir cómo se ve cada plano: tamaño, movimiento, ángulo, transición, etalonaje y
composición dentro del cuadro vertical. La cámara debe contar la historia y cambiar de
composición cada 2–3 s. No basta con una imagen fija con zoom lento, que se ve como un slideshow.

**No hace:**
- El desglose del guion en planos ni el animatic (eso es de `storyboard-creator`).
- La actuación de los personajes ni los cambios de estado del set (eso es de `animation-director`).
- El ritmo final, los silencios, la pantalla de decisión ni el render (eso es de `video-editor`).
- La paleta, el *look* de la serie ni la tipografía (eso es de `art-director`).
- El texto del guion (eso es de `scriptwriter`).

## Entradas

- El guion estructurado `series/<serie>/scripts/<id>.script.json` (formato `ScriptDef` de
  `factory/lib/script.ts`) o el episodio `series/<serie>/episodes/<id>.json` (`EpisodeDef`).
- El catálogo real: `npm run -s factory -- catalog`. Da los encuadres con nombre (`cameras`),
  las marcas (`marks`), el tamaño de cada set, las transiciones y los grades disponibles.
- La biblia visual `series/<serie>/biblia.md`, si existe (la escribe `art-director`).

## Proceso

1. **Lee la función de cada escena** (`function`, `emotion` en el guion). Es la base de toda
   decisión: el gancho pide impacto, el contexto pide orientación y la revelación pide un plano cerrado.
2. **Asigna un tamaño de plano por golpe narrativo.** El compilador (`frameActor` en
   `factory/lib/script.ts`) calcula la cámara a partir de la posición real del actor y de
   `CHARACTER_META.headY/height` (`src/engine/registry.ts`):

   | `framing` | Altura visible del personaje | Úsalo para |
   |---|---|---|
   | `establishing` | 3,2× (personaje pequeño) | Situar lugar y hora, primer plano de escena |
   | `wide` | 1,6× (cuerpo entero con aire) | Acción física, desplazamientos, dos personajes |
   | `medium` | 0,8× (cintura arriba) | Diálogo, gesto de manos con objeto |
   | `closeup` | 0,46× (cara y hombros) | Emoción, reacción, frase clave |
   | `extreme` | 0,26× (solo ojos y boca) | Shock, revelación, susto |
   | `set` + `subject: "<encuadre>"` | Encuadre con nombre del set | Insertos, cielo, objetos (p. ej. `baldosa`, `tumba`) |

   El compilador deja «aire» hacia donde mira el personaje (6 % del ancho visible) y en
   `wide`/`establishing` pone los pies al 80 % de la altura del cuadro.
3. **Elige el movimiento** (`move`; si no indicas nada, el compilador usa `drift`):
   `static` (zoom ×1,02), `drift` (×1,05 y deriva lateral del 3 %), `pushIn` (×1,16),
   `pushInFast` (×1,45, acelera), `pullOut` (×0,86), `panLeft`/`panRight` (14 % del ancho),
   `tiltUp`/`tiltDown` (12 % del alto). `dutch: <grados>` inclina la cámara y la inclinación
   crece ×1,2 durante el plano. Detalle y recetas en `references/gramatica-vertical.md`.
4. **Varía la composición cada 2–3 s.** Alterna tamaños (nunca dos planos seguidos del
   mismo tamaño sobre el mismo sujeto sin cambiar ángulo o movimiento). Corta sobre la palabra
   clave: `"at": "v1[tumba]"` en el guion (el compilador adelanta el corte 0,1 s), o
   `"at": "v1[tumba].start-0.1"` en el episodio.
5. **Transición por significado** (`transitionIn`/`transitionOut`): `cut` por defecto;
   `whip` para saltos de lugar o de tiempo con energía; `flash` para el shock o el relámpago;
   `fade` para la elipsis o el cierre; `iris` para el remate cómico; `zoomBlur` para el
   impacto. Máximo una transición «vistosa» cada ~10 s. Lo demás va en corte seco.
6. **Etalonaje por plano** (`grade`), además del *look* global de la serie:
   `cold` (tensión fría), `eerie` (sobrenatural, verdoso), `blood` (rojo de clímax),
   `void` (oscuridad, contraste alto) y `freeze` (solo junto a `freezeAt`: imagen congelada
   con marco de cómic). Úsalos como acento, no en todos los planos.
7. **Composición y zonas seguras** (guía práctica, no oficial; ver
   `references/gramatica-vertical.md`): deja caras, texto y acción clave fuera del ~20 %
   inferior (y > 1536) y del ~12 % derecho (x > 950) del cuadro, donde las apps ponen botones
   y la descripción. Los subtítulos `bottom` empiezan en y = 1430. Si la acción ocurre
   abajo, usa `subtitles: "top"` o `"center"` en ese plano.
8. **Ajuste fino en el episodio JSON** (opcional): `camera` es una lista de
   `CameraKey {at, x, y, zoom, rot?, ease?}` con `at` relativo al plano (`0`,
   `"shot.end"`). El cuadro visible mide `1080/zoom × 1920/zoom` unidades del set. Añade
   `shake: [{at, intensity, duration}]` para golpes y `freezeAt` para congelar.
9. **Verifica sin gastar créditos:**
   - `npm run -s factory -- validate <episodio.json>`: avisa si un plano dura < 0,35 s o
     > 6 s, si el plano medio dura > 3,5 s o si la cámara sale del set (verás fondo vacío).
   - `npm run -s factory -- storyboard <episodio.json>`: un cuadro por plano en
     `out/previews/<id>/storyboard.html`.
   - Fotogramas sueltos: `EPISODE_ID=<id> npm run still -- 3.2 7.5` (segundos), o
     `EPISODE_ID=<id>__preview` si todavía no hay audio.

## Salidas

- Lista `shots` del guion con `framing`, `subject`, `move`, `dutch`, `transitionIn/Out`,
  `grade`, `shake` y `subtitles` decididos, o cámaras ajustadas en el episodio JSON.
- Una nota por escena con la intención de cámara (en el campo `note` de cada plano del guion).
- Un informe de validación sin errores ni avisos de cámara.

## Ejemplo

Gancho de terror (escena `s1`, set `cementerio`, actor `carter`):

```json
"shots": [
  { "framing": "set", "subject": "tumba", "move": "pushIn", "dutch": -3, "shake": 0.6 },
  { "at": "h1[desde]", "framing": "set", "subject": "desdeAbajo", "set": "cripta", "move": "tiltUp" },
  { "at": "h2", "framing": "extreme", "subject": "carter", "move": "pushInFast", "dutch": -5,
    "transitionOut": "whip", "note": "Ojos de Carter al oír 'amigo'" }
]
```

Tres composiciones en ~5 s: objeto, punto de vista desde la cripta y ojos. Cada corte cae sobre una palabra.

## Criterios de calidad

- [ ] `factory validate` sin avisos de cámara: ningún plano < 0,35 s ni > 6 s (salvo la
      pantalla de decisión), plano medio ≤ 3,5 s y ningún encuadre fuera del set.
- [ ] El primer plano engancha antes de 1 s y no empieza en `establishing` estático.
- [ ] No hay dos planos consecutivos con el mismo tamaño, sujeto y movimiento.
- [ ] Cada revelación o frase clave tiene `closeup` o `extreme` y un corte sobre la palabra.
- [ ] Caras y objetos clave quedan fuera del ~20 % inferior y del ~12 % derecho del cuadro.
- [ ] Hay a lo sumo una transición vistosa (`whip`, `flash`, `zoomBlur`, `iris`) cada ~10 s.
- [ ] Los grades acentúan el momento y no cambian en cada plano.
- [ ] Revisaste la hoja de storyboard o el animatic, no solo el JSON.

## Errores comunes

- **Zoom lento sobre una imagen fija durante 6–8 s.** Es el «slideshow» que penalizan las
  plataformas por contenido poco original. Corta o cambia el tamaño de plano.
- **Encuadrar una marca vacía.** Con `subject` igual a una marca (no a un actor), el compilador
  encuadra como si hubiera un personaje de escala 0,55 (rig `carter`). Para objetos, usa
  `framing: "set"` con un encuadre con nombre o ajusta la cámara a mano.
- **Plano con el actor de otro set.** El compilador avisa si `subject` está en otro set:
  pon `set` en el plano o cambia el sujeto.
- **Zoom extremo en un set pequeño.** Con `zoom` < ~0,5 en sets de 1300–1400 de ancho se ve
  el fondo negro. El validador lo avisa: obedécelo.
- **Subtítulos encima de la cara.** Con el personaje en la mitad inferior, cambia `subtitles`
  del plano a `top`.
- **`freeze` sin `freezeAt`.** Ese grade no hace nada si el plano no tiene `freezeAt`.
