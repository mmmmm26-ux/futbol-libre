# Gramática de planos para vertical 9:16 (referencia)

## Índice
1. Geometría de la cámara del motor
2. Zonas seguras (guía práctica)
3. Movimientos: valores exactos del compilador
4. Recetas por función narrativa
5. Diálogo en vertical
6. Transiciones y grades: cuándo sí y cuándo no
7. Encuadres con nombre disponibles

## 1. Geometría de la cámara del motor

- La cámara (`World` en `src/engine/Episode.tsx`) centra el punto `(x, y)` del set en el
  centro del cuadro y escala por `zoom`. Lo visible mide `1080/zoom` de ancho y
  `1920/zoom` de alto, en unidades del set.
- Ejemplo: `zoom: 2.4` en `swamp_cemetery` muestra 450×800 unidades del mundo de 2400×3400.
- Un punto del mundo `(wx, wy)` aparece en pantalla en
  `sx = 540 + (wx − x)·zoom` y `sy = 960 + (wy − y)·zoom`. Con esta fórmula compruebas si una
  cara cae dentro de una zona segura.
- `rot` gira el cuadro (ángulo holandés). `shake` suma ruido de ±40 px y ±2° que decae
  en `duration`.
- El validador avisa si el borde visible sale más de 200 unidades del set.
- Escala de los actores: `scale` del actor × `depthScale(y)` del set. Los actores más
  abajo en el piso se ven más grandes.

## 2. Zonas seguras (guía práctica, NO oficial)

`docs/research/plataformas-y-apis.md` confirma que **no hay márgenes oficiales en píxeles**
para contenido orgánico en TikTok, Reels ni Shorts. Solo hay plantillas de anuncios. Como
regla de trabajo del estudio:

| Zona del cuadro 1080×1920 | Qué tapa la app | Regla |
|---|---|---|
| ~20 % inferior (y > ~1536) | Usuario, descripción, música | Sin caras, texto ni acción clave |
| ~12 % derecho (x > ~950) | Botones (like, comentar, compartir) | Sin texto; caras no pegadas al borde |
| ~8 % superior (y < ~150) | Pestañas y cabecera de la app | Sin texto importante |

Lo que ya hace el motor:
- Subtítulos `bottom`: el bloque empieza en y = 1430. Una línea llega a ~1525; si el bloque
  salta a dos líneas, llega a ~1620 y entra en la zona inferior. Usa `top` (y = 230) o
  `center` (y = 880) cuando lo necesites.
- La llamada a la acción de la pantalla de decisión cae en la zona inferior: la versión
  `cartoon` la pone en y = 1720 y la versión `noir1920` en y = 1610 y y = 1790. Eso es
  código de `src/engine/overlays.tsx`. Si cambiarlo es prioritario, pídeselo al equipo técnico.

## 3. Movimientos: valores exactos del compilador (`applyMove`)

| `move` | Cambio entre el inicio y el fin del plano | Curva |
|---|---|---|
| `static` | zoom ×1,02 (respira, no queda muerto) | lineal |
| `drift` (por defecto) | x + 3 % del ancho visible, zoom ×1,05 | lineal |
| `pushIn` | zoom ×1,16 | lineal |
| `pushInFast` | zoom ×1,45 | acelera (`in`) |
| `pullOut` | zoom ×0,86 | lineal |
| `panLeft` / `panRight` | x ∓ 14 % del ancho visible | lineal |
| `tiltUp` / `tiltDown` | y ∓ 12 % del alto visible | `inOut` |
| `dutch: n` | rot = n al inicio y n·1,2 al final | igual al movimiento |

Curvas disponibles para claves manuales: `linear`, `in`, `out`, `inOut`, `back`
(rebote, ideal para el «golpe» de zoom), `elastic` y `step` (corte duro dentro del plano).

Truco de impacto con dos claves manuales: `{at:0, zoom:2.3}` → `{at:0.25, zoom:2.9, ease:"back"}`.
Simula un *crash zoom* sin cortar (así lo usa el plano `E_timbre` de `dona-tere-ep01`).

## 4. Recetas por función narrativa

| Función | Secuencia sugerida (2–3 s cada plano) |
|---|---|
| Gancho (0–3 s) | `extreme` o inserto del objeto + `pushInFast` → plano del misterio → reacción `closeup` |
| Contexto | `establishing` con `tiltDown` (de cielo a lugar) → `wide` del personaje en su tarea |
| Conflicto | `medium` + `drift` → inserto (`set`) del objeto que irrumpe → `closeup` de reacción |
| Escalada | planos cada vez más cerrados y cortos; `dutch` creciente; `shake` en los golpes |
| Clímax / susto | `extreme` + `flash` o `zoomBlur` + `shake`; grade `blood` o `void` en un plano |
| Revelación | silencio breve (lo decide `video-editor`) → `closeup` estático → `pushIn` lento sobre la palabra clave |
| Decisión | plano `wide` estable (la pantalla `choice` lo cubre) y `subtitles: "none"` |

## 5. Diálogo en vertical

El 9:16 casi nunca admite a dos personajes en `medium`. Opciones:
- Alterna planos individuales (`closeup` A → `closeup` B) y haz que cada uno mire hacia
  donde está el otro (`look` lo decide `animation-director`).
- Plano de dos en `wide` y luego un corte a `closeup` del que reacciona, no del que habla.
- Por encima del hombro: encuadra al que escucha de espaldas (`facing` opuesto), en primer término.

## 6. Transiciones y grades: cuándo sí y cuándo no

- `cut`: el 80–90 % de los cortes. En `voz-tumba-ep01` hubo 28 de 31.
- `whip`: cambio de lugar con energía. Ponlo como `transitionOut` del plano anterior para que el barrido salga.
- `flash`: relámpago, golpe, foto. Se combina bien con `shake`.
- `fade`: abre o cierra el episodio, o marca una elipsis temporal.
- `iris`: remate cómico o cierre «de caricatura clásica». Evítalo en terror serio.
- `zoomBlur`: impacto o entrada a un recuerdo.
- Duración: el compilador pone 0,25 s (`fade`: 0,3 s). En el episodio JSON, sin
  `duration`, el timeline usa 0,4 s.
- Grades: `cold`, `eerie`, `blood`, `void` y `freeze` (este último necesita `freezeAt`). No
  hay `warm`, aunque lo mencione un comentario de `types.ts`.

## 7. Encuadres con nombre disponibles

Consulta siempre `npm run -s factory -- catalog`. A la fecha:
- `pupuseria_interior`: general, plancha, telefono, baldosa
- `village_night`: cielo, fachada, ventana
- `swamp_cemetery`: general, establecer, tumba, cielo, arbol, pantano
- `tomb_stairs`: desdeAbajo, boca, fondo

Si falta un encuadre que se repite mucho, pídele a `environment-designer` que lo añada al
set (`cameras`).
