# Anatomía del rig (referencia)

Fuente: `src/characters/rig.ts`, `parts.tsx`, `DonaTere.tsx` y `Gentleman.tsx`.

## Índice
1. Pose (cuerpo)
2. Face (cara)
3. Visemas y boca
4. Medidas de los rigs existentes
5. Esqueleto de un personaje nuevo

## 1. `Pose` (cuerpo)

| Campo | Rango típico | Efecto |
|---|---|---|
| `x` | ±15 | Desplazamiento lateral del cuerpo (balanceo) |
| `bob` | −15..60 | Baja (+) o sube (−) el torso |
| `jump` | −200..0 | Sube todo el cuerpo |
| `lean` | −15..20° | Inclina el torso alrededor de la cadera |
| `squash` | 0,85..1,15 | <1 aplasta, >1 estira (conserva el volumen) |
| `headTilt` | ±15° | Rotación de la cabeza sobre el cuello |
| `headTurn` | −1..1 | Giro aparente: desplaza los rasgos |
| `headUp` | −1..1 | Mirar abajo o arriba |
| `shoulderR/L` | −170..30 | 0 colgando, −90 horizontal, −170 arriba |
| `elbowR/L` | −120..130 | Positivo: el antebrazo se dobla hacia el cuerpo |
| `wristR/L` | ±40 | Rotación de la mano |
| `handR/L` | `open`, `fist`, `grip`, `point`, `relaxed` | Forma de la mano |
| `armRFront/L` | 0 o 1 | 1 = brazo delante del torso |
| `hipR/L` | ±30 | Pierna hacia +x o −x |
| `kneeR/L` | 0..60 | Rodilla doblada |
| `tremble` | 0..1 | Temblor de miedo (lo aplica el rig con `noise`) |

`DEFAULT_POSE`: brazos en −10/12 y manos `relaxed`.

## 2. `Face` (cara)

| Campo | Rango | Efecto |
|---|---|---|
| `lidR/L` | 0..1,42 | 0 cerrado, 1 normal, >1 ojos desorbitados (crece el ojo) |
| `lowerLid` | 0..1 | Párpado inferior: sonrisa o sospecha |
| `pupilX/Y` | −1..1 | Dirección de la mirada (la ajusta `look`) |
| `pupilScale` | 0,38..1 | <1 terror |
| `browR/L` | −1..1 | Altura de la ceja |
| `browAngleR/L` | ±30° | + preocupación (interior arriba), − enfado |
| `mood` | −1..1 | Comisuras: triste ↔ sonrisa |
| `jaw` | 0..1 | Apertura extra de la boca |
| `mouthWide` | 0..1 | Boca más ancha |
| `teeth` | 0..1 | Dientes apretados visibles |
| `blush`, `sweat`, `pale` | 0..1 | Rubor, gotas de sudor, palidez |

Expresiones existentes (`EXPRESSIONS`): neutral, tired, content, smile, annoyed, surprised,
confused, scared, terrified, frozen, suspicious, sad, grim, worried, shouting. El parpadeo
es automático (`src/engine/actor.ts`) cuando `lid < 1.2`.

## 3. Visemas y boca

`VISEMES` (semiancho `w`, apertura `top`/`bot`, `teeth`, `round`): `X` (reposo), `M`
(labios cerrados), `A`, `E`, `I`, `O`, `U`, `F` y `C`. El timeline los deriva de las marcas
de tiempo por carácter de ElevenLabs (`visemesFromChars` en
`pipeline/lib/build-timeline.ts`). El componente `Mouth` interpola entre ellos y suma
`jaw`, `mouthWide` y `teeth` de la cara.

Una boca propia (por ejemplo, de criatura) puede ignorar `Mouth`, pero debe leer
`mouth.top + mouth.bot` como apertura para que el lip-sync siga funcionando.

## 4. Medidas de los rigs existentes

