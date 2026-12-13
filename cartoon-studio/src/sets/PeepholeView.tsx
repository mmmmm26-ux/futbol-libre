/**
 * Set: lo que se ve por una mirilla — un pasillo de edificio deformado por la lente
 * de ojo de pez, con un tubo fluorescente que parpadea. Un círculo negro tapa
 * todo lo demás (capa delante de los actores), así que quien se acerque a la
 * puerta queda encuadrado dentro de la mirilla.
 * Mundo de 1080 x 1920 (la cámara «mirilla» lo muestra completo).
 *
 * Estado:
 *   light 0..1      tubo fluorescente del pasillo
 *   flicker 0..1    parpadeo nervioso del tubo
 *   blackout 0..1   apagón total (para esconder un cambio entre parpadeos)
 *   breath 0..1     vaho en el vidrio de la mirilla (alguien muy cerca)
 */
import React from 'react';
import { clamp, noise } from '../engine/anim';
import { INK, type SetLayerProps, type SetModule } from './common';

const W = 1080;
const H = 1920;
const C = { x: 540, y: 900 };
const R = 470;
type P = [number, number];

/** Abomba un punto hacia afuera desde el centro de la lente (barril). */
const bulge = ([x, y]: P): P => {
  const dx = x - C.x;
  const dy = y - C.y;
  const r = Math.hypot(dx, dy) / R;
  const k = 1 + 0.32 * r * r;
  return [C.x + dx * k, C.y + dy * k];
};
/** Polilínea curvada: subdivide el segmento y aplica la lente. */
const bent = (a: P, b: P, n = 16): string =>
  Array.from({ length: n + 1 }, (_, i) => bulge([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]))
    .map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`)
    .join(' ');
const bentPoly = (pts: P[]): string => pts.map((p, i) => bent(p, pts[(i + 1) % pts.length], 12)).join(' ');

const lightLevel = (t: number, s: SetLayerProps['s']) => {
  const base = s.num('light', 1);
  const f = s.num('flicker', 0);
  const off = noise(t * 9, 2) > 0.35 - f * 0.4 ? 1 : 0;
  return base * (1 - f * off * 0.6) * (1 - 0.7 * s.num('blackout', 0));
};

// Pasillo en punto de fuga (antes de la lente)
const NEAR = { l: 0, r: 1080, t: 300, b: 1600 };
const FAR = { l: 440, r: 640, t: 740, b: 1000 };

const Corridor: React.FC<SetLayerProps> = ({ t, s }) => {
  const L = lightLevel(t, s);
  const wall = (k: number) => `rgb(${Math.round(60 + 120 * k)},${Math.round(64 + 116 * k)},${Math.round(46 + 70 * k)})`;
  const doors: React.ReactNode[] = [];
  for (const side of [-1, 1] as const) {
    for (let i = 0; i < 2; i++) {
      const u0 = 0.18 + i * 0.36;
      const u1 = u0 + 0.16;
      const xAt = (u: number, near: number, far: number) => near + (far - near) * u;
      const x0 = side < 0 ? xAt(u0, NEAR.l, FAR.l) : xAt(u0, NEAR.r, FAR.r);
      const x1 = side < 0 ? xAt(u1, NEAR.l, FAR.l) : xAt(u1, NEAR.r, FAR.r);
      const t0 = xAt(u0, NEAR.t, FAR.t) + 80 * (1 - u0);
      const t1 = xAt(u1, NEAR.t, FAR.t) + 80 * (1 - u1);
      const b0 = xAt(u0, NEAR.b, FAR.b);
      const b1 = xAt(u1, NEAR.b, FAR.b);
      doors.push(
        <polygon key={`${side}${i}`} points={bentPoly([[x0, t0], [x1, t1], [x1, b1], [x0, b0]])} fill="#4a3427" stroke={INK} strokeWidth={6} />,
      );
    }
  }
  return (
    <g>
      <rect x={0} y={0} width={W} height={H} fill="#0b0b08" />
      {/* techo, paredes, piso y fondo */}
      <polygon points={bentPoly([[NEAR.l, NEAR.t], [NEAR.r, NEAR.t], [FAR.r, FAR.t], [FAR.l, FAR.t]])} fill={wall(L * 0.6)} stroke={INK} strokeWidth={6} />
      <polygon points={bentPoly([[NEAR.l, NEAR.t], [FAR.l, FAR.t], [FAR.l, FAR.b], [NEAR.l, NEAR.b]])} fill={wall(L)} stroke={INK} strokeWidth={6} />
      <polygon points={bentPoly([[NEAR.r, NEAR.t], [FAR.r, FAR.t], [FAR.r, FAR.b], [NEAR.r, NEAR.b]])} fill={wall(L * 0.85)} stroke={INK} strokeWidth={6} />
      <polygon points={bentPoly([[NEAR.l, NEAR.b], [FAR.l, FAR.b], [FAR.r, FAR.b], [NEAR.r, NEAR.b]])} fill={`rgb(${Math.round(40 + 50 * L)},${Math.round(28 + 26 * L)},${Math.round(30 + 20 * L)})`} stroke={INK} strokeWidth={6} />
      <polygon points={bentPoly([[FAR.l, FAR.t], [FAR.r, FAR.t], [FAR.r, FAR.b], [FAR.l, FAR.b]])} fill="#07080a" stroke={INK} strokeWidth={6} />
      {/* alfombra del pasillo */}
      <polygon points={bentPoly([[300, NEAR.b], [FAR.l + 50, FAR.b], [FAR.r - 50, FAR.b], [780, NEAR.b]])} fill="#5a2228" opacity={0.4 + 0.6 * L} />
      {doors}
      {/* zócalos y molduras curvadas por la lente */}
      <polyline points={bent([NEAR.l, NEAR.b - 30], [FAR.l, FAR.b - 6])} fill="none" stroke={INK} strokeWidth={5} />
      <polyline points={bent([NEAR.r, NEAR.b - 30], [FAR.r, FAR.b - 6])} fill="none" stroke={INK} strokeWidth={5} />
      {/* tubo fluorescente */}
      <polygon points={bentPoly([[470, 420], [610, 420], [590, 470], [490, 470]])} fill={L > 0.3 ? '#f4fbe6' : '#555a50'} stroke={INK} strokeWidth={5} />
      <ellipse cx={540} cy={460} rx={260} ry={110} fill="#eaf6d0" opacity={L * 0.25} />
      {/* señal de salida al fondo */}
      <rect x={515} y={760} width={50} height={22} fill="#3bd16a" opacity={0.85} />
    </g>
  );
};

/** Delante de los actores: oscuridad del pasillo según la luz, luego la lente. */
const Shade: React.FC<SetLayerProps> = ({ t, s }) => {
  const L = lightLevel(t, s);
  return <rect x={0} y={0} width={W} height={H} fill="#030305" opacity={clamp(0.62 - L * 0.62)} />;
};

const Lens: React.FC<SetLayerProps> = ({ t, s, uid }) => {
  const breath = s.num('breath', 0);
  const fog = breath * (0.6 + 0.4 * Math.sin(t * 2.4));
  return (
    <g>
      <defs>
        <radialGradient id={`${uid}-vig`}>
          <stop offset="0.6" stopColor="#000" stopOpacity={0} />
          <stop offset="0.92" stopColor="#000" stopOpacity={0.75} />
          <stop offset="1" stopColor="#000" stopOpacity={1} />
        </radialGradient>
        <mask id={`${uid}-hole`} maskUnits="userSpaceOnUse" x={-2000} y={-2000} width={W + 4000} height={H + 4000}>
          <rect x={-2000} y={-2000} width={W + 4000} height={H + 4000} fill="#fff" />
          <circle cx={C.x} cy={C.y} r={R} fill="#000" />
        </mask>
        <radialGradient id={`${uid}-fog`}>
          <stop offset="0" stopColor="#dfe6ea" stopOpacity={0.55} />
          <stop offset="1" stopColor="#dfe6ea" stopOpacity={0} />
        </radialGradient>
      </defs>
      <circle cx={C.x} cy={C.y} r={R} fill={`url(#${uid}-vig)`} />
      {fog > 0 && <circle cx={C.x + 40} cy={C.y + 160} r={320} fill={`url(#${uid}-fog)`} opacity={fog} />}
      {/* reflejo curvo del vidrio */}
      <path d={`M ${C.x - 300},${C.y - 250} Q ${C.x - 200},${C.y - 380} ${C.x - 20},${C.y - 400}`} stroke="#ffffff" strokeWidth={14} fill="none" opacity={0.18} strokeLinecap="round" />
      <rect x={-2000} y={-2000} width={W + 4000} height={H + 4000} fill="#020203" mask={`url(#${uid}-hole)`} />
      <circle cx={C.x} cy={C.y} r={R + 6} fill="none" stroke="#1c1a16" strokeWidth={22} />
    </g>
  );
};

export const PeepholeView: SetModule = {
  id: 'peephole_view',
  width: W,
  height: H,
  description: 'Vista por una mirilla: pasillo de edificio con lente de ojo de pez, tubo fluorescente que parpadea y círculo negro alrededor.',
  stateKeys: ['light', 'flicker', 'blackout', 'breath'],
  eventKeys: [],
  marks: {
    fondo: { x: 540, y: 1330 },
    medio: { x: 540, y: 2050 },
    cerca: { x: 560, y: 3640 },
  },
  cameras: {
    mirilla: { x: 540, y: 960, zoom: 1 },
    cerca: { x: 540, y: 900, zoom: 1.5 },
  },
  // Pequeña al fondo del pasillo, enorme pegada a la puerta (la cara llena la lente).
  depthScale: (y) => 0.42 + (y - 1330) * 0.00094,
  layers: [
    { z: 0, render: Corridor },
    { z: 80, render: Shade },
    { z: 90, render: Lens },
  ],
};

