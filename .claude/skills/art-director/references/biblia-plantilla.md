# Plantilla de biblia visual — `series/<serie>/biblia.md`

Copia todo lo que está debajo de la línea, reemplaza los `<…>` y borra las notas en cursiva.
Los hex deben coincidir con el código (`src/characters/*.tsx`, `src/sets/*.tsx`) y con
`series.json`. Si un valor todavía no existe en el código, márcalo como **(propuesto)**.

---

# Biblia visual — <Título de la serie>

- **Serie:** `<serie-id>` · **Canal:** `<canal-id>` · **Versión:** <n> · **Fecha:** <AAAA-MM-DD>
- **Look del motor:** `<cartoon | noir1920 | nuevo>` (`series.json` → `style.look`)
- **Una frase de estilo:** <p. ej. «Cartoon salvadoreño nocturno: tinta gruesa, colores de
  mercado y sombras moradas»>
- **Referencias de época o movimiento (no de autores concretos):** <…>

## 1. Principios del estudio (no se cambian)
- Cartoon 2D vectorial con contorno negro grueso (`#1a120e`, 7 u) y colores planos con una sombra simple.
- Caricatura expresiva: cabeza grande y ojos grandes que actúan.
- Prohibido: 3D, Pixar, anime, fotorrealismo, slideshows, personajes protegidos e
  imitación servil de autores.

## 2. Personajes
*Una ficha por personaje. Altura y cabeza vienen de `CHARACTER_META` en `src/engine/registry.ts`.*

### <Nombre> (`<id del registro>`)
- **Rol:** <…> · **Edad aparente:** <…> · **Personalidad en 3 palabras:** <…>
- **Proporciones:** altura `<height>` u, ojos en `<headY>` u. Cabeza ≈ <1/3–1/4> del cuerpo.
  Hombros <x> u, cadera <x> u.
- **Silueta reconocible:** <peinado, sombrero, delantal… lo que la hace legible en miniatura>
- **Vestuario fijo:** <prendas>. **Variantes permitidas:** <…>
- **Paleta (hex exactos):**

  | Parte | Base | Sombra |
  |---|---|---|
  | Piel | `#…` | `#…` |
  | Pelo | `#…` | `#…` |
  | Prenda 1 | `#…` | `#…` |
  | Acento | `#…` | — |

- **Expresiones características:** <de `npm run -s factory -- catalog` → expressions>
- **Acciones características:** <de catalog → actions>
- **Objetos propios:** <de catalog → props>
- **Voz:** <miembro del reparto en `series.json`>; color de subtítulo `#…`.
- **Nunca:** <p. ej. «nunca sonríe con dientes», «nunca sin trenza»>

## 3. Paleta de la serie
| Uso | Hex | Notas |
|---|---|---|
| Fondo noche / cielo | `#…` | |
| Luz principal | `#…` | |
| Sombra general | `#…` | Una sola sombra por material |
| Acento narrativo | `#…` | = `style.emphasisColor` |
| Peligro / sobrenatural | `#…` | |
| Texto de rótulos | `#…` | |

Regla de contraste: el personaje siempre más saturado o más claro que el fondo.

## 4. Tipografía
*Solo fuentes de `src/engine/fonts.ts` (archivos en `public/fonts/`).*

| Uso | Fuente | Tamaño | Licencia |
|---|---|---|---|
| Subtítulos | `<Baloo | Oswald>` (`style.subtitleFont`) | `subtitleSize` (82 por defecto) | <OFL…> |
| Rótulos / caption | `<…>` (`style.captionFont`) | 42–64 | <…> |
| Onomatopeyas | Luckiest Guy (fija en el motor) | 110–180 | <…> |
| Portadas | <…> | ≥ 120 px a 1080 de ancho | <…> |

- Subtítulos en MAYÚSCULAS (lo hace el motor) con trazo negro grueso.
- Palabras destacadas (`emphasis`): máximo 1–3 por línea.

## 5. Iluminación
- **Luz clave por escena tipo:** <p. ej. «bombillo cálido `#FFD36B` desde arriba a la izquierda»>
- **Cómo se apaga y enciende:** <claves de estado del set: `lights`, `moon`, `fog`…>
- **Sombras:** forma plana con borde nítido; en noir, tramado diagonal (`Hatch`).
- **Grades permitidos en esta serie:** <`cold`, `eerie`, `blood`, `void`, `freeze`> y para qué momento.

## 6. Sets
*Una ficha por set registrado (`npm run -s factory -- catalog` → sets).*

### `<set-id>` — <descripción>
- **Mundo:** <ancho>×<alto> u. **Piso de actores:** y = <…>–<…>.
- **Marcas:** <lista>. **Encuadres con nombre:** <lista>.
- **Estados que cuentan historia:** <stateKeys con significado>
- **Capas por delante de los actores:** <z > 20: mostrador, losa…>
- **Reglas:** <p. ej. «el teléfono rojo siempre visible en el encuadre general»>

## 7. Reglas de composición
- Zonas seguras prácticas: nada clave en el ~20 % inferior ni en el ~12 % derecho.
- Un sujeto claro por plano; aire hacia donde mira.
- <Reglas propias de la serie>

## 8. Hacer / No hacer
| Hacer | No hacer |
|---|---|
| <…> | <…> |
| Siluetas legibles en miniatura | Degradados fotográficos o sombreado 3D |
| Exagerar la expresión en la revelación | Personajes de otras franquicias, aunque sea un cameo |
| <…> | Copiar la composición de una portada o un fotograma ajeno |

## 9. Portadas
- Fotograma real del episodio + texto de ≤ 4 palabras en `<fuente>`, color `#…` con trazo negro.
- Personaje principal con la expresión de la revelación o el gancho, sin engañar sobre el contenido.

## 10. Registro de decisiones
| Fecha | Decisión | Motivo | Quién |
|---|---|---|---|
| <AAAA-MM-DD> | <…> | <…> | art-director |