| Rig | Hombro (x, y) | Cadera (x, y) | Brazo/antebrazo | Muslo/pierna | Ojos (`headY`) | Altura |
|---|---|---|---|---|---|---|
| Doña Tere | ±112, −742 | ±48, −340 | 140 / 128 | 165 / 152 | −960 | 1250 |
| Caballero 1920 | ±122, −880 | ±52, −520 | 150 / 140 | 250 / 236 | −1068 | 1330 (con sombrero) |

Las acciones de `actions.ts` se calibraron con estas proporciones. En un rig muy distinto
(niño o criatura), revisa en RigTest que `reach`, `phone` y `handset` lleven la mano a
donde deben.

## 5. Esqueleto de un personaje nuevo

```tsx
import React from 'react';
import { noise } from '../engine/anim';
import type { CharacterRenderProps } from './DonaTere';
import { Eye, Hand, INK, LW, Limb, LimbFill, Mouth, fk2 } from './parts';
import { PropInHand } from './props';

export const NUEVO_PALETTE = { skin: '#…', skinShade: '#…', cloth: '#…', clothShade: '#…', iris: '#…' };
const SH = { x: 110, y: -760 }, HIP = { x: 50, y: -350 }, UPPER = 140, FORE = 128, THIGH = 170, SHIN = 160;

export const Nuevo: React.FC<CharacterRenderProps> = ({ id, pose, face, mouth, hold, t }) => {
  const P = NUEVO_PALETTE;
  const jit = (seed: number, amp: number) => (pose.tremble > 0 ? noise(t * 22, seed) * amp * pose.tremble : 0);
  const leg = (side: 1 | -1) => { /* hip/knee → Limb, como DonaTere.leg */ };
  const arm = (side: 1 | -1) => {
    const S: [number, number] = [side * SH.x, SH.y];
    const sh = side === 1 ? pose.shoulderR : pose.shoulderL;
    const el = side === 1 ? pose.elbowR : pose.elbowL;
    const { mid: E, end: W, endAngle } = fk2(S, sh + jit(side * 3, 6), el, UPPER, FORE, side);
    const prop = side === 1 ? hold.R : hold.L;
    return (
      <g key={side}>
        <Limb pts={[S, E, W]} w={46} color={P.skin} />
        <LimbFill pts={[E, W]} w={14} color={P.skinShade} />
        <g transform={`translate(${W[0]},${W[1]}) scale(${side},1) rotate(${side * (endAngle + (side === 1 ? pose.wristR : pose.wristL))})`}>
          <Hand shape={prop ? 'grip' : side === 1 ? pose.handR : pose.handL} skin={P.skin} shade={P.skinShade}
                propBehind={prop ? <PropInHand prop={prop} side={side} /> : undefined} />
        </g>
      </g>
    );
  };
  const head = (/* Eye ×2 con id={`${id}-eR`}, cejas, Mouth m={mouth} mood={face.mood} id={id} */ null);
  const torso = (/* formas con stroke={INK} strokeWidth={LW} */ null);
  const back = [pose.armRFront < 0.5 ? arm(1) : null, pose.armLFront < 0.5 ? arm(-1) : null];
  const front = [pose.armRFront >= 0.5 ? arm(1) : null, pose.armLFront >= 0.5 ? arm(-1) : null];
  return (
    <g transform={`translate(0,${pose.jump}) scale(${1 / Math.sqrt(pose.squash)},${pose.squash})`}>
      <ellipse cx={0} cy={18} rx={170} ry={26} fill="#000" opacity={0.3} />
      {leg(-1)}{leg(1)}
      <g transform={`translate(${pose.x},${pose.bob})`}>
        <g transform={`rotate(${pose.lean} 0 ${HIP.y})`}>{back}{torso}{head}{front}</g>
      </g>
    </g>
  );
};
```

Completa `leg`, `torso` y `head` copiando la estructura de `DonaTere.tsx` (cabeza con
`rotate(headTilt 0 NECK_Y)` y rasgos desplazados por `headTurn`).
