/**
 * Set: camino rural salvadoreño de noche, en un desvío. Mundo vertical de 2000 x 2800.
 * Calle de tierra que se bifurca (el desvío sale hacia la derecha), milpa a la izquierda,
 * cerco de alambre de púas, un poste de madera suelto junto al desvío (para atar cosas),
 * cerros de Morazán recortados contra el cielo y la luna.
 *
 * La señal del desvío NO es parte del set: es un objeto narrativo (objects.json) que se
 * coloca en la marca «desvio»; así cada serie pinta su propia señal.
 *
 * Estado:
 *   moon 0..1       luz de luna (0 = noche cerrada)
 *   fog 0..1        niebla baja sobre el camino
 *   wind 0..1       viento (mueve la milpa y la hierba)
 *   dark 0..1       oscuridad global (apagón dramático)
 *   fireflies 0..1  luciérnagas en la milpa
 */
import React from 'react';
import { noise, rand } from '../engine/anim';
import { INK, SW, type SetLayerProps, type SetModule } from './common';

const W = 2000;
const H = 2800;
const FLOOR = 2350;

const Sky: React.FC<SetLayerProps> = ({ t, s, uid }) => {
  const moon = s.num('moon', 0.8);
  return (
    <g>
      <defs>
        <linearGradient id={`rsky-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#060a1f" />
          <stop offset="0.6" stopColor="#16204a" />
          <stop offset="1" stopColor="#3a2c58" />
        </linearGradient>
      </defs>
      <rect x={0} y={0} width={W} height={1900} fill={`url(#rsky-${uid})`} />
      {Array.from({ length: 110 }).map((_, i) => (
        <circle key={i} cx={rand(i, 21) * W} cy={rand(i, 22) * 1500} r={1.8 + rand(i, 23) * 3} fill="#FFF8DC" opacity={0.35 + 0.65 * Math.abs(Math.sin(t * (0.8 + rand(i, 24) * 2.5) + i))} />
      ))}
      <g opacity={0.25 + 0.75 * moon}>
        <circle cx={520} cy={560} r={300} fill="#FFF6C8" opacity={0.18} />
        <circle cx={520} cy={560} r={130} fill="#FBF3CF" stroke={INK} strokeWidth={SW} />
        <circle cx={480} cy={520} r={26} fill="#E9DFB2" />
        <circle cx={565} cy={610} r={18} fill="#E9DFB2" />
      </g>
    </g>
  );
};

const Hills: React.FC<SetLayerProps> = () => (
  <g>
    <path d={`M 0,1640 Q 260,1380 520,1520 Q 760,1260 1060,1470 Q 1300,1330 1560,1500 Q 1800,1400 ${W},1520 L ${W},1900 L 0,1900 Z`} fill="#1E2340" stroke={INK} strokeWidth={SW} />
    <path d={`M 0,1760 Q 300,1600 640,1720 Q 980,1610 1300,1740 Q 1640,1640 ${W},1760 L ${W},2000 L 0,2000 Z`} fill="#26304A" stroke={INK} strokeWidth={SW} />
    {/* una casita lejana con la luz apagada */}
    <g transform="translate(1180,1700)">
      <rect x={-34} y={-40} width={68} height={40} fill="#3A3550" stroke={INK} strokeWidth={4} />
      <path d="M -44,-40 L 0,-72 L 44,-40 Z" fill="#5A3A3A" stroke={INK} strokeWidth={4} />
    </g>
  </g>
);

const Ground: React.FC<SetLayerProps> = ({ s }) => {
  const moon = s.num('moon', 0.8);
  const dirt = moon > 0.4 ? '#7A6142' : '#5C4932';
  return (
    <g>
      <rect x={0} y={1900} width={W} height={H - 1900} fill="#2F3B2A" />
      {/* camino principal (de abajo al fondo) */}
      <path d={`M 380,${H} L 900,1960 L 1060,1960 L 1260,${H} Z`} fill={dirt} stroke={INK} strokeWidth={SW} />
      {/* el desvío, hacia la derecha */}
      <path d={`M 1010,2060 Q 1400,2010 ${W},1990 L ${W},2120 Q 1500,2130 1080,2190 Z`} fill={dirt} stroke={INK} strokeWidth={SW} />
      {/* surcos y piedras */}
      {Array.from({ length: 16 }).map((_, i) => (
        <ellipse key={i} cx={560 + rand(i, 31) * 600} cy={2050 + rand(i, 32) * 700} rx={10 + rand(i, 33) * 16} ry={6 + rand(i, 34) * 6} fill="#4E3E2B" stroke={INK} strokeWidth={3} />
      ))}
      <path d={`M 820,${H} L 980,1980`} stroke="#5E4A33" strokeWidth={10} opacity={0.6} />
    </g>
  );
};

const Milpa: React.FC<SetLayerProps & { front?: boolean }> = ({ t, s, front }) => {
  const wind = s.num('wind', 0.3);
  const n = front ? 7 : 16;
  return (
    <g>
      {Array.from({ length: n }).map((_, i) => {
        const x = front ? -40 + i * 70 : 20 + i * 52;
        const base = front ? H + 40 : 2240 + (i % 3) * 30;
        const h = front ? 620 + rand(i, 41) * 120 : 360 + rand(i, 42) * 90;
        const sway = (noise(t * 0.9 + i * 0.3, 5) * 16 + Math.sin(t * 1.3 + i) * 6) * (0.3 + wind);
        const c = front ? '#2C4A26' : '#3E6233';
        return (
          <g key={i}>
            <path d={`M ${x},${base} Q ${x + sway * 0.4},${base - h * 0.5} ${x + sway},${base - h}`} stroke={INK} strokeWidth={front ? 16 : 11} fill="none" strokeLinecap="round" />
            <path d={`M ${x},${base} Q ${x + sway * 0.4},${base - h * 0.5} ${x + sway},${base - h}`} stroke={c} strokeWidth={front ? 9 : 6} fill="none" strokeLinecap="round" />
            {[0.35, 0.55, 0.75].map((k, j) => {
              const yy = base - h * k;
              const dir = j % 2 ? 1 : -1;
              return <path key={j} d={`M ${x + sway * k},${yy} Q ${x + sway * k + dir * 70},${yy - 50} ${x + sway * k + dir * 120 + sway * 0.5},${yy + 10}`} fill="none" stroke={c} strokeWidth={front ? 10 : 7} strokeLinecap="round" />;
            })}
            {!front && i % 3 === 0 && <ellipse cx={x + sway * 0.6 + 10} cy={base - h * 0.6} rx={10} ry={26} fill="#C9A84A" stroke={INK} strokeWidth={3} />}
          </g>
        );
      })}
    </g>
  );
};

/** Cerco de alambre de púas detrás del camino. */
const Fence: React.FC<SetLayerProps> = () => {
  const posts = [1180, 1320, 1700, 1860];
  return (
    <g>
      {posts.map((x, i) => (
        <rect key={i} x={x - 9} y={1880 - (i % 2) * 6} width={18} height={130} fill="#5E4330" stroke={INK} strokeWidth={4} />
      ))}
      {[1900, 1940].map((y) => (
        <path key={y} d={`M 1180,${y} Q 1520,${y + 16} ${W},${y - 4}`} stroke="#9A9AA4" strokeWidth={3} fill="none" />
      ))}
    </g>
  );
};

/** Poste de madera suelto junto al desvío (marca «poste»): ahí se ata el pañuelo. */
const Post: React.FC<SetLayerProps> = () => (
  <g>
    <g transform="translate(200,0)">
      <ellipse cx={1580} cy={2336} rx={44} ry={10} fill="#000" opacity={0.3} />
      <path d="M 1558,2336 L 1563,1572 Q 1580,1552 1598,1572 L 1604,2336 Z" fill="#6E4C33" stroke={INK} strokeWidth={SW} />
      <path d="M 1586,1590 L 1591,2320" stroke="#4A3222" strokeWidth={7} />
      <path d="M 1563,1760 L 1602,1768 M 1563,1990 L 1603,1982 M 1564,2200 L 1603,2206" stroke={INK} strokeWidth={3} opacity={0.5} />
      <path d="M 1570,1640 L 1584,1700" stroke={INK} strokeWidth={3} opacity={0.45} />
    </g>
  </g>
);

const Fog: React.FC<SetLayerProps> = ({ t, s }) => {
  const fog = s.num('fog', 0.3);
  if (fog <= 0.01) return null;
  return (
    <g opacity={fog}>
      {[0, 1, 2, 3].map((i) => {
        const x = ((t * (14 + i * 6) + i * 520) % (W + 900)) - 450;
        return <ellipse key={i} cx={x} cy={2230 + i * 70} rx={560} ry={70} fill="#B9C3D6" opacity={0.28} />;
      })}
    </g>
  );
};

const Fireflies: React.FC<SetLayerProps> = ({ t, s }) => {
  const f = s.num('fireflies', 0);
  if (f <= 0.01) return null;
  return (
    <g opacity={f}>
      {Array.from({ length: 14 }).map((_, i) => {
        const x = 80 + rand(i, 51) * 700 + noise(t * 0.4 + i, 6) * 40;
        const y = 1960 + rand(i, 52) * 320 + noise(t * 0.5 + i, 7) * 30;
        const on = Math.max(0, Math.sin(t * (1.5 + rand(i, 53)) + i * 2));
        return <circle key={i} cx={x} cy={y} r={6} fill="#EFFF8A" opacity={on} />;
      })}
    </g>
  );
};

const Dark: React.FC<SetLayerProps> = ({ s }) => {
  const moon = s.num('moon', 0.8);
  const d = Math.min(1, s.num('dark', 0) + (1 - moon) * 0.35);
  return d > 0.01 ? <rect x={-500} y={-500} width={W + 1000} height={H + 1000} fill="#05040c" opacity={d * 0.85} /> : null;
};

export const CaminoRural: SetModule = {
  id: 'camino_rural',
  width: W,
  height: H,
  description: 'Camino rural salvadoreño de noche en un desvío: calle de tierra que se bifurca, milpa, cerco de alambre, poste de madera suelto, cerros y luna.',
  stateKeys: ['moon', 'fog', 'wind', 'dark', 'fireflies'],
  eventKeys: [],
  marks: {
    camino: { x: 760, y: 2420 },
    desvio: { x: 1330, y: 2290 },
    poste: { x: 1620, y: 2360 },
    milpa: { x: 420, y: 2330 },
    lejos: { x: 980, y: 2010 },
  },
  cameras: {
    general: { x: 1000, y: 1420, zoom: 0.72 },
    camino: { x: 820, y: 1880, zoom: 1.05 },
    desvio: { x: 1360, y: 1900, zoom: 1.55 },
    senal: { x: 1330, y: 1480, zoom: 1.8 },
    poste: { x: 1740, y: 1820, zoom: 2.0 },
    cielo: { x: 900, y: 860, zoom: 1.1 },
  },
  depthScale: (y) => 1 + (y - 2400) * 0.0011,
  layers: [
    { z: 0, render: Sky },
    { z: 1, render: Hills },
    { z: 2, render: Ground },
    { z: 3, render: Fence },
    { z: 4, render: (p) => <Milpa {...p} /> },
    { z: 12, render: Post },
    { z: 40, render: (p) => <Milpa {...p} front /> },
    { z: 50, render: Fog },
    { z: 900, render: Dark },
    { z: 901, render: Fireflies },
  ],
};
