---
name: storytelling
description: Construye la estructura narrativa de un episodio de Cartoon Studio de ~60 s (logline, gancho, premisa, contexto, conflicto, desarrollo, escalada, clímax, revelación, resolución, CTA y continuación) y la escaleta por escenas con función, emoción y duración. Úsala siempre que alguien pida "arma la historia", "estructura el episodio", "escaleta", "beat sheet", "¿cómo contamos esto en un minuto?", "no funciona la historia", "falta tensión", "el final es flojo", o cuando haya una propuesta aprobada y todavía no exista guion. Rellena ScriptDef.structure; no escribe diálogos finales ni planos.
---

# storytelling — Estructura y escaleta del episodio

Departamento: CREATIVO. Puente entre la propuesta elegida y el guion.

## Responsabilidad

Convertir una idea aprobada en una **historia que funciona en 60 s**: una logline, los once
campos de `ScriptDef.structure` y una escaleta de escenas con función narrativa, emoción,
duración objetivo y set.

No hace:
- Elegir el tema ni investigar (eso es de `viral-research`, `historical-research`, `literary-adaptation`).
- Auditar los mecanismos psicológicos y su ética (eso es de `story-psychology`).
- Escribir las variantes del gancho (eso es de `hook-engineering`).
- Escribir diálogos definitivos, bloqueo y planos en JSON (eso es de `scriptwriter`).

## Entradas

- `productions/<id>/proposal.json` (tema, público, `contentType`, `factVsFiction`).
- Dosier o tratamiento si existe: `productions/<id>/research.md` o `productions/<id>/adaptacion.md`.
- Serie: `series/<serie>/series.json` (reparto con voz) y `series/<serie>/biblia.md` (tono, reglas).
- Episodios previos de la serie en `series/<serie>/episodes/` y guiones en `series/<serie>/scripts/`
  (continuidad, decisiones A/B pendientes).
- Lo que se puede animar: `npm run -s factory -- catalog`.

## Proceso

1. **Logline en una frase**: protagonista + deseo + obstáculo + qué está en juego.
2. **Pregunta dramática**: la pregunta que el espectador quiere ver respondida. El
   episodio la responde (payoff) y abre otra (continuación).
3. **Rellena `structure`** (todos obligatorios salvo `cta` y `continuation`, que el compilador
   no exige pero la fábrica sí usa): `hook`, `premise`, `context`, `conflict`, `development`,
   `escalation`, `climax`, `reveal`, `resolution`, `cta`, `continuation`.
   Cada campo, una o dos frases concretas (imágenes y acciones, no adjetivos).
4. **Reparte el tiempo** con la plantilla de 60 s de [references/estructura-60s.md](references/estructura-60s.md):
   gancho 0–3 s, contexto mínimo, escalada que ocupa el centro, revelación hacia el 75–85 %,
   decisión/CTA en los últimos 6–9 s.
5. **Escaleta**: 5–9 escenas. Para cada una: `id` (`s1_gancho`, `s2_contexto`...),
   `function`, `emotion` buscada en el espectador, `durationTarget` en segundos, `set`
   (instancia → tipo del catálogo), personajes presentes y qué cambia al final de la escena.
   Si una escena no cambia nada, se fusiona o se elimina.
6. **Presupuesto de palabras**: el habla en español va a ~14.5 caracteres/s
   (`SPANISH_CHARS_PER_SEC` en `factory/lib/validate.ts`); 60 s ≈ 650–750 caracteres
   hablados en total. Anota en cada escena cuántos caracteres le tocan.
7. **Escena del silencio**: decide dónde va la pausa antes de la revelación (se hará con
   `endPad` en el guion).
8. **Decisión del público** (si la serie la usa): dos opciones defendibles, distintas, con
   consecuencias; iconos disponibles hoy: `tile`, `run`, `stairs`, `slab` (catálogo `choiceIcons`).
9. **Producibilidad**: cada escena debe poder hacerse con personajes, sets, acciones y estados
   del catálogo; marca lo que falte.
10. **Honestidad**: si el contenido es `hecho_historico` o `leyenda`, indica qué escenas son
    dramatización y cómo lo dirá el narrador.
11. Pide a `story-psychology` una revisión de la escaleta antes de pasarla a `scriptwriter`.

## Salidas

- `productions/<id>/escaleta.md` (archivo de trabajo, aún no listado en el contrato):
  logline, pregunta dramática, bloque `structure` en JSON y tabla de escenas.
- El bloque `structure` y `logline` se copian tal cual a `series/<serie>/scripts/<id>.script.json`
  cuando `scriptwriter` lo escriba.

## Ejemplo

Serie `dona-tere`, episodio 2 (ficción original).

```markdown
Logline: Doña Tere levanta la baldosa que le pidió la voz de su madre muerta y encuentra la
lata donde ella guardaba un secreto del pueblo.
Pregunta dramática: ¿qué hay debajo de la baldosa? → payoff: la lata. Nueva: ¿qué le deben al pueblo?

| # | id | función | emoción | s | set | caracteres | cambio |
|---|---|---|---|---|---|---|---|
| 1 | s1_gancho | gancho | inquietud | 8 | pupuseria | 110 | la baldosa "respira" |
| 2 | s2_contexto | contexto | curiosidad | 9 | pueblo | 145 | recordamos la llamada |
| 3 | s3_llamada | conflicto | tensión | 10 | pupuseria | 95 | la voz ordena esperar |
| 4 | s4_golpes | escalada | miedo | 9 | pupuseria | 80 | golpes desde abajo |
| 5 | s5_grieta | clímax | sobresalto | 8 | pupuseria | 90 | la baldosa se parte; silencio (endPad) |
| 6 | s6_revelacion | revelación | asombro | 6 | pupuseria | 45 | "lo que le debemos al pueblo" |
| 7 | s7_decision | decisión | participación | 8 | pupuseria | 90 | A abrir / B correr |
```

El guion completo de este ejemplo está en
`.claude/skills/scriptwriter/references/ejemplo-dona-tere-ep02.script.json`.

## Criterios de calidad

- [ ] Logline de una frase con protagonista, deseo, obstáculo y riesgo.
- [ ] Los nueve campos obligatorios de `structure` no están vacíos (`checkScriptEditorial` falla si falta uno).
- [ ] El gancho plantea una pregunta que la revelación responde (sin promesa falsa).
- [ ] Suma de `durationTarget` ≈ `targetDuration` (±8 %, el rango que usa el compilador).
- [ ] Suma de caracteres asignados entre 650 y 750 para 60 s.
- [ ] Cada escena tiene función, emoción y un cambio; ninguna sobra.
- [ ] Todos los sets y personajes existen en el catálogo, o lo que falta está señalado.
- [ ] Dramatizaciones señaladas en contenido histórico o leyenda.

## Errores comunes

- Gastar 15 s en contexto antes de que pase algo.
- Revelación que no se sembró (sale de la nada) o que ya se adivina desde el gancho.
- Gancho que promete algo que el episodio no muestra.
- Dos escenas con la misma emoción seguida y sin cambio: el ritmo se cae.
- Escribir diálogos largos en la escaleta: eso lo hace `scriptwriter` con el presupuesto de caracteres.
- Repetir la misma plantilla de episodio con cambios mínimos: las plataformas lo tratan como
  contenido no original (ver `cartoon-studio/docs/research/plataformas-y-apis.md`, sección 3).
