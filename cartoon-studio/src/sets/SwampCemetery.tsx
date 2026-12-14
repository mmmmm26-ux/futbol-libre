/**
 * Set: cementerio olvidado en el pantano (Florida, 1920). Estética de novela gráfica:
 * tinta gruesa, tramado en las sombras, paleta fría desaturada y niebla.
 * Mundo de 2400 x 3400. Los actores se paran entre y=2560 y y=2740.
 *
 * Estado:
 *   slab 0..1        la losa se desliza y descubre la escalera
 *   holeLight 0..1   resplandor cálido que sale del agujero (farol de Warren abajo)
 *   spool (número)   vueltas del carrete de cable (rota spool*360°)
 *   wireTaut 0..1    tensión del cable que entra a la tumba (0 = flojo)
 *   cordX, cordY     extremo del cordón del auricular (mano de Carter); 0 = sin cordón
 *   fog 0..1         densidad de la niebla
 *   moon 0..1        brillo de la luna (las nubes la tapan)
 *   lightning        evento: relámpago
 *   crows            evento: los cuervos alzan el vuelo
 */
import React from 'react';
import { clamp, noise, rand } from '../engine/anim';
import { INK, SW, poly, type SetLayerProps, type SetModule } from './common';

const W = 2400;
const H = 3400;
const HORIZON = 1960;

type P = [number, number];

/** Tramado diagonal recortado (sombras de grabado). */
const Hatch: React.FC<{ id: string; d: string; spacing?: number; width?: number; opacity?: number; box?: [number, number, number, number] }> = ({
  id,
  d,
  spacing = 14,
  width = 3,
  opacity = 0.5,
  box = [0, 0, W, H],
}) => {
  const [x0, y0, x1, y1] = box;
  const lines: React.ReactNode[] = [];
  const span = y1 - y0 + (x1 - x0);
  for (let k = -span; k < span; k += spacing) {
    lines.push(<line key={k} x1={x0} y1={y0 + k} x2={x1} y2={y0 + k + (x1 - x0)} stroke={INK} strokeWidth={width} />);
  }
  return (
    <g>
      <defs>
        <clipPath id={id}>
          <path d={d} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id})`} opacity={opacity}>
        {lines}
      </g>
    </g>
  );
};

/** Intensidad de relámpago (doble destello) a partir de los eventos. */
export function lightningAt(t: number, events: number[]): number {
  let v = 0;
  for (const e of events) {
    const d = t - e;
    if (d < 0 || d > 0.9) continue;
    const a = d < 0.07 ? 1 : d < 0.14 ? 0.25 : d < 0.22 ? 0.85 : Math.max(0, 0.85 * (1 - (d - 0.22) / 0.68));
    v = Math.max(v, a);
  }
  return v;
}

// ---------------------------------------------------------------- cielo
const Sky: React.FC<SetLayerProps> = ({ t, s, uid }) => {
  const flash = lightningAt(t, s.events('lightning'));
  const moon = s.num('moon', 1);
  const lastBolt = s.events('lightning').filter((e) => e <= t).pop();
  const boltSeed = lastBolt !== undefined ? Math.round(lastBolt * 10) : 0;
  const bolt: P[] = [];
  if (flash > 0.2) {
    let x = 500 + rand(boltSeed, 1) * 700;
    for (let y = 0; y < 1700; y += 110) {
      bolt.push([x, y]);
      x += (rand(boltSeed, y) - 0.5) * 180;
    }
  }
  return (
    <g>
      <defs>
        <linearGradient id={`${uid}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#07090c" />
          <stop offset="0.55" stopColor="#1b2229" />
          <stop offset="1" stopColor="#3d4846" />
        </linearGradient>
        <radialGradient id={`${uid}-halo`}>
          <stop offset="0" stopColor="#e9ecdf" stopOpacity={0.5} />
          <stop offset="1" stopColor="#e9ecdf" stopOpacity={0} />
        </radialGradient>
      </defs>
      <rect x={0} y={0} width={W} height={HORIZON + 40} fill={`url(#${uid}-sky)`} />
      <circle cx={1650} cy={760} r={520} fill={`url(#${uid}-halo)`} opacity={moon} />
      <circle cx={1650} cy={760} r={160} fill="#e4e2d2" stroke={INK} strokeWidth={SW} opacity={0.35 + 0.65 * moon} />
      <circle cx={1600} cy={720} r={36} fill="#c9c7b6" opacity={moon} />
      <circle cx={1712} cy={820} r={26} fill="#c9c7b6" opacity={moon} />
      <circle cx={1690} cy={690} r={14} fill="#c9c7b6" opacity={moon} />
      {/* nubes de tormenta */}
      {[
        { y: 420, s: 2.2, sp: 18, o: 0 },
        { y: 820, s: 1.6, sp: 30, o: 900 },
        { y: 1180, s: 2.6, sp: 12, o: 300 },
        { y: 620, s: 1.3, sp: 40, o: 1700 },
      ].map((c, i) => {
        const x = ((c.o + t * c.sp) % (W + 1400)) - 900;
        return (
          <g key={i} transform={`translate(${x},${c.y}) scale(${c.s})`}>
            <path d="M 0,60 Q -20,10 50,0 Q 80,-60 160,-40 Q 230,-80 290,-20 Q 370,-20 360,60 Z" fill="#161b20" stroke={INK} strokeWidth={5} />
            <path d="M 40,6 Q 90,-40 150,-30 Q 220,-70 280,-14" stroke="#5f6a70" strokeWidth={5} fill="none" opacity={0.5 + 0.5 * moon} />
          </g>
        );
      })}
      {flash > 0 && (
        <g>
          <rect x={0} y={0} width={W} height={HORIZON + 40} fill="#dfe6ea" opacity={flash * 0.55} />
          {bolt.length > 1 && (
            <>
              <polyline points={poly(bolt)} fill="none" stroke="#ffffff" strokeWidth={26} opacity={flash * 0.35} strokeLinejoin="round" />
              <polyline points={poly(bolt)} fill="none" stroke="#ffffff" strokeWidth={8} opacity={flash} strokeLinejoin="round" />
            </>
          )}
        </g>
      )}
    </g>
  );
};

