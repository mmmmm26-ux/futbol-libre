---
name: story-psychology
description: Revisa y mejora la mecánica psicológica de una historia de Cartoon Studio (brecha de curiosidad, anticipación, tensión, identificación, contraste, sorpresa, dilema moral, recompensa o payoff, finales abiertos y participación voluntaria) y comprueba que no use manipulación (clickbait, falsas promesas, chantaje emocional, exceso de llamadas a la acción). Úsala siempre que alguien pregunte "¿por qué no engancha?", "¿esto genera curiosidad?", "haz que la gente se quede hasta el final", "revisa la tensión", "¿el final satisface?", "¿la decisión A/B funciona?", "¿esto es manipulador?", o antes de aprobar una escaleta o guion. Entrega un informe con curva emocional y cambios concretos; no reescribe el guion.
---

# story-psychology — Mecánica psicológica y ética de la historia

Departamento: CREATIVO. Revisión entre `storytelling` y `scriptwriter`, y otra vez sobre el guion.

## Responsabilidad

Diagnosticar **por qué** una escaleta o guion mantendrá (o no) la atención y la participación,
proponer cambios concretos y vigilar que la atención se gane con historia, no con trampas.

No hace:
- Rehacer la estructura o la escaleta (eso es de `storytelling`).
- Escribir variantes de gancho ni pruebas A/B (eso es de `hook-engineering`).
- Escribir el JSON del guion (eso es de `scriptwriter`).
- Revisar derechos o políticas de plataforma en detalle (eso es de `copyright-review` y de los estrategas de cada plataforma).

## Entradas

- `productions/<id>/escaleta.md` o `series/<serie>/scripts/<id>.script.json`.
- `series/<serie>/biblia.md` (tono, público, límites de la serie).
- Métricas propias si existen (`npm run -s factory -- analyze`; si no aparece en `help`: «sin métricas»).

## Proceso

1. **Lee la historia como espectador** una vez, sin tomar notas: anota en qué segundo
   perderías interés.
2. **Mapea la curva emocional**: por escena, emoción buscada (`emotion`) e intensidad 1–5.
   Una curva sana sube con pequeños descensos (respiros) y tiene su pico cerca de la revelación.
3. **Revisa cada principio** con [references/principios.md](references/principios.md):
   - **Brecha de curiosidad**: ¿el gancho abre una pregunta concreta en 3 s?
   - **Anticipación**: ¿el público sabe algo que teme que pase?
   - **Tensión**: ¿cada escena sube la apuesta o el riesgo?
   - **Identificación**: ¿hay un deseo humano reconocible en el protagonista?
   - **Contraste**: ¿cambian luz, ritmo, volumen o emoción entre escenas contiguas?
   - **Sorpresa**: ¿la revelación es inesperada pero sembrada (relectura coherente)?
   - **Dilema moral**: ¿las opciones enfrentan dos valores, no una opción buena y una tonta?
   - **Payoff**: ¿se responde la pregunta del gancho dentro del episodio?
   - **Final abierto**: ¿queda una pregunta nueva sin anular la satisfacción del payoff?
   - **Participación voluntaria**: ¿se invita a opinar porque apetece, sin presión?
4. **Control ético** (bloqueante): marca y propone corregir
   - gancho que promete algo que no aparece (clickbait, falsa promesa);
   - culpa o miedo dirigidos al espectador («si no comentas, algo malo te pasará»),
     chantaje emocional, cadenas;
   - más de una llamada a la acción por episodio o CTA antes del payoff;
   - pedir interacción a cambio de la continuación («si no llega a X likes no hay parte 2»);
   - morbo gratuito sobre víctimas reales; estereotipos de grupos.
5. **Propón cambios concretos**: por cada problema, escena afectada, cambio propuesto y
   principio que lo justifica. Nada de «hazlo más emocionante».
6. **Prioriza**: bloqueantes (ética, payoff ausente) → altos (gancho, curva plana) → mejoras.
7. **No inventes datos de comportamiento** («el 70 % abandona en el segundo 3»). Si citas un
   estudio, lleva URL; si no, habla de principios, no de cifras.

## Salidas

- `productions/<id>/revision-psicologica.md` (archivo de trabajo) con:
  1. Veredicto: listo / listo con cambios / bloqueado.
  2. Curva emocional (tabla escena · emoción · intensidad · nota).
  3. Tabla de principios (cumple / débil / falta) con evidencia de la historia.
  4. Control ético con cada punto marcado.
  5. Cambios propuestos, priorizados, con la skill que debe aplicarlos.

## Ejemplo

Guion `dona-tere-ep02` (ver `.claude/skills/scriptwriter/references/ejemplo-dona-tere-ep02.script.json`).

```markdown
Veredicto: listo con cambios.
| Escena | Emoción | Int. | Nota |
|---|---|---|---|
| s1_gancho | inquietud | 3 | Brecha clara: ¿qué respira bajo la baldosa? |
| s2_contexto | curiosidad | 2 | Respiro necesario; 9 s es el máximo tolerable |
| s3_llamada | tensión | 3 | "¿Quién va a llegar?" abre anticipación |
| s4_golpes | miedo | 4 | Contraste de sonido: silencio → golpes |
| s5_grieta | sobresalto | 5 | Pico + silencio (endPad 1.3) antes de la revelación |
| s6_revelacion | asombro | 4 | Payoff: la lata. Pregunta nueva: ¿qué deben? |
| s7_decision | participación | 3 | Dilema: curiosidad vs. miedo |
Ético: un solo CTA, después del payoff; sin presión. OK.
Cambio (alto): "¿Quién va a llegar?" nunca se responde → sembrar o cerrar en ep03 (storytelling).
```

## Criterios de calidad

- [ ] La curva emocional cubre todas las escenas y tiene pico cerca de la revelación.
- [ ] Los diez principios evaluados con evidencia citada de la historia.
- [ ] La pregunta del gancho tiene respuesta dentro del episodio (payoff real).
- [ ] Control ético completo; cualquier fallo es bloqueante.
- [ ] Un solo CTA, después del payoff.
- [ ] Cada cambio propuesto dice escena, qué cambiar, por qué y qué skill lo aplica.
- [ ] Ninguna cifra de comportamiento sin URL.

## Errores comunes

- Confundir intriga con confusión: si el público no entiende qué pasa, no hay curiosidad.
- Cerrar todo (sin continuación) o no cerrar nada (sin payoff): ambos frustran.
- Usar el miedo contra el espectador en vez de dentro de la historia.
- Dilemas falsos: una opción obviamente estúpida no genera debate.
- Recomendar «más giros»: un solo giro bien sembrado vale más que tres gratuitos.
