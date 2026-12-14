---
name: animation-director
description: Dirige la actuación y la animación de Cartoon Studio. Escribe las pistas de los actores (acción, expresión, mirada, desplazamientos, objetos en la mano, orientación, fundidos) y los cambios de estado de los sets, sincronizados con palabras exactas del audio (`"v1[mamá].start"`), y crea acciones nuevas en `src/characters/actions.ts` cuando hace falta. Úsala cuando los personajes «se ven tiesos», «no reaccionan», «flotan» o «patinan», cuando haya que bloquear una escena, hacer que alguien camine hasta una marca, mire al teléfono, se sobresalte en una palabra, sostenga un objeto, o que se apaguen las luces, caiga un relámpago o se abra una losa en el momento justo. También para preguntas sobre lip-sync, parpadeo, `blend`, `until`, `moveTo` o `look`.
---

# Director de animación

Todo se ejecuta desde `cartoon-studio/`.

## Responsabilidad

Que los personajes actúen: anticipen, reaccionen en la palabra justa, miren a lo que
importa y nunca queden congelados sin intención. Que el set responda a la historia (luces,
niebla, golpes) sincronizado con el audio real.

**No hace:**
- Encuadres ni movimientos de cámara (eso es de `cinematic-director`).
- Dibujar o modificar el cuerpo de un personaje (eso es de `character-designer`).
- Crear estados nuevos de un set (eso es de `environment-designer`; aquí solo se usan).
- Decidir el texto o la interpretación de la voz (eso es de `scriptwriter` y `voice-director`).

## Entradas

- El guion (`blocking` y `beats` por escena) o el episodio JSON (`sets[].actors[].track` y `sets[].state`).
- El catálogo: `npm run -s factory -- catalog` (acciones, expresiones, objetos, `stateKeys`,
  `eventKeys` y marcas).
- Lo que hace cada acción y qué parámetros acepta: `references/catalogo-acciones.md`.

## Proceso

1. **Marca los golpes emocionales** de cada línea: la palabra que dispara la reacción
   («mamá», «muerto», «tumba»). Ancla ahí la reacción: `"at": "v1[mamá].start"` o, en el
   guion, `beats: [{ "at": "s2_l3[mamá]", "actor": "tere", "expression": "surprised" }]`.
   La palabra se busca en el texto hablado (`ttsText` sin etiquetas) e ignora mayúsculas y tildes.
2. **Bloqueo** al inicio de cada escena (`blocking` en el guion): marca, acción base,
   expresión, objeto en la mano, `facing` y `look`. El compilador lo convierte en una clave
   con `blend` casi nulo para que no se vea el salto de una escena a otra.
3. **Escribe la pista** (`TrackItem`) con estos campos:
   - `action` + `params`: el cambio entre acciones se funde en `blend` segundos (por defecto
     0,25; en las expresiones, 0,18). `until`: vuelve a `idle`/`neutral` en ese instante.
   - `expression`: una por cambio emocional; no la cambies con cada palabra.
   - `look`: `[x, y]` del mundo, `"camera"` (mirada a cámara) o `null`. En el guion también
     acepta el id de un actor o de una marca. Gira pupilas y cabeza en 0,25 s.
   - `moveTo: {x, y}` + `duration` + `ease`: desplazamiento. Combínalo con `walk`/`backstep`
     y la misma duración. En el guion, `moveTo: "<marca>"`.
   - `hold: "lantern"` (mano derecha) o `holdHand: "L"`; `"nombre@translate(…) rotate(…)"`
     ajusta la posición del objeto; `hold: null` lo suelta.
   - `facing: 1 | -1` voltea al personaje. `z` lo cambia de capa (pasar detrás de un mostrador).
4. **Principios de actuación** (aplícalos en cada golpe):
   - *Anticipación*: 0,1–0,2 s antes de la reacción grande (por ejemplo, `flinch` o `lookDown`).
     `startle` ya la trae incorporada.
   - *Reacción después de la causa*: el sobresalto va 0,05–0,15 s después del sonido o la palabra, nunca antes.
   - *Escalonar*: si reaccionan dos personajes, sepáralos 0,2–0,4 s.
   - *Hold*: después de la revelación, deja 0,5–1 s de expresión sostenida (`frozen`,
     `terrified`) antes del siguiente movimiento.
   - *Nada muerto*: `idle` ya respira. Más de ~4 s sin cambio de acción, expresión o mirada se
     siente como una imagen fija: añade un `look` o un microgesto.
   - *Caminar sin patinar*: el ciclo de `walk` va a 1,7 pasos/s × `speed`. Para recorridos
     largos sube `speed` o la `duration`, y revísalo en el animatic.