/** Ciprés de pantano con raíces abiertas y musgo colgante. */
const Cypress: React.FC<{ x: number; y: number; s: number; t: number; seed: number; color?: string }> = ({ x, y, s, t, seed, color = '#0e1214' }) => {
  const sway = Math.sin(t * 0.7 + seed) * 4;
  return (
    <g transform={`translate(${x},${y}) scale(${s})`}>
      <path d="M -60,0 Q -30,-30 -24,-120 L -18,-520 L 18,-520 L 24,-120 Q 30,-30 60,0 Z" fill={color} />
      <path d={`M -16,-460 Q -120,-520 -180,-480 Q -120,-560 0,-600 Q 140,-580 200,-500 Q 120,-520 16,-460 Z`} fill={color} />
      <path d={`M -10,-300 Q -90,-330 -150,-300 M 10,-360 Q 90,-390 150,-350`} stroke={color} strokeWidth={16} fill="none" strokeLinecap="round" />
      {/* musgo */}
      {[-160, -110, -60, 60, 110, 170, -140, 140].map((mx, i) => {
        const my = -480 + (i % 3) * 40 + (i > 5 ? 160 : 0);
        const len = 80 + rand(seed, i) * 140;
        return <path key={i} d={`M ${mx},${my} q ${sway},${len / 2} ${sway * 1.5},${len}`} stroke="#27302c" strokeWidth={10 + rand(seed, i + 9) * 6} fill="none" strokeLinecap="round" />;
      })}
    </g>
  );
};

