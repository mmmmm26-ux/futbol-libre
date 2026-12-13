---
name: environment-designer
description: Diseña y construye escenarios (sets) de Cartoon Studio como módulos SVG en React (`SetModule`) con capas por profundidad que se intercalan con los actores (z), estados animables (`stateKeys`), eventos (`eventKeys`), marcas con nombre donde se paran los personajes, encuadres de cámara con nombre, escala por profundidad (`depthScale`) y registro en `src/engine/registry.ts`. Úsala cuando haya que crear un lugar nuevo (casa, bosque, iglesia, calle, cueva), añadir un estado al set (luces que se apagan, niebla, puerta que se abre, relámpago), una marca o un encuadre, arreglar un personaje que queda «delante» o «detrás» de algo, o cuando alguien diga «escenario», «fondo», «set», «locación», «ambientación» o «el set no existe en el catálogo».
---

# Diseñador de escenarios (sets)

Todo se ejecuta desde `cartoon-studio/`.

## Responsabilidad

Construir lugares que cuenten la historia: con profundidad para que los actores pasen
delante y detrás de los objetos, estados que cambian durante el episodio, marcas donde
pararse y encuadres listos para que el compilador de guiones y la cámara los usen.

**No hace:**
- Decidir la paleta ni las reglas de iluminación de la serie (eso es de `art-director`).
- Decidir qué plano se usa en cada momento (eso es de `cinematic-director`).
- Programar cuándo cambia un estado en un episodio (`state` del episodio): eso es de
  `animation-director` y del guion. Aquí se define qué estados existen y cómo se ven.
- Crear personajes (eso es de `character-designer`).

## Entradas

- La ficha del set en `series/<serie>/biblia.md` y la escaleta o el guion (qué pasa allí,
  qué cambia y desde dónde se mira).
- La interfaz `SetModule` de `src/sets/common.tsx` y sus utilidades (`INK`, `SW`, `poly`,
  `quadPoint`, `TileRoof`, `Pine`, `Flame`).
- Sets de referencia: `src/sets/SwampCemetery.tsx` (exterior, niebla, eventos de
  relámpago y cuervos, tramado), `PupuseriaInterior.tsx` (interior con piso en
  perspectiva y luz global), `TombStairs.tsx` (punto de vista con máscara de oscuridad) y
  `VillageNight.tsx` (exterior alto para paneos verticales).
- Guía detallada con esqueleto de código: `references/setmodule-guia.md`.

## Proceso

1. **Define el mundo**: `width × height` en unidades (los actuales van de 1300×3500 a
   2400×3400). Para un 9:16 conviene un mundo **alto** o con mucho aire arriba. Fija la
   línea del piso (la y donde se paran los actores) y el horizonte.
2. **Divide en capas** `layers: [{ z, render }]`. El motor ordena capas y actores juntos
   por z (`World` en `src/engine/Episode.tsx`). Los actores valen `z` + 0,5 (por defecto
   `z: 20` en el compilador). Convención:
   - `z 0–10`: cielo, paredes, piso y objetos de fondo (detrás de los actores).
   - `z 30–60`: mostrador, losa, niebla y vegetación delantera (delante de los actores).
   - `z 900+`: luz global, oscuridad y brillos emisivos (encima de todo).
3. **Estados**: cada capa recibe `{ t, s, uid }`. Lee el estado con
   `s.num('clave', defecto)`, `s.str('clave')`, `s.since('clave')` (segundos desde el
   último cambio) y `s.events('clave')` (instantes en que se disparó un evento).
   Los números se interpolan con el `blend` del episodio. Declara todas las claves en
   `stateKeys` y las de disparo único (relámpago, golpe, temblor) también en `eventKeys`.
   Documenta cada clave en el comentario de cabecera del archivo, con su rango.
4. **Animación ambiental** solo en función de `t` y siempre determinista: `noise`, `rand`,
   `impulse`, `bump` y `clamp` de `src/engine/anim.ts`. Nunca `Math.random()` ni `Date`.
5. **Marcas** (`marks`): posiciones con nombre en el piso donde se paran los actores
   (`{ x, y }` en coordenadas del mundo). El guion las usa en `blocking.mark` y `moveTo`.
6. **Encuadres** (`cameras`): `{ x, y, zoom }` con nombre. Incluye siempre `general` (el
   compilador lo usa cuando un plano no tiene sujeto) y un encuadre por objeto narrativo.
   Comprueba que `1080/zoom × 1920/zoom` cabe dentro del mundo.
