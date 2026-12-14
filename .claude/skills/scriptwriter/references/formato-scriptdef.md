# Guía de campos de `ScriptDef` (fuente de verdad: `cartoon-studio/factory/lib/script.ts`)

Si este documento y `script.ts` discrepan, manda `script.ts`. Vuelve a leer el tipo si el
compilador se queja de algo que aquí no aparece.

## Índice
1. Cabecera
2. Sets y actores
3. Líneas
4. Bloqueo y golpes (beats)
5. Planos (shots)
6. Sonido y música
7. Decisión del público
8. Expresiones de tiempo
9. Qué hace el compilador por ti
10. Mensajes frecuentes y su arreglo

## 1. Cabecera

| Campo | Obligatorio | Notas |
|---|---|---|
| `id` | sí | Igual al nombre del archivo sin `.script.json`; será el `id` del episodio. |
| `series` | sí | Carpeta en `series/`; el compilador lee `series/<serie>/series.json`. |
| `number` | no | Por defecto 1. |
| `workingTitle` | sí | Se convierte en `title` del episodio. |
| `contentType` | sí | `ficcion_original`, `adaptacion_literaria`, `hecho_historico`, `leyenda`, `divulgacion`. Si no es ficción original, `sources` es obligatorio. |
| `sources` | según tipo | `{ title, author?, year?, url?, rights, notes? }`. `rights` siempre. |
| `targetDuration` | sí | Segundos; el episodio acepta ±8 % (`min = 0.92×`, `max = 1.08×`). |
| `logline` | sí | Una frase. |
| `structure` | sí | `hook, premise, context, conflict, development, escalation, climax, reveal, resolution` obligatorios; `cta`, `continuation` opcionales. |
| `hookVariants` | no | `[{ id, technique, text }]` (de `hook-engineering`). |

## 2. Sets y actores

```json
"sets":   [{ "id": "pupuseria", "type": "pupuseria_interior", "state": { "lights": 0, "candles": 0.8 } }],
"actors": [{ "id": "tere", "character": "dona_tere", "set": "pupuseria", "mark": "baldosa", "x": 1300, "y": 2000, "scale": 0.9, "facing": 1 }]
```

- `type`: id de set de `factory catalog`. `state`: solo claves de `stateKeys` de ese set
  (otras dan aviso). Las claves de `eventKeys` (por ejemplo `knock`, `lightning`, `crows`) son
  eventos instantáneos: se disparan con `true` en un `beat`.
- `x`/`y` tienen prioridad sobre `mark`. Escalas usadas en episodios reales: `dona_tere` 0.9,
  personajes de 1920 en el cementerio 0.55.
- `facing`: 1 mira a la derecha, -1 a la izquierda. `z` por defecto 20.
- Un actor pertenece a un set. Si el mismo personaje aparece en dos sets, declara dos actores
  (`carter`, `carter_cripta`).

## 3. Líneas

| Campo | Notas |
|---|---|
| `id` | Opcional (por defecto `<escena>_l<n>`), pero ponlo: lo usarás en tiempos. Único en todo el guion. |
| `speaker` | Clave de `cast` en `series.json`. Si el reparto tiene `character` y ese rig está en escena, hace lip-sync. |
| `text` | Lo que se lee en subtítulos. |
| `tts` | Lo que se envía a la voz (pausas «...»; etiquetas `[whispers]`, `[shouting]` solo con `eleven_v3`). |
| `emphasis` | Palabras de `text` resaltadas en subtítulos. |
| `fx` | Efecto de voz del catálogo `voiceFx` (por defecto el del reparto). |
| `tempo` | 0.7–1.5; acelera sin cambiar el tono. |
| `gap` | Pausa antes de la línea (por defecto 0.3). En la primera línea del episodio, ≤ 0.8. |

## 4. Bloqueo y golpes

- `blocking[actorId]` se aplica al **inicio de la escena** (corte duro): `mark` o `x/y`, `action`,
  `params`, `expression`, `hold` (prop o `null`), `facing`, `look`, `offstage: true` (lo saca de cuadro).
- `beats[]` en un instante: `at` (obligatorio), `actor`, `action`, `params`, `expression`, `hold`,
  `look`, `moveTo` (marca o `{x,y}`, con `duration`, por defecto 1.5 s), `facing`, `state` (con
  `blend` y `ease`), `set` (si el estado es de otro set).
- `look`: id de actor, marca del set, `"camera"`, `[x, y]` o `null` (mirada libre).
- Parámetros conocidos de acciones (de `src/characters/actions.ts`): `walk {speed, stride}`,
  `backstep {speed}`, `reach {height}`, `flipSwitch {height}`, `clean {speed}`, `count {period}`,
  `holdLantern {raise}`, `walkLantern {speed, stride}`, `descend {speed}`.
- Props para `hold`: lista `props` del catálogo (`rag`, `receiver`, `handset`, `lantern`, `spool`, `coin`, `spatula`).

## 5. Planos

