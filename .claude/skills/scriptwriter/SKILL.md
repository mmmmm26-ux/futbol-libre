---
name: scriptwriter
description: Escribe el guion estructurado de un episodio de Cartoon Studio como ScriptDef JSON en series/<serie>/scripts/<id>.script.json (escenas con función, emoción, duración, iluminación, líneas con texto y TTS, bloqueo, golpes de acción, planos con encuadre y movimiento, efectos, música, subtítulos y decisión A/B), usando solo personajes, acciones, expresiones, sets, marcas y encuadres del catálogo, y lo compila con `factory compile` hasta que no haya errores. Úsala siempre que alguien pida "escribe el guion", "guion del episodio", "pasa la escaleta a guion", "diálogos", "script.json", "compila el guion", "arregla los errores del compile", o quiera cambiar texto, planos o tiempos de un episodio, aunque no diga "ScriptDef".
---

# scriptwriter — Guion estructurado (ScriptDef) y compilación

Departamento: CREATIVO. Etapa `script` de la producción.

## Responsabilidad

Transformar una escaleta aprobada en un `ScriptDef` válido que el compilador convierte en
episodio del motor **sin errores ni avisos evitables**.

No hace:
- La estructura ni la escaleta (eso es de `storytelling`); las variantes de gancho (eso es de `hook-engineering`).
- La revisión psicológica (eso es de `story-psychology`).
- La dirección de cámara fina y el storyboard (eso es de `cinematic-director` y `storyboard-creator`;
  aquí se escribe una primera lista de planos correcta y rítmica).
- Crear personajes, acciones o sets nuevos (eso es de `character-designer`, `animation-director` y `environment-designer`).
- Generar audio o gastar créditos (eso empieza después de `approval_budget`, con `production-manager`).

## Entradas

- `productions/<id>/escaleta.md` (logline, `structure`, escenas) y `hookVariants`.
- `series/<serie>/series.json`: claves del reparto (`cast`) = valores válidos de `speaker`;
  `character` del reparto = rig con lip-sync; `voice.model` decide si sirven etiquetas v3.
- `series/<serie>/biblia.md` si existe (tono, vocabulario, reglas).
- Catálogo real: `npm run -s factory -- catalog` (o `--json`). Es la única lista válida.
- Fuentes de la propuesta si `contentType` ≠ `ficcion_original`.
- **Estructura narrativa aprobada** si existe (`ScriptDef.outline` o `data/estructuras/<serie>/…`,
  ver `factory structure list <serie>`). Es obligatoria: el guion audiovisual no cambia su lógica.

## Proceso

0. **Lógica antes que imagen.** Si hay estructura aprobada, cada escena declara `story: ["b1", …]`
   con los acontecimientos que cuenta, todos y en el mismo orden; no añadas acontecimientos,
   reglas ni revelaciones. Si no la hay y el guion es nuevo, escríbela primero (formato
   `StoryOutline` en `factory/lib/outline.ts`) y compruébala gratis con
   `factory structure check <guion>` hasta que no haya contradicciones.

1. **Lee el catálogo** y anota para los sets que usarás: `marks`, `cameras` (encuadres para
   `framing: "set"`), `stateKeys` y `eventKeys`. Anota acciones, expresiones y props.
2. **Copia la cabecera**: `id` (= nombre del archivo y del episodio), `series`, `number`,
   `workingTitle`, `contentType`, `sources` (con `rights`), `targetDuration`, `logline`,
   `structure`, `hookVariants`.
3. **Declara `sets`** (instancia `id` → `type` del catálogo, `state` inicial con claves válidas)
   y **`actors`** (`id`, `character` del catálogo, `set`, `mark` o `x`/`y`, `scale`, `facing`).
   Un actor vive en un solo set; para otro set, declara otro actor.