const Horizon: React.FC<SetLayerProps> = ({ t, s }) => {
  const moon = s.num('moon', 1);
  return (
    <g>
      {/* línea de árboles lejana */}
      <path d={`M 0,${HORIZON - 120} Q 200,${HORIZON - 220} 420,${HORIZON - 150} Q 700,${HORIZON - 260} 980,${HORIZON - 160} Q 1300,${HORIZON - 240} 1600,${HORIZON - 140} Q 1950,${HORIZON - 250} 2400,${HORIZON - 150} L 2400,${HORIZON + 20} L 0,${HORIZON + 20} Z`} fill="#151b1c" />
      {/* capilla en ruinas */}
      <g transform={`translate(420,${HORIZON - 40})`} fill="#11161a">
        <path d="M -140,0 L -140,-260 L 0,-380 L 140,-260 L 140,0 Z" />
        <rect x={-30} y={-540} width={60} height={200} />
        <path d="M -40,-540 L 0,-600 L 40,-540 Z" />
        <path d="M -10,-640 L 10,-640 L 10,-600 L -10,-600 Z M -26,-624 L 26,-624 L 26,-612 L -26,-612 Z" />
        <path d="M -40,0 L -40,-120 Q 0,-170 40,-120 L 40,0 Z" fill="#06080a" />
        <path d="M 60,-180 L 100,-180 L 100,-110 L 60,-110 Z" fill={moon > 0.5 ? '#3a4040' : '#06080a'} />
      </g>
      {[200, 760, 1180, 1920, 2240].map((x, i) => (
        <Cypress key={i} x={x} y={HORIZON - 20} s={0.8 + rand(i, 3) * 0.5} t={t} seed={i} color="#0c1012" />
      ))}
      {/* agua del pantano con reflejo de luna */}
      <rect x={0} y={HORIZON - 60} width={W} height={150} fill="#1a2226" stroke={INK} strokeWidth={5} />
      {Array.from({ length: 9 }).map((_, i) => {
        const yy = HORIZON - 44 + i * 15;
        const w = 160 - i * 12 + Math.sin(t * 2 + i) * 20;
        return <rect key={i} x={1650 - w / 2 + Math.sin(t * 1.3 + i * 2) * 14} y={yy} width={w} height={4} fill="#a7ae9f" opacity={(0.6 - i * 0.05) * moon} />;
      })}
      {Array.from({ length: 30 }).map((_, i) => {
        const x = rand(i, 41) * W;
        const h = 40 + rand(i, 42) * 70;
        return <path key={i} d={`M ${x},${HORIZON + 80} q ${Math.sin(t + i) * 6},${-h / 2} ${8 + Math.sin(t * 1.2 + i) * 8},${-h}`} stroke="#0f1413" strokeWidth={6} fill="none" />;
      })}
    </g>
  );
};

// ---------------------------------------------------------------- suelo y lápidas
const groundFill = (uid: string) => `url(#${uid}-ground)`;
const GroundDefs: React.FC<{ uid: string }> = ({ uid }) => (
  <defs>
    <linearGradient id={`${uid}-ground`} gradientUnits="userSpaceOnUse" x1="0" y1={HORIZON} x2="0" y2={H}>
      <stop offset="0" stopColor="#3b423c" />
      <stop offset="0.45" stopColor="#2d332d" />
      <stop offset="1" stopColor="#191d19" />
    </linearGradient>
  </defs>
);

type StoneKind = 'round' | 'cross' | 'obelisk' | 'square' | 'angel';
const Gravestone: React.FC<{ x: number; y: number; s: number; kind: StoneKind; tilt: number; id: string; seed: number }> = ({ x, y, s, kind, tilt, id, seed }) => {
  let d = '';
  let shade = '';
  switch (kind) {
    case 'round':
      d = 'M -70,0 L -70,-170 Q -70,-250 0,-250 Q 70,-250 70,-170 L 70,0 Z';
      shade = 'M 20,0 L 20,-246 Q 70,-240 70,-170 L 70,0 Z';
      break;
    case 'cross':
      d = 'M -20,0 L -20,-180 L -75,-180 L -75,-220 L -20,-220 L -20,-290 L 20,-290 L 20,-220 L 75,-220 L 75,-180 L 20,-180 L 20,0 Z';
      shade = 'M 4,0 L 4,-290 L 20,-290 L 20,0 Z';
      break;
    case 'obelisk':
      d = 'M -50,0 L -36,-300 L 0,-350 L 36,-300 L 50,0 Z';
      shade = 'M 10,0 L 8,-340 L 36,-300 L 50,0 Z';
      break;
    case 'square':
      d = 'M -80,0 L -80,-150 L -60,-180 L 60,-180 L 80,-150 L 80,0 Z';
      shade = 'M 30,0 L 30,-180 L 60,-180 L 80,-150 L 80,0 Z';
      break;
    case 'angel':
      d = 'M -60,0 L -60,-160 L -30,-170 Q -40,-230 -10,-250 Q -20,-280 0,-300 Q 20,-280 10,-250 Q 40,-230 30,-170 L 60,-160 L 60,0 Z M -30,-200 Q -110,-240 -100,-150 Q -70,-190 -30,-180 Z M 30,-200 Q 110,-240 100,-150 Q 70,-190 30,-180 Z';
      shade = 'M 10,0 L 10,-250 Q 40,-230 30,-170 L 60,-160 L 60,0 Z';
      break;
  }
  return (
    <g transform={`translate(${x},${y}) scale(${s}) rotate(${tilt})`}>
      <ellipse cx={10} cy={4} rx={100} ry={16} fill="#000" opacity={0.4} />
      <path d={d} fill="#6c716a" stroke={INK} strokeWidth={SW / s > 14 ? 14 : SW / Math.sqrt(s)} strokeLinejoin="round" />
      <path d={shade} fill="#454a44" />
      <Hatch id={`${id}-h`} d={shade} spacing={12} width={3} opacity={0.5} box={[-120, -360, 120, 20]} />
      {kind !== 'cross' && kind !== 'angel' && (
        <g stroke={INK} strokeWidth={4} opacity={0.55}>
          <line x1={-40} y1={-120} x2={20} y2={-120} />
          <line x1={-40} y1={-95} x2={10} y2={-95} />
          <line x1={-30} y1={-70} x2={0} y2={-70} />
        </g>
      )}
      <path d={`M ${-20 + rand(seed, 1) * 30},${-140 - rand(seed, 2) * 60} l 14,30 l -10,18 l 16,26`} stroke={INK} strokeWidth={4} fill="none" />
      <path d="M -70,-10 q 30,-26 60,-6 q 30,-20 60,4" stroke="#34402f" strokeWidth={12} fill="none" strokeLinecap="round" opacity={0.8} />
    </g>
  );
};

