---
name: character-designer
description: Diseña y construye personajes articulados de Cartoon Studio como componentes SVG en React (rig de cinemática directa con cadera, rodilla, hombro, codo y muñeca, cara paramétrica con párpados, pupilas, cejas y boca con visemas para el lip-sync), los registra en `src/engine/registry.ts` y los verifica con la composición RigTest y `npm run still`. Úsala cuando haya que crear un personaje nuevo, una variante (otro caballero de 1920 a partir de `makeGentleman`), cambiar vestuario o paleta, añadir una expresión, un objeto en la mano o una acción específica del personaje, o cuando alguien diga «necesito a la abuela», «diseña al villano», «el personaje no existe en el catálogo», «rig», «lip-sync», «visemas» o «la cara no expresa».
---

# Diseñador de personajes (rig SVG)

Todo se ejecuta desde `cartoon-studio/`.

## Responsabilidad

Convertir la ficha de la biblia visual en un personaje animable que funcione con todas
las acciones, expresiones, objetos y el lip-sync del motor, y dejarlo registrado y probado.

**No hace:**
- Decidir el estilo, la paleta o las proporciones de la serie (eso es de `art-director`; aquí se ejecuta su biblia).
- Escribir la actuación de un episodio: pistas, tiempos y miradas (eso es de `animation-director`).
- Elegir la voz del personaje (eso es de `voice-director`).
- Diseñar escenarios (eso es de `environment-designer`).

## Entradas

- La ficha del personaje en `series/<serie>/biblia.md` (proporciones, vestuario, hex y silueta).
- Los rigs de referencia: `src/characters/DonaTere.tsx` (rig propio completo) y
  `src/characters/Gentleman.tsx` (rig paramétrico `makeGentleman(look)` con sombrero,
  anteojos, barba, bigote, abrigo y tramado).
- Las piezas compartidas de `src/characters/parts.tsx`: `Limb`, `LimbOutline`, `LimbFill`,
  `fk2`, `Hand`, `Eye`, `Mouth`, `INK` y `LW`.
- Los modelos de pose y cara de `src/characters/rig.ts`: `Pose`, `Face`, `EXPRESSIONS` y `VISEMES`.
  Ver `references/rig-anatomia.md`.

## Proceso

1. **Elige la vía más barata que cumpla la biblia:**
   - *Variante de un rig paramétrico*: si encaja como «caballero de 1920», crea otra
     llamada a `makeGentleman({...GentlemanLook})` en `Gentleman.tsx` (piel, pelo, abrigo,
     pantalón, corbata, `hat: fedora|bowler|none`, `glasses`, `beard`,
     `mustache: thin|full|none`, `greyHair`, `age` 0..1 e `iris`). Así salieron Carter y
     Warren, coherentes entre sí.
   - *Rig nuevo*: si la silueta es distinta (mujer con falda, niño, criatura), crea
     `src/characters/<Nombre>.tsx` siguiendo `DonaTere.tsx`.
2. **Respeta el contrato del componente** `React.FC<CharacterRenderProps>` con
   `{id, pose, face, mouth, hold, t}`:
   - El origen `(0,0)` va en el centro entre los pies. `y` es negativa hacia arriba y la
     altura ronda 1100–1330 unidades.
   - Brazos con `fk2(hombro, shoulder, elbow, UPPER, FORE, side)`. La convención es
     espejada: los mismos números dan poses simétricas. Las piernas usan `hip` y `knee`.
   - Orden de dibujo: sombra del piso → piernas → grupo con `translate(pose.x, pose.bob)`
     y `rotate(pose.lean)` alrededor de la cadera → brazos de atrás (`armRFront < 0.5`) →
     torso → cabeza → brazos de adelante. Todo dentro de
     `translate(0, jump) scale(1/√squash, squash)`.
   - Cabeza: `headTilt` rota sobre el cuello, `headTurn` (−1..1) desplaza los rasgos y
     `headUp` los sube o baja.
   - Cara: `Eye` (`lidR/lidL`, `lowerLid`, `pupilX/Y`, `pupilScale`), cejas con
     `browR/L` y `browAngleR/L`, `Mouth` con `mouth` + `face.mood`, más `blush`, `sweat` y `pale`.
   - `pose.tremble`: temblor con `noise(t * 22, seed)`, como en los rigs existentes.
   - Objeto en la mano: `Hand` con `propBehind={<PropInHand prop=… side=…/>}` y forma `grip`.
   - Ids de `clipPath` siempre con el prefijo `id` (la misma figura aparece en varios planos).
   - Estilo: contorno `INK` y trazo `LW` o mayor, colores planos con **una** sombra y la paleta
     en una constante (`<NOMBRE>_PALETTE`) con los hex de la biblia.
3. **Registra** en `src/engine/registry.ts`:
   - `CHARACTERS['<id>'] = Componente` (id en snake_case, p. ej. `abuela_chepa`).
   - `CHARACTER_META['<id>'] = { name, description, headY, height, series: ['<serie>'] }`.
     `headY` es la y del centro de los ojos y `height`, la altura total con sombrero. El
     compilador los usa para encuadrar (`frameActor`). Si están mal, los `closeup` cortan la cara.
