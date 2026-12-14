# Políticas de plataforma que se convierten en política de marca

Fuente: `cartoon-studio/docs/research/plataformas-y-apis.md` (2026-12-13). Etiquetas de verificación tal cual. Si algo cambia, se actualiza
primero la investigación y después este archivo.

## 1. Etiquetado de contenido hecho con IA

| Plataforma | Qué exige la plataforma | Estado y fuente | Regla de la casa propuesta |
|---|---|---|---|
| TikTok | Obligatorio si muestra escenas o personas realistas. Para IA no realista «anima» a etiquetar. Los estilos artísticos no lo requieren (Creator Academy). Toggle, `is_aigc` o C2PA. | [OFICIAL-B] https://www.tiktok.com/community-guidelines/en/integrity-authenticity · https://support.tiktok.com/en/using-tiktok/creating-videos/ai-generated-content | `is_aigc: true` cuando haya voces, música o imágenes generadas con IA (transparencia). |
| Facebook / Instagram | «AI info» obligatoria con video fotorrealista o audio realista creado o alterado digitalmente. Sin etiqueta, el contenido realista (y a veces el perfil) puede salir de recomendaciones. | [OFICIAL-B] https://about.fb.com/news/2026/02/meta-prepares-for-2026-us-midterms/ · https://about.fb.com/news/2024/04/metas-approach-to-labeling-ai-generated-content-and-manipulated-media/ | «AI info» cuando haya voces sintéticas que suenen realistas (interpretación prudente; el caso cartoon no está precisado). |
| Facebook | Páginas que muestran regularmente a una persona generada con IA: etiqueta «AI-generated Page» | [OFICIAL-B]; aplicación a personajes cartoon NO VERIFICADO | Consultar antes de crear una Página centrada en un personaje. |
| YouTube | Obligatoria para contenido realista alterado o sintético. No hace falta en contenido animado o de fantasía ni en ayuda de producción. Divulgar no afecta la monetización. | [OFICIAL-B] https://support.google.com/youtube/answer/14328491 | No se marca en cartoon salvo persona real, voz clonada de persona real o evento/lugar realista falso. |

Voz clonada de una persona real (Instant/Professional Voice Cloning): fuera de la política de la casa sin consentimiento escrito y sin escalar a una persona.

## 2. Originalidad y contenido repetitivo

- YouTube: «inauthentic content» = repetitivo o producido en masa (historias narradas con diferencias superficiales, slideshows con la misma narración);
  puede suspender la monetización del canal. [OFICIAL-B] https://support.google.com/youtube/answer/1311392 · https://support.google.com/youtube/blog/356734251
- YouTube Shorts prioriza lo original y reduce el alcance de las resubidas sin aporte. [OFICIAL-B] https://support.google.com/youtube/thread/470890423
- Facebook (mar-2026): resubidas, ediciones mínimas y narración sin valor añadido = no original; la cuenta puede dejar de recomendarse y perder la monetización.
  [OFICIAL-B] https://about.fb.com/news/2026/03/rewarding-original-creators-on-facebook/
- Instagram: mayoría de contenido no original → fuera de recomendaciones; se recupera cuando la mayoría de lo publicado en 30 días es original.
  [OFICIAL-B] https://creators.instagram.com/original-content-guidelines
- TikTok (Creator Rewards): no cuentan Duet/Stitch, contenido con marcas de agua ajenas, lip-sync o música con copyright >1 min, «mínimo aporte original».
  [OFICIAL-B] https://support.tiktok.com/en/business-and-creator/creator-rewards-program/creator-rewards-program

**Regla de la casa:** variar guion, estructura y personajes entre episodios; nada de plantillas idénticas con TTS y cambios mínimos; un episodio se publica
una sola vez por plataforma; las compilaciones largas solo con episodios propios y aporte nuevo (ver `monetization-manager`).

## 3. Interacción y manipulación

La investigación **no** recoge las políticas de «engagement bait» de cada plataforma: NO VERIFICADO — comprobar en
https://transparency.meta.com/ , https://www.tiktok.com/community-guidelines/ y https://support.google.com/youtube/answer/2801973 .
Regla de la casa, válida con independencia de lo que digan:

- Una CTA por pieza. Votación A/B solo si el resultado decide de verdad el siguiente episodio, con reglas y cierre publicados.
- Prohibido: urgencia falsa, «solo hoy», pedir varias acciones a la vez, «comenta X o pasará Y», cuentas falsas, intercambio de interacciones,
  evadir restricciones de la plataforma, republicar casi idéntico.
- Publicar siempre requiere `factory approve <id> publicacion` registrado por una persona.