const STONES_BACK: { x: number; y: number; s: number; k: StoneKind; tilt: number }[] = [
  { x: 120, y: 2060, s: 0.42, k: 'cross', tilt: -8 },
  { x: 330, y: 2040, s: 0.38, k: 'round', tilt: 5 },
  { x: 560, y: 2070, s: 0.45, k: 'obelisk', tilt: 3 },
  { x: 800, y: 2050, s: 0.4, k: 'square', tilt: -4 },
  { x: 1040, y: 2045, s: 0.36, k: 'cross', tilt: 10 },
  { x: 1380, y: 2055, s: 0.4, k: 'round', tilt: -6 },
  { x: 1620, y: 2070, s: 0.44, k: 'angel', tilt: 2 },
  { x: 1860, y: 2050, s: 0.38, k: 'square', tilt: 7 },
  { x: 2080, y: 2060, s: 0.42, k: 'cross', tilt: -3 },
  { x: 2300, y: 2045, s: 0.36, k: 'round', tilt: 4 },
];
const STONES_MID: { x: number; y: number; s: number; k: StoneKind; tilt: number }[] = [
  { x: 180, y: 2330, s: 0.75, k: 'round', tilt: -5 },
  { x: 520, y: 2290, s: 0.7, k: 'cross', tilt: 6 },
  { x: 780, y: 2360, s: 0.66, k: 'square', tilt: -3 },
  { x: 1650, y: 2340, s: 0.72, k: 'obelisk', tilt: -4 },
  { x: 1960, y: 2300, s: 0.7, k: 'angel', tilt: 3 },
  { x: 2250, y: 2370, s: 0.78, k: 'round', tilt: 9 },
];

const DeadTree: React.FC<{ t: number }> = ({ t }) => (
  <g transform="translate(2140,2240)">
    <path d="M -50,0 Q -30,-200 -40,-420 Q -60,-560 -160,-700 M -40,-420 Q 20,-600 120,-760 M -38,-300 Q -150,-380 -260,-360 M 20,-560 Q 120,-560 200,-620 M -100,-600 Q -200,-640 -230,-760 M 80,-700 Q 40,-820 60,-900" stroke="#0d1012" strokeWidth={34} fill="none" strokeLinecap="round" />
    <path d="M -70,0 Q -40,-200 -50,-420 L -20,-420 Q -10,-200 20,0 Z" fill="#0d1012" />
    <path d={`M -200,-360 q ${Math.sin(t) * 6},60 ${Math.sin(t) * 10},120 M 150,-600 q ${Math.sin(t + 1) * 6},50 ${Math.sin(t + 1) * 8},110`} stroke="#27302c" strokeWidth={12} fill="none" strokeLinecap="round" />
  </g>
);

/** Cuervo esquemático (alas animadas). */
const Crow: React.FC<{ x: number; y: number; s: number; flap: number; perched?: boolean }> = ({ x, y, s, flap, perched }) =>
  perched ? (
    <g transform={`translate(${x},${y}) scale(${s})`} fill="#060708">
      <ellipse cx={0} cy={0} rx={26} ry={18} />
      <circle cx={22} cy={-16} r={12} />
      <path d="M 32,-18 L 48,-12 L 32,-10 Z" />
      <path d="M -24,4 L -50,18 L -20,12 Z" />
      <circle cx={25} cy={-18} r={2.5} fill="#cfd4cf" />
    </g>
  ) : (
    <g transform={`translate(${x},${y}) scale(${s})`} fill="#060708">
      <ellipse cx={0} cy={0} rx={24} ry={10} />
      <circle cx={24} cy={-4} r={9} />
      <path d="M 32,-4 L 46,0 L 32,2 Z" />
      <path d={`M -6,-2 Q -30,${-40 * flap} -70,${-30 * flap + 10} Q -40,${-8 * flap} -6,6 Z`} />
      <path d={`M 6,-2 Q 30,${-46 * flap} 64,${-36 * flap + 8} Q 34,${-10 * flap} 6,6 Z`} />
    </g>
  );

