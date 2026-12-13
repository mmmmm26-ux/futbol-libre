---
name: storyboard-creator
description: Convierte el guion de Cartoon Studio en una lista de planos verticales 9:16 (los `shots` del guion estructurado) y la verifica sin gastar créditos con `factory storyboard` (hoja de contacto y HTML con un cuadro por plano) y `factory preview` (animatic de 540×960 sin voces). Úsala cuando alguien pida un storyboard, un desglose de planos, un animatic, una previsualización, «ver cómo queda antes de generar audio», la revisión de la hoja de contacto, o cuando un guion ya escrito necesite sus planos antes de aprobar el presupuesto. También sirve para auditar si un episodio cambia de composición cada 2–3 s y respeta las zonas seguras.
---

# Storyboard y animatic (sin créditos)

Todo se ejecuta desde `cartoon-studio/`. Ninguno de estos pasos llama a ElevenLabs.

## Responsabilidad

Traducir cada escena del guion en planos concretos (cuándo empieza cada uno, qué se ve y
qué función cumple) y comprobar visualmente, antes de gastar créditos, que el episodio
se entiende, tiene ritmo y no parece un slideshow.

**No hace:**
- Escribir ni corregir diálogos o narración (eso es de `scriptwriter`).
- Definir las reglas de tamaño de plano, movimiento, transición y grade (eso es de
  `cinematic-director`; aquí se aplican).
- Animar personajes ni estados del set más allá del bloqueo inicial (eso es de `animation-director`).
- El ritmo final con audio real ni el render final (eso es de `video-editor`).

## Entradas

- El guion `series/<serie>/scripts/<id>.script.json` (formato `ScriptDef` de
  `factory/lib/script.ts`) con escenas, líneas, `blocking` y `beats`, o un episodio JSON ya existente.
- El catálogo: `npm run -s factory -- catalog` (sets, marcas, encuadres y actores).
- Las reglas de cámara de `cinematic-director` y la biblia visual de la serie, si existe.

## Proceso

1. **Divide cada escena en golpes visuales.** Una idea por plano y un plano cada 2–3 s.
   Calcula los planos a partir del texto: el español hablado va a ~14,5 caracteres/s
   (`SPANISH_CHARS_PER_SEC` en `factory/lib/validate.ts`), así que una línea de 60
   caracteres (~4 s) necesita al menos 2 planos.
2. **Escribe los `shots` de cada escena en el guion** (`ScriptShot`):
   - `at`: el primer plano empieza al inicio de la escena. Para los demás usa
     `"linea[palabra]"` (corta 0,1 s antes de la palabra), `"linea"` (inicio de la línea),
     `"linea.end+0.2"` o segundos desde el inicio de la escena.
   - `framing` + `subject` (actor, marca o, con `framing: "set"`, un encuadre con nombre).
   - `move`, `dutch`, `transitionIn/Out`, `grade`, `shake`, `subtitles` y `overlays`
     (`onomatopoeia`, `speedlines`, `heartbeat`, `vignette`, `caption`, `flash`).
   - `note`: qué debe entender el espectador en este plano. Aparece en tu revisión.
   - `set`: solo si el plano es de otro set (inserto o punto de vista).
3. **Bloqueo mínimo**: `blocking` por escena (marca, acción, expresión, objeto en la mano,
   `look`) para que los encuadres tengan a quién mirar. La actuación fina es de `animation-director`.
4. **Compila y valida**:
   `npm run -s factory -- compile series/<serie>/scripts/<id>.script.json`.
   Escribe `series/<serie>/episodes/<id>.json` y muestra errores editoriales (`✖ guion`),
   avisos del compilador (`⚠ compilador`: marca o encuadre inexistente, actor en otro set) y
   el informe del validador. Corrige hasta que no queden errores.
5. **Genera el storyboard**:
   `npm run -s factory -- storyboard series/<serie>/episodes/<id>.json`.
   Produce `out/previews/<id>/storyboard.html` (tarjeta por plano con tiempo, set,
   transición, grade, escena y diálogo cercano), `out/previews/<id>/storyboard.png` (hoja de
   contacto de 6 columnas) y los cuadros en `out/previews/<id>/storyboard/s001.png…`.
   Las duraciones son estimadas: las voces que faltan se simulan en silencio.
