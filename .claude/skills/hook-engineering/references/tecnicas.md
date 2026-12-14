# Técnicas de gancho (catálogo de `technique`)

Usa estos valores en `hookVariants[].technique` para que el análisis posterior pueda agrupar
resultados por técnica. Si inventas una técnica nueva, nómbrala en `snake_case` y descríbela aquí.

| technique | Qué hace | Ejemplo (ficción) | Payoff que exige | Riesgo |
|---|---|---|---|---|
| `imagen_inquietante` | Describe algo imposible o anómalo en una frase visual. | «El teléfono sonó desde dentro de la tumba.» | Mostrar qué lo causa. | Descripción vaga («algo extraño pasó»). |
| `pregunta_directa` | Pone al espectador ante el dilema. | «¿Bajarías a buscar a tu amigo?» | Que el episodio plantee ese dilema de verdad. | Pregunta retórica sin dilema. |
| `in_media_res` | Arranca en el clímax o en una línea de diálogo en tensión. | «¡Pon la losa y corre!» | Volver a ese momento con contexto. | Confundir si no se entiende quién habla. |
| `contradiccion` | Junta dos ideas incompatibles. | «Su madre llevaba doce años muerta. Esa noche le pidió pupusas.» | Explicar o profundizar la contradicción. | Contradicción que luego se ignora. |
| `cuenta_atras` | Plazo explícito. | «Tenía diez segundos para cerrar la losa.» | Que el plazo importe y se cumpla o no. | Plazo que nadie respeta. |
| `confesion` | Primera persona que admite algo. | «Esa noche abandoné a mi mejor amigo.» | Mostrar el hecho confesado. | Exagerar la culpa sin cumplirla. |
| `advertencia` | Un personaje advierte del peligro. | «No la levantés sola.» | Que el peligro sea real en el episodio. | Advertir al espectador en vez de al personaje. |
| `dato_verificado` | Abre con un hecho real y comprobado. | (solo con fuente: URL en `sources`) | Relación clara con la historia. | Dato sin fuente o exagerado: prohibido. |
| `continuidad` | Retoma la decisión del episodio anterior. | «Ustedes eligieron A: levantó la baldosa.» | Mostrar la consecuencia de A. | Mentir sobre el resultado de la votación (usa datos reales o no lo cites). |

## Reglas del texto

- ≤ 70 caracteres hablados (≈ 5 s). Ideal: 40–60.
- La palabra que crea la pregunta (tumba, muerta, baldosa) en los primeros 2 s; márcala en `emphasis`.
- Funciona sin sonido (subtítulo) y sin haber visto episodios anteriores (salvo `continuidad`).
- Nada de CTA, emojis hablados, cifras sin fuente ni «no vas a creer...».
- En voces `eleven_v3` puedes usar `tts` con etiquetas (`[whispers]`, `[low, ominous]`);
  en `eleven_multilingual_v2` usa solo puntuación y «...» para las pausas.