4. **Escribe las líneas** escena por escena con el presupuesto de caracteres de la escaleta:
   - ~14.5 caracteres/s (`SPANISH_CHARS_PER_SEC`); 60 s ≈ 650–750 caracteres hablados en total.
   - `speaker` = clave de `cast`. `id` corto y único (`n1`, `t2`, `cta`).
   - `tts` para pausas («...») y, solo con `eleven_v3`, etiquetas como `[whispers]`.
   - `emphasis`: palabras que aparecen literalmente en `text`.
   - Primera línea del episodio con `gap` ≤ 0.8 (mejor 0.2–0.3): la primera palabra antes de 0.8 s.
   - Líneas de menos de 260 caracteres; mejor una idea por línea.
5. **Bloqueo y golpes**: `blocking` fija posición/acción/expresión/mirada al empezar la escena;
   `beats` cambian cosas en momentos precisos (`at` = `"línea[palabra]"`, `"línea"`,
   `"línea.end+0.2"` o segundos desde el inicio de la escena). Los cambios del set van en
   `beats[].state` o `scene.state` (con `blend` para fundir).
6. **Planos** (`shots`): el primero empieza en 0; los demás con `at`. Cambia de composición
   cada 2–3 s (el validador avisa con planos > 6 s o media > 3.5 s, y < 0.35 s es ilegible).
   `framing`: `establishing | wide | medium | closeup | extreme | set`;
   `move`: `static | pushIn | pushInFast | pullOut | panLeft | panRight | tiltUp | tiltDown | drift`.
   Con `framing: "set"`, `subject` es un encuadre de `cameras`; si no, un actor del mismo set o una marca.
   Extras: `dutch`, `grade` (catálogo), `transitionIn/Out` (catálogo), `shake`, `overlays`.
7. **Sonido**: `sfx` global con `prompt` en inglés y `duration`; en la escena, referencias con
   `at`/`until` (`"scene.end"` vale), `loop`, `volume` (≤ 1.2). `music` con `from`/`to` = ids de
   escena, `volume` ≤ 0.6. Cada segundo de efecto o música cuesta créditos: solo lo que se oye.
8. **Silencio y revelación**: `endPad` (por defecto 0.4) en la escena anterior a la revelación,
   0.8–1.5 s. La revelación, corta.
9. **Decisión**: última escena con `choice` (`ctaWord`, `likeWord` = palabras de la línea CTA) y
   `decision` global (`question`, dos `options` con `key`, `label`, `icon` del catálogo `choiceIcons`, `cta`).
   La escena con `choice` oculta los subtítulos automáticamente. Un solo CTA, al final.
   Añade `decisionConsequences: [{key, consequence}]`: qué cambia de verdad con cada opción, distinto entre A y B
   (sin eso: `decision_sin_consecuencias`). Nunca menciones votos que no se contaron (`voto_inventado`).
10. **Escribe el archivo** `series/<serie>/scripts/<id>.script.json` y compila:
    ```bash
    cd cartoon-studio && npm run -s factory -- compile series/<serie>/scripts/<id>.script.json
    ```
    Escribe `series/<serie>/episodes/<id>.json` y lo valida. Para probar sin tocar el episodio
    existente, usa `--out /ruta/temporal.json`.
11. **Corrige hasta 0 errores** (`✖ guion:` editoriales, `✖` del validador) y resuelve los avisos
    (`⚠ compilador:` marcas, miradas, actores o sujetos inexistentes; `⚠` de ritmo). Mira
    `estimatedSpeechSeconds` en las estadísticas: debe caer en `targetDuration` ±8 %.
12. Entrega a `storyboard-creator` (`factory storyboard`) y a `cost-manager` (`factory estimate`).

Guía de campos y expresiones de tiempo: [references/formato-scriptdef.md](references/formato-scriptdef.md).
Ejemplo completo que compila con 0 errores y 0 avisos:
[references/ejemplo-dona-tere-ep02.script.json](references/ejemplo-dona-tere-ep02.script.json),
anotado en [references/ejemplo-anotado.md](references/ejemplo-anotado.md).

## Salidas