const Crows: React.FC<SetLayerProps> = ({ t, s }) => {
  const ev = s.events('crows');
  const start = ev.filter((e) => e <= t).pop();
  const perches: P[] = [
    [1990, 1600],
    [2270, 1880],
    [2190, 1540],
    [1900, 1900],
  ];
  return (
    <g>
      {perches.map((p, i) => {
        if (start === undefined) return <Crow key={i} x={p[0]} y={p[1]} s={1.4} flap={0} perched />;
        const d = t - start - i * 0.12;
        if (d < 0) return <Crow key={i} x={p[0]} y={p[1]} s={1.4} flap={0} perched />;
        const x = p[0] - d * (620 + i * 90);
        const y = p[1] - d * (380 + i * 40) + Math.sin(d * 3 + i) * 30;
        return <Crow key={i} x={x} y={y} s={1.5 + d * 0.3} flap={Math.sin(t * 16 + i * 1.7)} />;
      })}
    </g>
  );
};

const Fence: React.FC = () => (
  <g>
    <line x1={0} y1={2110} x2={2400} y2={2110} stroke={INK} strokeWidth={8} />
    <line x1={0} y1={2010} x2={2400} y2={2010} stroke={INK} strokeWidth={6} />
    {Array.from({ length: 49 }).map((_, i) => {
      const x = i * 50;
      if (i > 22 && i < 27) return null; // hueco roto
      const lean = (rand(i, 51) - 0.5) * 10;
      return (
        <g key={i} transform={`rotate(${lean} ${x} 2140)`}>
          <line x1={x} y1={2140} x2={x} y2={1980} stroke={INK} strokeWidth={7} />
          <path d={`M ${x - 9},1984 L ${x},1958 L ${x + 9},1984 Z`} fill={INK} />
        </g>
      );
    })}
  </g>
);

const Ground: React.FC<SetLayerProps> = ({ t, uid }) => (
  <g>
    <GroundDefs uid={uid} />
    <rect x={0} y={HORIZON + 30} width={W} height={H - HORIZON} fill={groundFill(uid)} stroke={INK} strokeWidth={SW} />
    {/* parches de barro y charcos */}
    {Array.from({ length: 16 }).map((_, i) => {
      const x = rand(i, 61) * W;
      const y = 2150 + rand(i, 62) * 1100;
      const k = (y - HORIZON) / (H - HORIZON);
      return <ellipse key={i} cx={x} cy={y} rx={80 + k * 220} ry={14 + k * 40} fill="#232823" opacity={0.7} />;
    })}
    <ellipse cx={540} cy={2780} rx={260} ry={46} fill="#1a2124" stroke={INK} strokeWidth={5} />
    <ellipse cx={560} cy={2774} rx={120} ry={10} fill="#7f877c" opacity={0.35 + 0.1 * Math.sin(t * 2)} />
    <Fence />
    {STONES_BACK.map((g, i) => (
      <Gravestone key={i} id={`${uid}-gb${i}`} x={g.x} y={g.y} s={g.s} kind={g.k} tilt={g.tilt} seed={i} />
    ))}
    <DeadTree t={t} />
    {STONES_MID.map((g, i) => (
      <Gravestone key={i} id={`${uid}-gm${i}`} x={g.x} y={g.y} s={g.s} kind={g.k} tilt={g.tilt} seed={i + 20} />
    ))}
  </g>
);

// ---------------------------------------------------------------- tumba
const TX = 1200;
const OPEN: [P, P, P, P] = [
  [1030, 2470],
  [1370, 2470],
  [1398, 2610],
  [1002, 2610],
];
const PLINTH: [P, P, P, P] = [
  [985, 2440],
  [1415, 2440],
  [1460, 2640],
  [940, 2640],
];
const lerpP = (a: P, b: P, k: number): P => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];

