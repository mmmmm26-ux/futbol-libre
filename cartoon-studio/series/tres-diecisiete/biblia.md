# Biblia de la serie — «3:17» (terror a la hora muerta)

Antología de terror psicológico y misterio. Cada episodio ocurre a las **3:17 de la madrugada** y termina en una decisión A/B que el público vota en comentarios; el capítulo siguiente sigue la opción más votada.
Canal: `el-publico-decide`. Ficción original.

## Tono
- Miedo cotidiano: casas, pasillos y objetos comunes que dejan de ser confiables. Nada de gore.
- El horror se **insinúa** (sombras bajo la puerta, ojos en lo oscuro, una nota con tu letra) y se revela en un solo golpe.
- Narradora íntima, casi al oído. Frases cortas. Pausas antes de la revelación. Un **silencio real** de ~2 s antes del clímax.

## Look `cinematic`
- Cartoon 2D: contorno negro grueso (`INK #1A120E`, 6–8 px en rig), color plano y **una** sombra por pieza. Sin tramado (eso es de la serie noir).
- Etalonaje base: `saturate(0.78) contrast(1.12) brightness(0.97)`.
- Luz: noche azul fría (#05070D / #2D3546) contra fuentes cálidas pequeñas (lámpara #FFC777, rendija #F2CF7C). El rojo del reloj (#FF3B3B) y de los subtítulos de énfasis (#E8433A) es el único color saturado.
- Grades por momento: `cold` (descubrimiento), `eerie` (lo imposible), `void` (decisión), `freeze` (congelado final).

## Tipografía
- Subtítulos: Oswald, palabra por palabra, énfasis en rojo #E8433A.
- Notas manuscritas y subtítulo de la pregunta final: Special Elite.

## Personajes
| id | Quién | Reglas |
|---|---|---|
| `lucia` | Lucía, ~25 años, vive sola en el 4B | `makeModernPerson(LUCIA_LOOK)`: pelo largo negro, suéter mostaza (#C79A3C), pantalón azul pijama (#4B5A72), pantuflas claras, ojeras leves. Escala 0,8 en `apartment_night`. |
| `lucia_otra` | La otra Lucía | Mismo look con `uncanny: true`: sin brillo en los ojos, pupilas mínimas, piel apagada, **sonrisa fija** y no parpadea. Solo se ve por la mirilla o como dos ojos en la oscuridad. Nunca de cuerpo entero. |

Nuevos personajes de la serie: salen de `makeModernPerson` (pelo `long|bob|short|bun`, ropa `sweater|hoodie|shirt`). Un doble se crea con `uncanny: true`.

## Escenarios
- `apartment_night`: puerta 4B con mirilla, cadena y rendija; ventana con lluvia; sofá; reloj digital (estado `clock`); dormitorio que se abre a la oscuridad (`bedroom`, `eyes`); refrigeradora con nota (`note`). Encuadres: general, puerta, mirilla, rendija, reloj, ventana, dormitorio, ojos, nota, refri.
- `peephole_view`: pasillo con lente de ojo de pez y tubo fluorescente (`light`, `flicker`, `blackout`, `breath`). Marcas `fondo` → `cerca` (la cara llena la lente).

## Sonido
- Narradora: voz «Nicole» (ElevenLabs, voice library), `eleven_v3`, fx `intimate_narrator`.
- Lucía y su doble: **la misma voz** («Amelia»): `room` para Lucía, `through_door` para la de afuera, `whisper_close` para la de adentro.
- Capas: lluvia/zumbido de refrigeradora de fondo → golpes → latido → silencio → golpe final.

## Estructura de un episodio (60 s)
Gancho con hora y anomalía (0–3 s) → contexto mínimo → la anomalía habla → evidencia física (nota, foto, objeto) → silencio → dos fuerzas opuestas → revelación en una frase → congelado → decisión A/B (sin pedir like).

## No hacer
- No mostrar al doble de cuerpo entero ni explicar qué es.
- No usar sustos de volumen sin motivo narrativo.
- No terminar sin una revelación real (el gancho debe pagarse).