4. **Expresiones**: si la biblia pide una nueva, añádela a `EXPRESSIONS` en `rig.ts`
   (parcial de `Face`). Es global: pruébala también en los demás personajes.
5. **Objetos**: añade el nombre a `PROP_NAMES` y un `case` en `PropInHand`
   (`src/characters/props.tsx`), dibujado con la muñeca en `(0,0)` y la mano hacia +y.
   Con `"hold": "nombre@transform"` se ajusta la posición desde el episodio.
6. **Acciones propias**, solo si ninguna del catálogo sirve: se escriben en
   `src/characters/actions.ts`. Coordínalo con `animation-director`, que es quien las usa.
7. **Conecta la voz**: en `series/<serie>/series.json`, `cast.<voz>.character = '<id>'`.
   Sin esto no hay lip-sync. Un narrador sin `character` no mueve ninguna boca.
8. **Verifica:**
   - `npm run typecheck`.
   - `npm run -s factory -- catalog`: el personaje aparece en `characters`.
   - RigTest: en `src/dev/RigTest.tsx` cambia la lista `rows` (y el import) para mostrar al
     personaje en 6–8 acciones y expresiones (`startle`/`surprised`, `frozen`/`terrified`,
     `walk`, `reach`, `phone`…). Luego ejecuta `COMPOSITION=RigTest SCALE=1 npm run still -- 0 0.5`
     → `out/stills/f00000.png`. Revisa las articulaciones rotas, las manos al revés y el
     contorno discontinuo.
   - En contexto: un episodio de prueba con `factory storyboard` (silueta a escala 0,25).
   - Muestra los fotogramas a `art-director` para que los apruebe.

## Salidas

- `src/characters/<Nombre>.tsx` (o una nueva variante en `Gentleman.tsx`) con su paleta.
- Entradas en `CHARACTERS` y `CHARACTER_META`, y si hace falta en `EXPRESSIONS`,
  `PROP_NAMES`/`PropInHand` y `ACTIONS`.
- Fotogramas de RigTest en `out/stills/` y una nota con las acciones probadas.

## Ejemplo

Nuevo inspector de 1920 para `voz-tumba`:

```ts
// src/characters/Gentleman.tsx
export const Inspector = makeGentleman({ skin: '#c99a7a', skinShade: '#8c6450', hair: '#3a2a20',
  coat: '#4b4f3a', coatShade: '#2c2f22', trousers: '#2a2a2e', shirt: '#e2dccd', tie: '#24364d',
  hat: 'fedora', hatColor: '#3b3a35', hatBand: '#111', glasses: false, beard: false,
  mustache: 'full', greyHair: false, age: 0.45, iris: '#2d3a2a' });
// src/engine/registry.ts
CHARACTERS.inspector = Inspector;
CHARACTER_META.inspector = { name: 'Inspector Legrasse', description: 'Policía de 1920, gabardina oliva, bigote poblado.',
  headY: -1068, height: 1330, series: ['voz-tumba'] };
```

Hereda todas las acciones de los caballeros (`holdLantern`, `warn`, `handset`…).

## Criterios de calidad

- [ ] `npm run typecheck` sin errores y el personaje aparece en `factory catalog`.
- [ ] Todas las acciones del catálogo (26 a la fecha) funcionan sin desarmar el cuerpo: brazos unidos al
      hombro, pies en el piso en `idle` y nada invertido al voltear con `facing: -1`.
- [ ] Todas las expresiones se distinguen entre sí en un `closeup`.
- [ ] Los visemas abren y cierran la boca de forma legible (prueba una línea con lip-sync).
- [ ] Silueta reconocible a escala 0,25 y distinta de los demás personajes de la serie.
- [ ] Hex idénticos a la biblia, contorno negro continuo y sin degradados.
- [ ] `headY`/`height` correctos: un `closeup` compilado centra los ojos.
- [ ] No se parece a ningún personaje protegido.

## Errores comunes

- **Olvidar `CHARACTER_META`.** El catálogo lo muestra con valores por defecto
  (`headY` −1000, `height` 1300) y los encuadres automáticos fallan.
- **Ids de `clipPath` fijos.** Dos planos con el mismo personaje rompen los ojos o la boca.
  Usa siempre el prefijo `id`.
- **`Math.random()` en el dibujo.** Parpadea entre fotogramas y entre hilos de render.
  Usa `noise`/`rand` de `src/engine/anim.ts`.
- **Dos actores del mismo personaje en un set.** El lip-sync se asigna por `character`, así
  que los dos moverían la boca. Usa variantes con ids distintos.
- **Cambiar `EXPRESSIONS` existentes.** Altera episodios ya entregados. Añade expresiones
  nuevas en lugar de editar las que ya existen.
- **Dibujar con proporciones realistas.** El estudio es caricatura: cabeza grande, manos
  expresivas y rasgos simples.
