---
name: hook-engineering
description: Diseña los primeros 1–3 segundos de un episodio de Cartoon Studio, con varias variantes de gancho etiquetadas por técnica (ScriptDef.hookVariants {id, technique, text}), cada una con un payoff real dentro del episodio, y planifica pruebas A/B honestas (una variable a la vez, sin resubir casi-duplicados, respetando las reglas de cada plataforma). Úsala siempre que alguien pida "un gancho", "hook", "los primeros segundos", "que no deslicen", "variantes de inicio", "prueba A/B del arranque", "¿qué frase abre mejor?", "la gente se va al principio", aunque no diga "hook". Prohíbe clickbait, falsas promesas, chantaje emocional y exceso de llamadas a la acción.
---

# hook-engineering — Ganchos y pruebas A/B honestas

Departamento: CREATIVO. Trabaja sobre la escaleta (`storytelling`) antes o durante el guion.

## Responsabilidad

Escribir **3–5 variantes de gancho** etiquetadas por técnica, todas fieles al contenido del
episodio, elegir la principal y planificar cómo compararlas sin engañar al público ni a las
plataformas.

No hace:
- La estructura completa ni el resto de escenas (eso es de `storytelling` y `scriptwriter`).
- La revisión psicológica de todo el episodio (eso es de `story-psychology`).
- Los textos en pantalla de cada red, títulos, captions y hashtags (eso es de
  `tiktok-strategist`, `instagram-strategist`, `facebook-strategist` y similares).
- Importar ni analizar métricas (eso es de `factory metrics import` / `factory analyze` y su skill de análisis).

## Entradas

- `productions/<id>/escaleta.md` o `series/<serie>/scripts/<id>.script.json` (sobre todo
  `structure.hook`, `structure.reveal` y la primera escena).
- Reparto y voces: `series/<serie>/series.json` (modelo de voz: las etiquetas de `eleven_v3`
  como `[whispers]` solo sirven en voces con ese modelo).
- Recursos de imagen del primer plano: `npm run -s factory -- catalog` (encuadres `set`, estados).

## Proceso

1. **Escribe el payoff primero**: copia `structure.reveal`. Cada gancho debe apuntar a algo que
   ese payoff (u otro momento del episodio) cumpla. Si un gancho no tiene payoff, se descarta.
2. **Escribe 3–5 variantes** con técnicas distintas de
   [references/tecnicas.md](references/tecnicas.md) (imagen inquietante, pregunta directa,
   in media res, contradicción, cuenta atrás, dato verificado, primera persona confesional...).
   Usa `id` cortos (`h1`, `h2`...) y `technique` en `snake_case`.
3. **Mide cada variante**: ≤ 70 caracteres hablados (≈ 5 s a 14.5 car/s); la palabra clave
   en los primeros 2 s; legible como subtítulo; sin depender de contexto previo.
4. **Diseña lo visual del primer plano**: qué se ve en el segundo 0 (encuadre del set,
   estado, personaje). La primera palabra empieza antes de 0.8 s: `gap` de la primera línea
   ≤ 0.8 (`checkScriptEditorial` lo exige) y, mejor, 0.2–0.3.
5. **Filtro ético** (cualquier «sí» descarta la variante):
   - ¿Promete algo que no aparece en el episodio? (clickbait)
   - ¿Dice «real» o «verdadero» de algo inventado?
   - ¿Usa culpa, miedo o presión contra el espectador? (chantaje emocional)
   - ¿Pide likes, follows o comentarios en el gancho? (el CTA va una sola vez, al final)
   - ¿Usa cifras o «tendencias» sin fuente?
6. **Elige la principal** y escribe su texto como primera línea del guion
   (`scenes[0].lines[0]`); el resto queda en `hookVariants`.
7. **Plan A/B** (opcional) según [references/ab-honesto.md](references/ab-honesto.md):
   una sola variable (solo la frase, o solo el primer plano), hipótesis escrita antes,
   métrica elegida antes (retención a 3 s, vista completa), y respeta las reglas de
   originalidad de cada plataforma. Nunca publiques dos videos casi idénticos en la misma cuenta
   para «probar»; usa las herramientas de prueba que ofrezca la plataforma si existen y están
   verificadas, o compara entre episodios distintos con la misma variable.

## Salidas

- `hookVariants` en `series/<serie>/scripts/<id>.script.json`:
  `[{ "id": "h1", "technique": "imagen_inquietante", "text": "..." }, ...]`.
- `structure.hook` actualizado con la variante principal y la primera línea de la escena 1.
- Si hay prueba A/B: `productions/<id>/ab-plan.md` (archivo de trabajo) con hipótesis,
  variable, métrica, plataforma, duración y regla de decisión.

## Ejemplo

Payoff del episodio `dona-tere-ep02`: bajo la baldosa está la lata de la madre.

```json
"hookVariants": [
  { "id": "h1", "technique": "imagen_inquietante", "text": "La tercera baldosa estaba tibia, como si alguien respirara debajo." },
  { "id": "h2", "technique": "pregunta_directa", "text": "¿Levantarías una baldosa porque te lo pidió tu mamá muerta?" },
  { "id": "h3", "technique": "in_media_res", "text": "Mamá... si esto es una broma, no tiene gracia." }
]
```

Descartada: «Lo que encontró bajo el piso te dejará sin palabras» → promesa genérica, sin
técnica narrativa y típica de clickbait. Descartada: «Comenta antes de que sea tarde» → CTA y presión en el gancho.

Plan A/B: hipótesis «la pregunta directa (h2) retiene mejor a 3 s que la imagen (h1) en
este público»; variable única: frase inicial; mismo primer plano; se prueba en los episodios 3
y 4 alternando técnica, no resubiendo el ep02.

## Criterios de calidad

- [ ] 3–5 variantes, cada una con `id`, `technique` y `text`.
- [ ] Técnicas distintas entre sí (no cinco preguntas reformuladas).
- [ ] Cada variante tiene payoff identificable en el episodio.
- [ ] Ninguna supera ~70 caracteres; palabra clave en los primeros 2 s.
- [ ] Primera línea con `gap` ≤ 0.8 s (mejor 0.2–0.3).
- [ ] Filtro ético aplicado; sin CTA en el gancho.
- [ ] Plan A/B con una sola variable y sin resubir casi-duplicados.

## Errores comunes

- Gancho brillante que el episodio no paga: el público se siente engañado y no vuelve.
- Arrancar con el título o un logo en lugar de la historia.
- Usar etiquetas `[whispers]` en una serie con `eleven_multilingual_v2` (se leen o se ignoran).
- Cambiar frase, imagen y música a la vez y atribuir el resultado a la frase.
- Declarar un ganador con pocas vistas o sin regla de decisión previa.