- `series/<serie>/scripts/<id>.script.json` (`ScriptDef`, `factory/lib/script.ts`).
- `series/<serie>/episodes/<id>.json` generado por `compile` (no se edita a mano; se recompila).
- Resumen: caracteres hablados, `estimatedSpeechSeconds`, número de planos, salida de `compile`.

## Ejemplo

Escena de gancho (extracto del ejemplo completo):

```json
{
  "id": "s1_gancho", "function": "gancho", "emotion": "inquietud", "durationTarget": 8,
  "set": "pupuseria", "lighting": "solo velas y brasas; la baldosa con brillo tenue",
  "lines": [
    { "id": "n1", "speaker": "narrador", "text": "La tercera baldosa estaba tibia, como si alguien respirara debajo.",
      "tts": "La tercera baldosa estaba tibia... como si alguien respirara debajo.", "emphasis": ["tibia", "respirara"], "gap": 0.2 },
    { "id": "t1", "speaker": "tere", "text": "Mamá... si esto es una broma, no tiene gracia.", "emphasis": ["broma"] }
  ],
  "blocking": { "tere": { "action": "lookDown", "expression": "worried", "look": "baldosa" } },
  "beats": [
    { "at": "n1[respirara]", "state": { "tileGlow": 0.6, "blend": 0.8 } },
    { "at": "t1", "actor": "tere", "expression": "scared", "look": "camera" }
  ],
  "shots": [
    { "framing": "set", "subject": "baldosa", "move": "pushIn", "grade": "eerie" },
    { "at": "n1[como]", "framing": "closeup", "subject": "tere", "move": "drift" },
    { "at": "t1", "framing": "medium", "subject": "tere", "move": "pushIn" }
  ],
  "sfx": [{ "sound": "latido", "at": 0, "volume": 0.5 }]
}
```

Resultado de `compile` del ejemplo completo: `OK (0 errores, 0 avisos)`, 11 líneas, 7 escenas,
21 planos, `estimatedSpeechSeconds=60.5`; `factory estimate` ≈ 2632 créditos.

## Criterios de calidad

- [ ] `npm run -s factory -- compile <archivo>` termina con código 0: 0 errores y sin `✖ guion:`.
- [ ] Sin avisos `⚠ compilador:`; los de ritmo, resueltos o justificados por escrito.
- [ ] Todo `speaker` existe en `cast`; todo `character`, `action`, `expression`, `hold`, set `type`,
      `mark`, encuadre, `grade`, transición e `icon` existe en `factory catalog`.
- [ ] Caracteres hablados en el rango del objetivo (60 s ≈ 650–750) y `estimatedSpeechSeconds` en ±8 %.
- [ ] Primera línea con `gap` ≤ 0.8; planos de 2–3 s; `endPad` de silencio antes de la revelación.
- [ ] Cada escena tiene `function`, `emotion`, `durationTarget`, `lighting`, `lines`, `shots`.
- [ ] `contentType` correcto y `sources` con `rights` si no es ficción original; dramatización avisada.
- [ ] Un solo CTA, al final, con payoff ya entregado.
- [ ] Con estructura: `factory structure check <guion>` sin bloqueantes (cada acontecimiento
      contado en orden, causas anteriores a sus efectos, pistas antes de sus revelaciones).
- [ ] Texto original: nada copiado de guiones de otros creadores ni de traducciones protegidas.

## Errores comunes

- Usar una marca de otro set (`telefono` existe en `swamp_cemetery` y en `pupuseria_interior`,
  con coordenadas distintas; `look: "tumba"` solo vale en el cementerio).
- Encuadrar con `subject` un actor que está en otro set → aviso «está en el set X».
- `emphasis` con una palabra que no está en `text` (o escrita distinto).
- Etiquetas `[whispers]` en voces `eleven_multilingual_v2`.
- Editar `series/<serie>/episodes/<id>.json` a mano: se pierde al recompilar.
- Pasarse de caracteres y «arreglarlo» con `tempo` > 1.5 (suena artificial; rango 0.7–1.5).
- Declarar efectos largos con `loop` que no se oyen: cuestan créditos igual.