6. **Revisa la hoja de contacto** con la lista de `references/revision-hoja-contacto.md`.
   Mira el PNG: lee la historia solo con las imágenes, en miniatura (el cuadro sale a escala 0,25).
7. **Genera el animatic** cuando el storyboard ya funcione:
   `npm run -s factory -- preview series/<serie>/episodes/<id>.json --scale 0.5`
   → `out/previews/<id>/animatic.mp4` (540×960, sin masterizar). Comprueba el movimiento,
   las transiciones y la legibilidad de los subtítulos (se generan con tiempos sintéticos).
8. **Itera** sobre el guion (no sobre el episodio compilado, porque se sobrescribe) y repite 4–7.
9. **Entrega**: rutas del HTML, el PNG y el animatic, más una lista de dudas para
   `cinematic-director` o `scriptwriter`. Desde aquí el episodio pasa a la estimación de
   costos (`factory estimate`) y a la aprobación del presupuesto. Ese paso no es tuyo.

## Salidas

- Los `shots` de cada escena del guion `*.script.json`, con `note`.
- El episodio compilado y validado `series/<serie>/episodes/<id>.json`.
- `out/previews/<id>/storyboard.html`, `storyboard.png` y `animatic.mp4`.
- Un informe breve de la revisión: plano a plano, qué cambiar y por qué.

## Ejemplo

Escena del guion (fragmento):

```json
{ "id": "s2", "function": "conflicto", "emotion": "inquietud", "set": "pupuseria",
  "lines": [ { "speaker": "narrador", "text": "Esa noche, el teléfono sonó a las doce en punto." } ],
  "blocking": { "tere": { "mark": "caja", "action": "count", "expression": "tired", "hold": "coin" } },
  "shots": [
    { "framing": "medium", "subject": "tere", "move": "drift", "note": "Rutina: cuenta monedas" },
    { "at": "s2_l1[teléfono]", "framing": "set", "subject": "telefono", "move": "pushInFast",
      "transitionIn": "flash", "shake": 0.5, "note": "El teléfono irrumpe",
      "overlays": [ { "type": "onomatopoeia", "props": { "text": "¡RIIING!", "x": 540, "y": 470 } } ] },
    { "at": "s2_l1[doce]", "framing": "closeup", "subject": "tere", "move": "pushIn", "note": "Reacción" }
  ] }
```

Después: `compile` → `storyboard` → revisar `storyboard.png` → `preview`.

## Criterios de calidad

- [ ] `compile` termina sin `✖` ni `⚠ compilador`, y `validate` sin errores.
- [ ] La historia se entiende solo con la hoja de contacto (sin leer los diálogos).
- [ ] Ningún plano estimado dura más de ~3,5 s, salvo la pantalla de decisión.
- [ ] El primer plano muestra algo intrigante antes de 1 s.
- [ ] No hay cuadros con fondo vacío, personajes cortados por el borde ni caras en el ~20 %
      inferior o el ~12 % derecho.
- [ ] Cada plano tiene `note` con su función.
- [ ] Revisaste el animatic completo al menos una vez.

## Errores comunes

- **Editar el episodio compilado en vez del guion.** El siguiente `compile` lo sobrescribe.
- **Planos anclados a palabras inexistentes.** `"s2_l1[telefono]"` sin tilde funciona, porque
  la comparación ignora tildes y mayúsculas, pero una palabra que no está en el texto
  hablado (`tts` si existe) da error. Las etiquetas `[whispers]` no cuentan como palabras.
- **Dar por buena la duración del storyboard.** Es estimada. Con el audio real los tiempos
  cambian, y los anclajes a palabras se reacomodan solos.
- **Creer que el animatic suena.** Sin audio generado, las voces van en silencio. Lo que ya
  está en caché sí suena.
- **Usar `npm run audio` para «ver cómo queda».** Ese comando gasta créditos. Para previsualizar
  basta con `storyboard` y `preview`.