| Campo | Notas |
|---|---|
| `at` | Ignorado en el primer plano (siempre 0). En los demás, expresión de tiempo (el compilador adelanta 0.1 s los cortes a palabras). |
| `framing` | `establishing`, `wide`, `medium`, `closeup`, `extreme` (calculados desde la posición real del actor) o `set` (encuadre fijo del set). |
| `subject` | Con `set`: nombre en `cameras` del set. Si no: actor del mismo set o marca. Sin `subject`: encuadre `general` del set. |
| `move` | `static`, `pushIn`, `pushInFast`, `pullOut`, `panLeft`, `panRight`, `tiltUp`, `tiltDown`, `drift` (por defecto). |
| `dutch` | Grados de inclinación (3–6 para inquietud). |
| `set` | Para insertar un plano de otro set (punto de vista, inserto). |
| `transitionIn`/`transitionOut` | `cut`, `fade`, `flash`, `iris`, `whip`, `zoomBlur`. |
| `grade` | `none`, `freeze`, `cold`, `eerie`, `blood`, `void`. |
| `shake` | Intensidad de temblor (0.6 s). |
| `subtitles` | `bottom`, `top`, `center`, `none` (también por escena). |
| `overlays` | `title`, `caption`, `onomatopoeia`, `speedlines`, `heartbeat`, `vignette`, `flash` (ej.: `{ "type": "caption", "at": 0.3, "until": "shot.end", "props": { "text": "FLORIDA, 1920", "y": 300, "size": 70 } }`). |

Ritmo: 2–3 s por plano; aviso si > 6 s (salvo planos con decisión) o media > 3.5 s; < 0.35 s es ilegible.

## 6. Sonido y música

- `sfx` global: `{ "<id>": { "prompt": "<inglés, concreto>", "duration": <s> } }`. Créditos: 40/s (ver `config/pricing.json`).
- `scene.sfx[]`: `{ sound, at, until, loop, volume, fadeIn, fadeOut }`. `until: "scene.end"` corta al final de la escena.
- `music[]`: `{ id, prompt, from, to, volume, fadeIn, fadeOut }`; `from`/`to` pueden ser ids de escena
  (se convierten en `<escena>.start` y `<escena>.end`). Volumen ≤ 0.6 para no tapar voces.

## 7. Decisión del público

```json
"choice": { "ctaWord": "Comentá", "likeWord": "like" }            // en la escena final
"decision": { "question": "...", "options": [{ "key": "A", "label": "Abrir\nla lata", "icon": "tile" },
              { "key": "B", "label": "Salir\ncorriendo", "icon": "run" }], "cta": "COMENTÁ  A  o  B" }
```
`ctaWord` y `likeWord` deben aparecer en la última línea de la escena (o en `ctaLine`). Iconos: `tile`, `run`, `stairs`, `slab`.

## 8. Expresiones de tiempo (`at`, `until`)

| Forma | Significado |
|---|---|
| `2.5` | Segundos desde el inicio de la escena. |
| `"n1"` | Inicio de la línea `n1`. |
| `"n1[tumba]"` | Inicio de la palabra «tumba» en `n1` (con audio real, alineada al carácter). |
| `"n1.end+0.2"` | 0.2 s después de que termine `n1`. También `.start`, `.mid`. |
| `"scene.end"` | Fin de la escena (en `until`). |
| `"s3_llamada.start+1.0"` | Absoluto respecto a una escena (lo genera el compilador; úsalo poco). |

## 9. Qué calcula el compilador

Ids de planos (`<escena>_p<n>`), cámaras desde la posición real del actor y su escala, pistas de
animación por actor, estado de los sets en el tiempo, fin de escena (`última línea.end + endPad`,
por defecto 0.4), `targetDuration` ±8 %, superposición de decisión en cada plano de la escena con `choice`.

## 10. Mensajes frecuentes

| Mensaje | Arreglo |
|---|---|
| `✖ guion: Falta structure.X.` | Rellena el campo. |
| `✖ guion: contentType "..." exige fuentes verificables` | Añade `sources` con `rights` (o corrige el tipo). |
| `✖ guion: El gancho tarda más de 0.8 s en empezar.` | Baja `gap` de la primera línea. |
| `⚠ compilador: Marca "X" no existe en el set Y` | Usa una marca de ese set (`factory catalog`). |
| `⚠ compilador: Mirada a "X": no es actor ni marca.` | Corrige `look`. |
| `⚠ compilador: ... encuadre "X" no existe en Y (lista)` | Usa un nombre de la lista. |
| `⚠ compilador: "actor" está en el set A, no en B` | Encuadra un actor del set del plano o declara otro actor. |
| `⚠ compilador: Hablante "X" no está en el reparto` | Usa una clave de `cast` o pide a `series-creator` que la añada. |
| `⚠ Plano de N s sin cambio de composición` | Añade un plano con `at` a mitad de la línea. |
| `⚠ La voz estimada (~N s) ya supera el máximo` | Recorta texto; no subas `tempo` por encima de 1.5. |
| `⚠ Palabra destacada "X" no aparece` | Corrige `emphasis`. |
