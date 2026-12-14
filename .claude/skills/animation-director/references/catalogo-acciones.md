# Catálogo de acciones, expresiones y objetos (referencia)

Fuente: `src/characters/actions.ts`, `rig.ts` y `props.tsx`. Comprueba siempre con
`npm run -s factory -- catalog`: si algo de esta lista ya no aparece allí, manda el catálogo.

## Acciones

| Acción | Qué hace | `params` (por defecto) | Rig pensado |
|---|---|---|---|
| `idle` | Respira y mueve un poco la cabeza | — | todos |
| `restHands` | Manos en la cintura o el delantal, cansancio | — | todos |
| `clean` | Frota en círculos con un trapo (mano derecha) | `speed` (1) | Tere |
| `count` | Pasa monedas de una mano a otra y asiente | `period` (0,75 s) | Tere |
| `walk` | Ciclo de caminata | `speed` (1), `stride` (1) | todos |
| `backstep` | Retrocede con miedo, brazos al frente, temblor | `speed` (0,7) | todos |
| `reach` | Estira el brazo derecho hacia un objeto | `height` (0,5) | todos |
| `flipSwitch` | Alcanza y pulsa un apagador | `height` (0,6) | todos |
| `phone` | Auricular en la oreja derecha | — | Tere |
| `phoneFrozen` | Teléfono en la oreja, rígida, temblando | — | Tere |
| `lookAtReceiver` | Baja el auricular y lo mira | — | Tere |
| `lookDown` | Mira hacia abajo siguiendo un cable, temblor | — | todos |
| `startle` | Sobresalto: anticipación, salto y aterrizaje | — | todos |
| `frozen` | Paralizado, manos temblando en el pecho | — | todos |
| `handsOnCheeks` | Manos a las mejillas (grito ahogado) | — | todos |
| `drop` | Suelta algo: el brazo cae rápido y la mano se abre | — | todos |
| `flinch` | Se encoge ante un golpe | — | todos |
| `holdLantern` | Sostiene el farol a un lado | `raise` (0 cadera … 1 cara) | Caballero |
| `walkLantern` | Camina con el brazo del farol firme | `speed` (0,8), `stride` (0,9) | Caballero |
| `warn` | Advierte con el índice izquierdo en alto | — | Caballero |
| `pushSlab` | Empuja una losa pesada con esfuerzo rítmico | — | Caballero |
| `handset` | Auricular de campaña en la oreja | — | Caballero |
| `handsetFrozen` | Igual, paralizado | — | Caballero |
| `shout` | Grita al teléfono inclinado hacia adelante | — | Caballero |
| `descend` | Baja escalones en pasos cortos | `speed` (0,6) | Caballero |
| `peer` | Se asoma hacia abajo con cautela | — | Caballero |

Cualquier acción acepta además `params.tremble` (0..1), que suma temblor.
«Rig pensado» indica con qué proporciones se calibró. Las demás combinaciones funcionan,
pero revísalas en un fotograma.

## Expresiones

`neutral`, `tired`, `content`, `smile`, `annoyed`, `surprised`, `confused`, `scared`,
`terrified`, `frozen`, `suspicious`, `sad`, `grim`, `worried` y `shouting`.

Escalera del miedo, de menos a más: `worried` → `scared` → `terrified` → `frozen` (shock
inmóvil). La ira va con `annoyed` → `shouting`.

## Objetos (`hold`)

`rag`, `receiver`, `handset`, `lantern` (con halo de luz), `spool`, `coin` y `spatula`.
Formato: `"lantern"` o `"receiver@translate(20,15) rotate(-35)"`. Mano izquierda:
`"holdHand": "L"` en la misma clave.

## Expresiones de tiempo

- Número: segundos (en la pista, absolutos del episodio; en las escenas, relativos a la escena).
- `"<ancla>.start|end|mid±n"`, donde el ancla es una línea (`n1`), una palabra (`v1[mamá]`,
  `v2[3]` = cuarta palabra), una escena (`s2`), un efecto (`toc`, o `toc_s5` para su uso en
  la escena `s5`) o una música (`m2`).
- En planos y overlays: `shot.start|end` y `scene.start|end`.
- En el guion: `"linea[palabra]"` sin `.start` (el compilador lo completa).

## Curvas (`ease`)

`linear`, `in`, `out`, `inOut`, `back`, `elastic` y `step`.