5. **Estados del set** sincronizados con el audio: en el episodio,
   `sets[].state: [{ "at": "s1.start+13.45", "lights": 0, "blend": 0.1 }]`. En el guion,
   `scene.state` o `beats[].state`. Los eventos (`knock`, `lightning`, `crows`, `tremor`)
   se disparan con `true` y conviene sumarles un efecto de sonido en el mismo instante
   (coordinado con `sound-designer`).
6. **Lip-sync y parpadeo** son automáticos: la boca se mueve cuando habla una voz cuyo
   `cast.character` coincide con el personaje, y el parpadeo aparece mientras `lid < 1.2`. No
   los animes a mano. Para que alguien hable de espaldas o fuera de cuadro, deja la línea y
   encuádralo de otra forma.
7. **Acción nueva**, solo si ninguna sirve: añade una función
   `(t, params) => ({ pose, face? })` a `ACTIONS` en `src/characters/actions.ts`. Usa `t`
   (segundos desde que empezó), `breath`, `walkCycle`, `noise`, `ease`, `clamp` y `bump`.
   Respeta la convención de brazos de `rig.ts` (hombro 0 colgando, −90 horizontal). Pruébala
   en RigTest (`src/dev/RigTest.tsx`, `COMPOSITION=RigTest npm run still -- 0 0.5 1`) con
   los dos tipos de rig.
8. **Verifica**: `factory validate` (acciones, expresiones, objetos y anclas existen),
   `factory preview` (animatic) y fotogramas en los instantes clave con
   `EPISODE_ID=<id>__preview npm run still -- <t>`. Con audio real, repite con `EPISODE_ID=<id>`.

## Salidas

- `blocking` y `beats` en el guion, o `track` y `state` en el episodio JSON, validados.
- Acciones nuevas en `actions.ts` (si las hubo), con un comentario de una línea y sus parámetros.
- Lista de momentos clave con su tiempo y el fotograma revisado.

## Ejemplo

Doña Tere oye «mamá» en el teléfono y se paraliza:

```json
"track": [
  { "at": 0, "action": "phone", "expression": "tired", "hold": "receiver" },
  { "at": "v1[mamá].start-0.1", "action": "flinch", "blend": 0.08 },
  { "at": "v1[mamá].start+0.05", "action": "phoneFrozen", "expression": "terrified", "blend": 0.12 },
  { "at": "v1.end+0.3", "look": [1540, 2187] },
  { "at": "v1.end+1.4", "action": "lookAtReceiver", "expression": "frozen" }
]
```

## Criterios de calidad

- [ ] `factory validate` sin errores de acción, expresión, objeto ni ancla.
- [ ] Cada palabra clave del guion tiene una reacción visible en ±0,15 s.
- [ ] Ningún personaje en cuadro pasa más de ~4 s sin cambio de acción, expresión o mirada.
- [ ] Las miradas apuntan a lo que importa (otro actor, el objeto, la cámara en la decisión).
- [ ] Los desplazamientos no patinan ni atraviesan objetos de la capa delantera.
- [ ] Los objetos aparecen en la mano antes de usarse y se sueltan (`null`) cuando caen.
- [ ] Cada evento del set (relámpago, golpe) tiene su sonido en el mismo instante.

## Errores comunes

- **Anclar a una palabra que no existe** en el texto hablado (o que solo está en `text` y
  no en `ttsText`). El validador lo marca como error.
- **Expresiones que parpadean.** Cambiarlas en cada palabra se ve nervioso. Una por intención.
- **`blend` largo en un susto.** 0,25 s en un sobresalto se ve en cámara lenta. Usa 0,05–0,12.
- **`moveTo` sin acción de caminar.** El personaje flota por el piso.
- **Olvidar `until`.** La acción sigue indefinidamente hasta la siguiente clave.
- **Animar la boca del narrador.** Un narrador sin `character` no mueve ninguna boca. Si el
  narrador es un personaje en pantalla, asigna `cast.<voz>.character`.
- **Dos actores del mismo `character`.** Los dos harían lip-sync a la vez.