7. **Profundidad** (`depthScale(y)`): factor de escala del actor según su y en el piso, para
   que los personajes al fondo se vean más pequeños. Calíbralo para que valga 1 en la marca principal.
8. **Estilo**: contorno `INK` con trazo `SW` (7) o más grueso en primer término y colores
   planos de la biblia. Para el *look* noir, sombras con tramado (`Hatch` como en
   `SwampCemetery`). Usa `uid` en los ids de `clipPath`, `mask` y `gradient`.
9. **Registra** en `src/engine/registry.ts`: importa el módulo y añade
   `[MiSet.id]: MiSet` a `SETS`. El `id` va en snake_case y es el `type` en los episodios.
   Rellena `description`.
10. **Verifica**:
    - `npm run typecheck` y `npm run -s factory -- catalog` (el set aparece con sus estados,
      eventos, marcas y encuadres).
    - Un episodio mínimo de prueba (un plano por encuadre con nombre y un actor por marca) y
      luego `npm run -s factory -- storyboard <ep>.json`. El validador avisa si un encuadre se
      sale del set o si una clave de estado no existe.
    - Comprueba que cada estado se ve en sus valores extremos (0 y 1) con
      `EPISODE_ID=<id>__preview npm run still -- <t>`.
    - Muestra la hoja de contacto a `art-director`.

## Salidas

- `src/sets/<NombreSet>.tsx` exportando un `SetModule` completo.
- La entrada en `SETS` de `src/engine/registry.ts`.
- Una ficha para la biblia: mundo, piso, marcas, encuadres, estados y capas delanteras.

## Ejemplo

```ts
export const IglesiaColonial: SetModule = {
  id: 'iglesia_colonial', width: 2000, height: 3200,
  description: 'Iglesia colonial salvadoreña de noche: nave, altar, velas, campanario.',
  stateKeys: ['candles', 'moon', 'bell', 'doorOpen'], eventKeys: ['bell'],
  marks: { puerta: { x: 300, y: 2700 }, nave: { x: 1000, y: 2650 }, altar: { x: 1000, y: 2450 } },
  cameras: { general: { x: 1000, y: 2000, zoom: 0.6 }, altar: { x: 1000, y: 2100, zoom: 1.6 },
             campanario: { x: 1500, y: 800, zoom: 1.2 } },
  depthScale: (y) => 1 + (y - 2650) * 0.0008,
  layers: [ { z: 0, render: Sky }, { z: 2, render: Nave }, { z: 4, render: Altar },
            { z: 35, render: Bancas }, { z: 900, render: CandleLight } ],
};
```

## Criterios de calidad

- [ ] El set aparece en `factory catalog` con `description`, `stateKeys`, `eventKeys`,
      `marks` y `cameras` (con `general`).
- [ ] Ningún encuadre con nombre se sale del mundo (validador sin avisos de cámara).
- [ ] Cada clave de estado está documentada, declarada y produce un cambio visible.
- [ ] Al menos una capa delantera (z > 20) para que los actores tengan profundidad.
- [ ] Animación ambiental determinista (dos renders del mismo fotograma son idénticos).
- [ ] Contorno y paleta conformes a la biblia, sin degradados fotográficos.
- [ ] Los actores en las marcas se ven a la escala correcta (`depthScale`) y con los pies en el piso.
- [ ] El espacio clave del set queda visible en 9:16 sin ocultarse en el ~20 % inferior.

## Errores comunes

- **Mundo horizontal (16:9).** En vertical sobra el cielo o falta el piso. Diseña para 9:16.
- **Olvidar `stateKeys`.** El validador avisará de «clave que no usa el set», y el guion
  no sabrá qué se puede animar.
- **Eventos como números.** Los eventos se activan con `true` en un instante (`{ at, lightning: true }`).
  Si lo pones en `stateKeys` y no en `eventKeys`, se lee como estado.
- **Ids de `clipPath` sin `uid`.** El mismo set aparece en varios planos a la vez durante
  las transiciones y los recortes se mezclan.
- **Capa delantera que tapa la marca principal.** Prueba cada marca con un actor real.
- **Detalle fino invisible.** A escala de teléfono, los trazos menores de ~4 unidades
  desaparecen en los planos `general`.
