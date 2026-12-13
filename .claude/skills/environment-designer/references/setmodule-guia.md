# Guía de `SetModule` (referencia)

Fuente: `src/sets/common.tsx`, `src/engine/anim.ts` (`sampleState`) y `src/engine/Episode.tsx` (`World`).

## 1. Contrato

```ts
interface SetModule {
  id: string;                       // = "type" en el episodio
  width: number; height: number;    // mundo en unidades
  layers: { z: number; render: React.FC<{ t: number; s: SetState; uid: string }> }[];
  depthScale?: (y: number) => number;
  description?: string;
  stateKeys?: string[];
  eventKeys?: string[];
  marks?: Record<string, { x: number; y: number }>;
  cameras?: Record<string, { x: number; y: number; zoom: number }>;
}
```

- `t`: segundos del episodio, congelado si el plano tiene `freezeAt`.
- `uid`: único por plano y capa (`<shotId>-<índiceCapa>`). Úsalo en ids de SVG.
- `s` (`SetState`):
  - `s.num(k, def)`: número interpolado (los booleanos valen 1 o 0).
  - `s.str(k, def)`: texto (p. ej. un color o un modo).
  - `s.since(k)`: segundos desde el último cambio de `k` (`Infinity` si nunca cambió).
  - `s.events(k)`: lista de instantes en que `k` se puso en verdadero.

## 2. Cómo escribe el estado el episodio

```json
"sets": [{ "id": "iglesia", "type": "iglesia_colonial",
  "state": [
    { "at": 0, "candles": 1, "moon": 0.8, "doorOpen": 0 },
    { "at": "s3.start", "doorOpen": 1, "blend": 1.2, "ease": "inOut" },
    { "at": "n4[campana].start", "bell": true }
  ] }]
```

- Cada clave conserva su último valor. Los números se interpolan durante `blend` segundos
  con la curva `ease`.
- En el guion estructurado el estado va en `scene.state` (al inicio de la escena) o en
  `beats[].state` (en un instante, anclado a una palabra).

## 3. Patrones de dibujo usados en el estudio

- **Piso en perspectiva**: filas con `rowY(r)` cuadrática y baldosas con `quadPoint`
  (ver `PupuseriaInterior.tsx`).
- **Luz global**: una capa a `z 900` con un rectángulo negro cuya opacidad depende de
  `lights` y halos `radialGradient` en los emisores (`Emissive` a `z 910`).
- **Máscara de oscuridad** que sigue a un farol: `mask` con un círculo en
  `(lampX, lampY)` (ver `TombStairs.tsx`).
- **Niebla**: elipses translúcidas que se desplazan con `t`, una capa detrás (`z 4`) y otra
  delante (`z 60`) de los actores (ver `SwampCemetery.tsx`).
- **Eventos**: `lightningAt(t, s.events('lightning'))` para el doble destello; los cuervos
  despegan con `s.events('crows')`.
- **Tramado noir**: `Hatch` recortado a una forma con `clipPath`.
- **Partículas** (polvo, brasas): `rand(i, semilla)` para la posición inicial y `t` para el
  movimiento, en módulo del tamaño del mundo.

## 4. Esqueleto

```tsx
/**
 * Set: <descripción>. Mundo de W x H. Los actores se paran entre y=<a> y y=<b>.
 * Estado:
 *   candles 0..1   velas encendidas
 *   bell           evento: la campana suena (la cuerda se sacude)
 */
import React from 'react';
import { clamp, impulse, noise, rand } from '../engine/anim';
import { INK, SW, type SetLayerProps, type SetModule } from './common';

const W = 2000, H = 3200;

const Sky: React.FC<SetLayerProps> = ({ t, s }) => (
  <rect x={0} y={0} width={W} height={H} fill="#1B1F3B" />
);
const Nave: React.FC<SetLayerProps> = ({ uid }) => (
  <g>{/* paredes con stroke={INK} strokeWidth={SW} */}</g>
);
const CandleLight: React.FC<SetLayerProps> = ({ t, s, uid }) => {
  const c = s.num('candles', 1);
  return <rect x={0} y={0} width={W} height={H} fill="#000" opacity={0.55 * (1 - c)} />;
};

export const IglesiaColonial: SetModule = {
  id: 'iglesia_colonial', width: W, height: H,
  description: '…', stateKeys: ['candles', 'bell'], eventKeys: ['bell'],
  marks: { nave: { x: 1000, y: 2650 } },
  cameras: { general: { x: 1000, y: 2000, zoom: 0.6 } },
  depthScale: (y) => 1 + (y - 2650) * 0.0008,
  layers: [ { z: 0, render: Sky }, { z: 2, render: Nave }, { z: 900, render: CandleLight } ],
};
```

## 5. Episodio de prueba mínimo

Crea `series/<serie>/episodes/prueba-<set>.json` con un set, un actor por marca, una escena
sin líneas (`"end": 8`) y un plano por encuadre:

```json
{ "id": "prueba-iglesia", "series": "<serie>", "number": 0, "title": "Prueba de set",
  "lines": {}, "sfx": {}, "sets": [ { "id": "iglesia", "type": "iglesia_colonial",
    "state": [ { "at": 0, "candles": 1 }, { "at": 4, "candles": 0, "blend": 1 } ],
    "actors": [ { "id": "a", "character": "dona_tere", "x": 1000, "y": 2650, "track": [ { "at": 0, "action": "idle" } ] } ] } ],
  "scenes": [ { "id": "s1", "end": 8, "shots": [
    { "at": 0, "set": "iglesia", "camera": [ { "at": 0, "x": 1000, "y": 2000, "zoom": 0.6 } ] },
    { "at": 4, "set": "iglesia", "camera": [ { "at": 0, "x": 1000, "y": 2100, "zoom": 1.6 } ] } ] } ] }
```

Luego ejecuta `factory validate` y `factory storyboard`. Borra el episodio de prueba cuando
termines (o déjalo fuera de la entrega): no debe pasar a producción.