const Tomb: React.FC<SetLayerProps> = ({ t, s, uid }) => {
  const glow = s.num('holeLight', 0);
  const fl = glow * (0.75 + 0.25 * noise(t * 7, 5));
  const steps: React.ReactNode[] = [];
  const N = 6;
  for (let i = N - 1; i >= 0; i--) {
    // escalón i: 0 = el más cercano (abajo del hueco), sube y se oscurece
    const k0 = 1 - i / N;
    const k1 = 1 - (i + 1) / N;
    const a = lerpP(OPEN[3], OPEN[0], 1 - k0);
    const b = lerpP(OPEN[2], OPEN[1], 1 - k0);
    const c = lerpP(OPEN[2], OPEN[1], 1 - k1);
    const d = lerpP(OPEN[3], OPEN[0], 1 - k1);
    const dark = i / N;
    steps.push(
      <g key={i}>
        <polygon points={poly([d, c, [c[0] - 14, c[1] + 10], [d[0] + 14, d[1] + 10]])} fill="#5d615a" opacity={1 - dark * 0.9} />
        <polygon points={poly([[d[0] + 14, d[1] + 10], [c[0] - 14, c[1] + 10], b, a])} fill="#2f332f" opacity={1 - dark * 0.85} />
        <line x1={d[0] + 14} y1={d[1] + 10} x2={c[0] - 14} y2={c[1] + 10} stroke={INK} strokeWidth={4} />
      </g>,
    );
  }
  return (
    <g>
      <defs>
        <clipPath id={`${uid}-open`}>
          <polygon points={poly(OPEN)} />
        </clipPath>
        <linearGradient id={`${uid}-pitshade`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#000" stopOpacity={0.85} />
          <stop offset="0.6" stopColor="#000" stopOpacity={0.25} />
          <stop offset="1" stopColor="#000" stopOpacity={0} />
        </linearGradient>
        <radialGradient id={`${uid}-holeglow`} cx="0.5" cy="0.2" r="0.8">
          <stop offset="0" stopColor="#ffc46a" stopOpacity={0.95} />
          <stop offset="0.5" stopColor="#c77a2e" stopOpacity={0.45} />
          <stop offset="1" stopColor="#c77a2e" stopOpacity={0} />
        </radialGradient>
      </defs>
      {/* marco de piedra */}
      <polygon points={poly(PLINTH)} fill="#6a6f67" stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      <Hatch id={`${uid}-ph`} d={`M ${PLINTH[1][0]},${PLINTH[1][1]} L ${PLINTH[2][0]},${PLINTH[2][1]} L 1380,2640 L 1350,2440 Z`} spacing={12} opacity={0.4} box={[900, 2400, 1500, 2700]} />
      {/* hueco: negro con escalones */}
      <polygon points={poly(OPEN)} fill="#030405" stroke={INK} strokeWidth={6} />
      <g clipPath={`url(#${uid}-open)`}>
        {steps}
        <polygon points={poly(OPEN)} fill={`url(#${uid}-pitshade)`} />
        <polygon points={poly(OPEN)} fill={`url(#${uid}-holeglow)`} opacity={fl} style={{ mixBlendMode: 'screen' }} />
        {/* cable que baja por los escalones */}
        <path d={`M 1300,2610 Q ${1290 + (1 - s.num('wireTaut', 1)) * 30},2560 1250,2480`} stroke="#0b0b0b" strokeWidth={5} fill="none" />
      </g>
      {/* resplandor que sale del agujero hacia arriba */}
      {glow > 0 && (
        <ellipse cx={TX} cy={2470} rx={360} ry={260} fill="#ffb760" opacity={fl * 0.22} style={{ mixBlendMode: 'screen' }} />
      )}
    </g>
  );
};

/** La losa: se desliza a la derecha cuando slab → 1. Va por encima del oclusor. */
const Slab: React.FC<SetLayerProps> = ({ t, s, uid }) => {
  const k = clamp(s.num('slab', 0));
  const jitter = k > 0 && k < 1 ? noise(t * 30, 7) * 3 : 0;
  const dx = k * 360 + jitter;
  const dy = k * 40;
  const rot = k * 7;
  const top: [P, P, P, P] = [
    [1010, 2456],
    [1390, 2456],
    [1428, 2618],
    [972, 2618],
  ];
  return (
    <g transform={`translate(${dx},${dy}) rotate(${rot} ${TX} 2540)`}>
      <polygon points={poly([top[3], top[2], [top[2][0], top[2][1] + 34], [top[3][0], top[3][1] + 34]])} fill="#3f433e" stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      <polygon points={poly(top)} fill="#80857c" stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      <Hatch id={`${uid}-sh`} d={`M 1250,2456 L 1390,2456 L 1428,2618 L 1290,2618 Z`} spacing={12} opacity={0.35} box={[950, 2420, 1460, 2660]} />
      {/* inscripción gastada y glifos */}
      <g stroke={INK} strokeWidth={5} fill="none" opacity={0.7}>
        <path d="M 1090,2500 L 1310,2500 M 1110,2530 L 1290,2530" />
        <circle cx={1200} cy={2575} r={22} />
        <path d="M 1186,2575 L 1214,2575 M 1200,2560 L 1200,2590 M 1150,2568 l 10,14 l 10,-14 M 1230,2568 l 10,14 l 10,-14" />
      </g>
      <path d="M 1040,2470 l 40,40 l -10,30 l 30,40" stroke={INK} strokeWidth={4} fill="none" />
      <path d="M 980,2600 q 60,-20 120,4 q 80,-18 160,2" stroke="#34402f" strokeWidth={14} fill="none" strokeLinecap="round" />
    </g>
  );
};

/**
 * Oclusor: frente del marco y tierra debajo del hueco. Va por encima de Warren
 * (z 20) para que desaparezca al bajar, y por debajo de Carter (z 40).
 */
const TombFront: React.FC<SetLayerProps> = ({ uid }) => (
  <g>
    <GroundDefs uid={uid} />
    <path d={`M 920,2640 L 1480,2640 L 1480,${H} L 920,${H} Z`} fill={groundFill(uid)} />
    <polygon points={poly([PLINTH[3], PLINTH[2], [PLINTH[2][0], PLINTH[2][1] + 50], [PLINTH[3][0], PLINTH[3][1] + 50]])} fill="#4b4f49" stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
    <Hatch id={`${uid}-pf`} d={`M 1240,2640 L 1460,2640 L 1460,2690 L 1240,2690 Z`} spacing={12} opacity={0.45} box={[900, 2600, 1500, 2720]} />
    {/* borde frontal del hueco (labio) */}
    <polygon points={poly([[OPEN[3][0] - 26, OPEN[3][1] - 4], [OPEN[2][0] + 26, OPEN[2][1] - 4], PLINTH[2], PLINTH[3]])} fill="#6a6f67" stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
    <polygon points={poly([[OPEN[3][0] - 26, OPEN[3][1] - 4], [OPEN[2][0] + 26, OPEN[2][1] - 4], [OPEN[2][0] + 18, OPEN[2][1] + 4], [OPEN[3][0] - 18, OPEN[3][1] + 4]])} fill="#303430" />
  </g>
);

/** Carrete de cable, teléfono de campaña y cordón al auricular de Carter. */
const Gear: React.FC<SetLayerProps> = ({ t, s }) => {
  const rot = s.num('spool', 0) * 360;
  const cx = 1590;
  const cy = 2560;
  const cordX = s.num('cordX', 0);
  const cordY = s.num('cordY', 0);
  const taut = s.num('wireTaut', 1);
  return (
    <g>
      {/* cable desde el carrete hasta el hueco */}
      <path d={`M ${cx - 20},${cy} Q 1450,${2600 + (1 - taut) * 50} 1320,2600`} stroke="#0b0b0b" strokeWidth={6} fill="none" />
      {/* caballete */}
      <path d={`M ${cx - 70},2650 L ${cx},${cy} L ${cx + 70},2650 M ${cx - 40},2650 L ${cx},${cy + 20}`} stroke="#3a2a1c" strokeWidth={14} strokeLinecap="round" />
      <g transform={`translate(${cx},${cy})`}>
        <circle r={74} fill="#5a432c" stroke={INK} strokeWidth={6} />
        <circle r={56} fill="#241d17" />
        {Array.from({ length: 5 }).map((_, i) => (
          <circle key={i} r={18 + i * 8} fill="none" stroke="#3b332b" strokeWidth={3} />
        ))}
        <g transform={`rotate(${rot})`}>
          <line x1={-70} y1={0} x2={70} y2={0} stroke="#8a6a46" strokeWidth={12} />
          <line x1={0} y1={-70} x2={0} y2={70} stroke="#8a6a46" strokeWidth={12} />
          <circle r={14} fill="#8a6a46" stroke={INK} strokeWidth={5} />
          <path d="M 60,0 L 60,-40" stroke={INK} strokeWidth={8} strokeLinecap="round" />
        </g>
      </g>
      {/* caja del teléfono de campaña */}
      <g transform="translate(1720,2660)">
        <rect x={-70} y={-70} width={140} height={80} rx={8} fill="#4a3624" stroke={INK} strokeWidth={6} />
        <rect x={-56} y={-56} width={60} height={50} fill="#2c2118" />
        <circle cx={34} cy={-30} r={14} fill="#a89b7a" stroke={INK} strokeWidth={4} />
        <path d={`M 34,-30 l ${Math.cos(t) * 26},${Math.sin(t) * 0}`} stroke={INK} strokeWidth={5} />
        <path d="M -70,-20 Q -110,-10 -130,-40" stroke="#0b0b0b" strokeWidth={5} fill="none" />
      </g>
      {cordX > 0 && <path d={`M 1720,2620 C 1760,2500 ${cordX + 30},${(cordY + 2620) / 2 + 60} ${cordX},${cordY}`} stroke="#0b0b0b" strokeWidth={5} fill="none" />}
    </g>
  );
};

const FogBack: React.FC<SetLayerProps> = ({ t, s }) => {
  const f = s.num('fog', 0.7);
  return (
    <g opacity={f}>
      {Array.from({ length: 8 }).map((_, i) => {
        const x = ((rand(i, 71) * W + t * (20 + i * 6)) % (W + 1200)) - 600;
        const y = 2040 + rand(i, 72) * 380;
        return <ellipse key={i} cx={x} cy={y} rx={520 + rand(i, 73) * 300} ry={60 + rand(i, 74) * 50} fill="#9aa4a2" opacity={0.16} />;
      })}
    </g>
  );
};

const FogFront: React.FC<SetLayerProps> = ({ t, s }) => {
  const f = s.num('fog', 0.7);
  const flash = lightningAt(t, s.events('lightning'));
  return (
    <g>
      <g opacity={f}>
        {Array.from({ length: 10 }).map((_, i) => {
          const x = ((rand(i, 81) * W - t * (26 + i * 5)) % (W + 1400) + W + 1400) % (W + 1400) - 700;
          const y = 2480 + rand(i, 82) * 760;
          return <ellipse key={i} cx={x} cy={y} rx={600 + rand(i, 83) * 400} ry={70 + rand(i, 84) * 60} fill="#aab3b0" opacity={0.13} />;
        })}
      </g>
      {/* hierba y juncos en primer plano */}
      {Array.from({ length: 26 }).map((_, i) => {
        const x = i < 13 ? rand(i, 91) * 760 : 1640 + rand(i, 91) * 760;
        const y = 3060 + rand(i, 92) * 300;
        const h = 160 + rand(i, 93) * 220;
        const sw = Math.sin(t * 1.4 + i) * 10;
        return <path key={i} d={`M ${x},${y} Q ${x + sw},${y - h / 2} ${x + 20 + sw * 2},${y - h}`} stroke="#0b0e0c" strokeWidth={16} fill="none" strokeLinecap="round" />;
      })}
      {/* destello global del relámpago sobre todo el set */}
      {flash > 0 && <rect x={0} y={0} width={W} height={H} fill="#e8eef2" opacity={flash * 0.32} style={{ mixBlendMode: 'screen' }} />}
    </g>
  );
};

export const SwampCemetery: SetModule = {
  id: 'swamp_cemetery',
  width: W,
  height: H,
  description: 'Cementerio olvidado en un pantano de Florida, 1920: tumba con losa, escalera, carrete de cable, niebla, tormenta.',
  stateKeys: ['slab', 'holeLight', 'spool', 'wireTaut', 'cordX', 'cordY', 'fog', 'moon', 'lightning', 'crows'],
  eventKeys: ['lightning', 'crows'],
  marks: { entradaIzq: { x: 40, y: 2640 }, centro: { x: 700, y: 2700 }, losa: { x: 860, y: 2600 }, tumba: { x: 1200, y: 2560 }, telefono: { x: 1850, y: 2720 } },
  cameras: { general: { x: 1200, y: 2000, zoom: 0.55 }, establecer: { x: 1300, y: 1500, zoom: 0.62 }, tumba: { x: 1200, y: 2520, zoom: 2.4 }, cielo: { x: 1650, y: 900, zoom: 1.0 }, arbol: { x: 1950, y: 1650, zoom: 1.25 }, pantano: { x: 1650, y: 1880, zoom: 1.8 } },
  depthScale: (y) => 1 + (Math.min(y, 2740) - 2700) * 0.0009,
  layers: [
    { z: 0, render: Sky },
    { z: 1, render: Horizon },
    { z: 3, render: Ground },
    { z: 3.5, render: Crows },
    { z: 4, render: FogBack },
    { z: 5, render: Tomb },
    { z: 30, render: TombFront },
    { z: 32, render: Slab },
    { z: 34, render: Gear },
    { z: 60, render: FogFront },
  ],
};
