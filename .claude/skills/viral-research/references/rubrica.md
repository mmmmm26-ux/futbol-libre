# Rúbrica de puntuación (1–5) para propuestas

Usa enteros. Cada puntuación necesita un `why` con hechos de la propuesta, no adjetivos.
Si te falta información para puntuar, pon la puntuación más prudente y dilo en el `why`.

## narrativePotential — ¿hay historia contable en 60 s?

| Puntos | Señal |
|---|---|
| 1 | Situación sin conflicto ni giro; solo una curiosidad o un dato. |
| 2 | Conflicto vago o giro previsible. |
| 3 | Conflicto claro y un giro, pero emoción plana o protagonista poco definido. |
| 4 | Conflicto claro, escalada y una revelación que cambia el sentido de lo visto. |
| 5 | Lo anterior más un dilema moral o una pregunta abierta que pide continuación. |

## interactionPotential — ¿por qué alguien comentaría o decidiría?

| Puntos | Señal |
|---|---|
| 1 | Nada que opinar ni decidir. |
| 2 | Se puede opinar, pero la pregunta es forzada. |
| 3 | Una pregunta natural (¿qué harías?) sin opciones equilibradas. |
| 4 | Decisión A/B con dos opciones defendibles y distintas. |
| 5 | Decisión A/B que además tiene consecuencias visibles en el siguiente episodio. |

No subas esta puntuación por «tendencias» sin URL. Las tendencias con fuente se citan en `why`.

## productionDifficulty — ¿cuánto trabajo nuevo exige? (1 = fácil, 5 = difícil)

| Puntos | Señal |
|---|---|
| 1 | Todo existe en `factory catalog`: personajes, set, acciones, expresiones. |
| 2 | Falta un prop o un estado de set menor. |
| 3 | Falta un set nuevo o varias acciones. |
| 4 | Falta un personaje nuevo (rig) o un look nuevo. |
| 5 | Faltan varios personajes y sets, o un estilo visual que el motor no hace. |

## seriesPotential — ¿cuántos episodios sostiene?

| Puntos | Señal |
|---|---|
| 1 | Historia cerrada, sin continuación posible. |
| 2 | Una secuela forzada. |
| 3 | 2–3 episodios con el mismo conflicto. |
| 4 | Un mecanismo repetible (cada vecino, cada llamada, cada objeto) con variaciones reales. |
| 5 | Mecanismo repetible + arco mayor que avanza. Cuidado: las plataformas penalizan las plantillas idénticas con cambios mínimos (ver `cartoon-studio/docs/research/plataformas-y-apis.md`, sección 3). |

## estimatedCredits

- Antes del guion: `caracteres × ttsCreditsPerCharacter[modelo] + seg_sfx × sfxCreditsPerSecond + seg_música × musicCreditsPerSecond`
  con los valores de `config/pricing.json` (modelos `eleven_v3` y `eleven_multilingual_v2`: 1 crédito/carácter; efectos 40/s; música 15/s según el archivo a la fecha de esta skill: vuelve a leerlo).
- Con episodio: `npm run -s factory -- estimate <episodio.json>` (el número real de la fábrica).
- Las cifras de `pricing.json` están marcadas como verificación parcial: el costo real queda en `data/ledger.jsonl`.
