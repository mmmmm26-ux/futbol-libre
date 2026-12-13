/**
 * Set: interior de la Pupusería Doña Tere (Morazán, El Salvador).
 * Mundo de 2200 x 2400. Capas con profundidad para intercalar actores.
 *
 * Claves de estado (JSON "state"):
 *  lights 0..1, embers 0..1, steam 0..1, dirt 0..1, coins 0..12,
 *  phoneRing 0/1, receiverOn 0/1, receiverDangle 0/1, ghost 0..1,
 *  tileCount 0..3, tileGlow 0..1, knock (evento), photoEyes 0..1, candles 0..1,
 *  cordX/cordY (extremo del cable rizado cuando el auricular está en la mano)
 */
import React from 'react';
import { bump, clamp, impulse, noise, rand } from '../engine/anim';
import { Receiver, PHONE_RED, PHONE_RED_DARK } from '../characters/props';
import { Flame, INK, SW, poly, quadPoint, type SetLayerProps, type SetModule } from './common';

const W = 2200;
const H = 2600;
const FLOOR_Y0 = 1660;
const FLOOR_Y1 = 2400;
const ROWS = 7;

type P = [number, number];
const rowY = (r: number) => {
  const f = r / ROWS;
  return FLOOR_Y0 + (FLOOR_Y1 - FLOOR_Y0) * (f * f * 0.45 + f * 0.55);
};
const colScale = (y: number) => 0.62 + 0.55 * ((y - FLOOR_Y0) / (FLOOR_Y1 - FLOOR_Y0));
const colX = (c: number, y: number) => 1100 + c * 290 * colScale(y);
export const tileQuad = (r: number, c: number): [P, P, P, P] => {
  const y0 = rowY(r);
  const y1 = rowY(r + 1);
  return [
    [colX(c, y0), y0],
    [colX(c + 1, y0), y0],
    [colX(c + 1, y1), y1],
    [colX(c, y1), y1],
  ];
};
/** Las tres baldosas que cuenta la voz: la tercera es la del misterio. */
export const COUNTED_TILES: [number, number][] = [
  [5, -1],
  [5, 0],
  [5, 1],
];
const PHONE = { x: 1620, y: 1080 };
const JACK = { x: 1665, y: 1590 };

// ---------------------------------------------------------------------------
const CementTile: React.FC<{ q: [P, P, P, P]; alt: boolean; glow?: number; uid: string }> = ({ q, alt, glow = 0 }) => {
  const at = (u: number, v: number) => quadPoint(q, u, v);
  const base = alt ? '#E8D2A6' : '#E2C796';
  const petal = (u: number, v: number, du: number, dv: number) =>
    poly([at(u, v - dv), at(u + du, v), at(u, v + dv), at(u - du, v)]);
  return (
    <g>
      <polygon points={poly(q)} fill={base} stroke="#5a4636" strokeWidth={4} />
      {/* cuartos de círculo en esquinas (forman círculos entre baldosas) */}
      {[
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ].map(([u, v], i) => {
        const pts: P[] = [];
        for (let k = 0; k <= 6; k++) {
          const a = (k / 6) * (Math.PI / 2);
          const du = Math.cos(a) * 0.28 * (u ? -1 : 1);
          const dv = Math.sin(a) * 0.28 * (v ? -1 : 1);
          pts.push(at(u + du, v + dv));
        }
        pts.push(at(u, v));
        return <polygon key={i} points={poly(pts)} fill="#B4442E" />;
      })}
      <polygon points={petal(0.5, 0.5, 0.3, 0.3)} fill="#2E2A28" />
      <polygon points={petal(0.5, 0.5, 0.2, 0.2)} fill="#D9A441" />
      <polygon points={petal(0.5, 0.5, 0.08, 0.08)} fill="#B4442E" />
      {glow > 0 && <polygon points={poly(q)} fill="none" stroke="#8CFFB9" strokeWidth={8} opacity={glow} />}
    </g>
  );
};

const Floor: React.FC<SetLayerProps> = ({ s, t }) => {
  const tiles: React.ReactNode[] = [];
  const count = s.num('tileCount', 0);
  const knocks = s.events('knock');
  let special: React.ReactNode = null;
  for (let r = 0; r < ROWS + 2; r++) {
    for (let c = -7; c < 7; c++) {
      const q = tileQuad(r, c);
      const idx = COUNTED_TILES.findIndex(([rr, cc]) => rr === r && cc === c);
      const glow = idx >= 0 ? clamp(count - idx) * (idx === 2 ? 1 : 0.55) : 0;
      if (idx === 2) {
        // baldosa del misterio: salta con cada golpe y se agrieta
        let lift = 0;
        let rot = 0;
        for (const k of knocks) {
          lift += Math.max(0, impulse(t, k, 9, 18)) * 26;
          rot += impulse(t, k, 7, 23) * 2.5;
        }
        const c0 = quadPoint(q, 0.5, 0.5);
        const crack = s.num('tileCrack', 0);
        special = (
          <g key="special">
            <polygon points={poly(q)} fill="#140d0a" />
            <g transform={`translate(0,${-lift}) rotate(${rot} ${c0[0]} ${c0[1]})`}>
              <CementTile q={q} alt={(r + c) % 2 === 0} glow={glow} uid="sp" />
              {crack > 0 && (
                <path
                  d={`M ${quadPoint(q, 0.15, 0.2).join(',')} L ${quadPoint(q, 0.38, 0.42).join(',')} L ${quadPoint(q, 0.3, 0.62).join(',')} L ${quadPoint(q, 0.55, 0.8).join(',')} M ${quadPoint(q, 0.38, 0.42).join(',')} L ${quadPoint(q, 0.7, 0.35).join(',')} L ${quadPoint(q, 0.86, 0.12).join(',')}`}
                  fill="none"
                  stroke={INK}
                  strokeWidth={5}
                  strokeDasharray={`${crack * 700} 700`}
                />
              )}
            </g>
          </g>
        );
        continue;
      }
      tiles.push(<CementTile key={`${r}-${c}`} q={q} alt={(r + c) % 2 === 0} glow={glow} uid={`${r}${c}`} />);
    }
  }
  return (
    <g>
      <rect x={0} y={FLOOR_Y0} width={W} height={H - FLOOR_Y0} fill="#cdb487" />
      {tiles}
      {special}
      {/* sombra de contacto pared-piso */}
      <rect x={0} y={FLOOR_Y0} width={W} height={26} fill="#000" opacity={0.18} />
    </g>
  );
};

// ---------------------------------------------------------------------------
const Garland: React.FC<{ t: number; y: number }> = ({ t, y }) => {
  const flags: React.ReactNode[] = [];
  const n = 18;
  for (let i = 0; i < n; i++) {
    const x = 40 + (i * (W - 80)) / (n - 1);
    const u = (x - 40) / (W - 80);
    const sag = Math.sin(u * Math.PI) * 60;
    const sw = Math.sin(t * 1.5 + i) * 4;
    flags.push(
      <path
        key={i}
        d={`M ${x - 30},${y + sag} L ${x + 30},${y + sag} L ${x + sw},${y + sag + 62} Z`}
        fill={i % 2 ? '#FFFFFF' : '#1F5FBF'}
        stroke={INK}
        strokeWidth={4}
        strokeLinejoin="round"
      />,
    );
  }
  return (
    <g>
      <path d={`M 0,${y - 6} Q ${W / 2},${y + 120} ${W},${y - 6}`} fill="none" stroke={INK} strokeWidth={4} />
      {flags}
    </g>
  );
};

const MenuBoard: React.FC = () => (
  <g>
    <rect x={300} y={400} width={720} height={380} rx={14} fill="#7A4B2A" stroke={INK} strokeWidth={SW} />
    <rect x={330} y={430} width={660} height={320} rx={6} fill="#24403A" stroke={INK} strokeWidth={5} />
    <text x={660} y={505} textAnchor="middle" fontFamily="Luckiest Guy" fontSize={62} fill="#FCE9B0" letterSpacing={4}>
      PUPUSAS
    </text>
    {[
      ['Queso', '$0.75'],
      ['Revueltas', '$0.75'],
      ['Frijol con queso', '$0.75'],
      ['Loroco', '$1.00'],
    ].map(([a, b], i) => (
      <g key={a} fontFamily="Baloo" fontWeight={800} fontSize={38} fill="#F4F1E6">
        <text x={370} y={565 + i * 48}>{a}</text>
        <text x={950} y={565 + i * 48} textAnchor="end" fill="#F2C14E">
          {b}
        </text>
      </g>
    ))}
    <path d="M 360,520 L 960,520" stroke="#F4F1E6" strokeWidth={3} strokeDasharray="12 10" opacity={0.6} />
  </g>
);

const WindowView: React.FC<{ t: number }> = ({ t }) => (
  <g>
    <rect x={1730} y={330} width={350} height={360} fill="#6B4226" stroke={INK} strokeWidth={SW} />
    <rect x={1755} y={355} width={300} height={310} fill="#15224a" />
    <circle cx={1960} cy={430} r={46} fill="#F6EFC8" stroke={INK} strokeWidth={4} />
    <circle cx={1945} cy={420} r={9} fill="#DCD3A6" />
    <circle cx={1975} cy={448} r={6} fill="#DCD3A6" />
    {[0, 1, 2, 3, 4, 5].map((i) => (
      <circle key={i} cx={1770 + rand(i, 3) * 270} cy={370 + rand(i, 5) * 120} r={3} fill="#fff" opacity={0.5 + 0.5 * Math.sin(t * 3 + i)} />
    ))}
    <path d="M 1755,600 Q 1830,520 1900,575 Q 1970,520 2055,585 L 2055,665 L 1755,665 Z" fill="#0b1430" />
    <path d="M 1790,640 l 30,-50 l 30,50 z M 1960,650 l 26,-44 l 26,44 z" fill="#060c20" />
    {/* barrotes */}
    {[1805, 1855, 1905, 1955, 2005].map((x) => (
      <rect key={x} x={x - 5} y={355} width={10} height={310} fill="#2b2b2b" stroke={INK} strokeWidth={3} />
    ))}
    <rect x={1755} y={505} width={300} height={10} fill="#2b2b2b" />
    {/* cortinas floreadas */}
    <path d="M 1720,320 L 1820,320 Q 1800,480 1830,700 L 1720,700 Z" fill="#F2C14E" stroke={INK} strokeWidth={5} />
    <path d="M 2090,320 L 1990,320 Q 2010,480 1980,700 L 2090,700 Z" fill="#F2C14E" stroke={INK} strokeWidth={5} />
    {[[1760, 420], [1770, 560], [2050, 450], [2040, 600]].map(([x, y], i) => (
      <circle key={i} cx={x} cy={y} r={12} fill="#E8665A" stroke={INK} strokeWidth={3} />
    ))}
    <rect x={1700} y={300} width={410} height={24} rx={8} fill="#6B4226" stroke={INK} strokeWidth={5} />
  </g>
);

/** Retrato de la mamá de Doña Tere (sus ojos pueden moverse...). */
const MotherPhoto: React.FC<{ x: number; y: number; eyes: number; t: number }> = ({ x, y, eyes, t }) => {
  const px = -eyes * 0 + (1 - eyes) * -4;
  const py = (1 - eyes) * 2;
  const shiver = eyes > 0 ? noise(t * 30, 4) * eyes * 0.8 : 0;
  return (
    <g transform={`translate(${x},${y})`}>
      <rect x={-92} y={-120} width={184} height={236} rx={10} fill="#C9962E" stroke={INK} strokeWidth={SW} />
      <rect x={-74} y={-102} width={148} height={200} fill="#E6D8B8" stroke={INK} strokeWidth={4} />
      <g transform={`translate(${shiver},0)`}>
        {/* rebozo */}
        <path d="M -70,98 Q -60,20 0,10 Q 60,20 70,98 Z" fill="#2C4A7A" stroke={INK} strokeWidth={4} />
        <path d="M -40,98 L -20,40 M 40,98 L 20,40" stroke="#5B7DB5" strokeWidth={5} />
        {/* cara */}
        <ellipse cx={0} cy={-28} rx={46} ry={52} fill="#B87A50" stroke={INK} strokeWidth={4} />
        <path d="M -48,-40 Q -50,-90 0,-90 Q 50,-90 48,-40 Q 30,-70 0,-66 Q -30,-70 -48,-40 Z" fill="#D9D4CC" stroke={INK} strokeWidth={4} />
        <circle cx={0} cy={-92} r={18} fill="#D9D4CC" stroke={INK} strokeWidth={4} />
        {/* ojos */}
        {[-17, 17].map((ex) => (
          <g key={ex}>
            <ellipse cx={ex} cy={-32} rx={9} ry={8 + eyes * 3} fill="#fff" stroke={INK} strokeWidth={3} />
            <circle cx={ex + px} cy={-31 + py} r={4.5} fill={INK} />
          </g>
        ))}
        <path d="M -28,-46 q 10,-6 20,0 M 8,-46 q 10,-6 20,0" stroke="#8a8378" strokeWidth={4} fill="none" strokeLinecap="round" />
        <path d="M -2,-22 q 4,10 -4,12" stroke={INK} strokeWidth={3} fill="none" />
        <path d={`M -14,${-2 - eyes * 2} Q 0,${4 + eyes * 6} 14,${-2 - eyes * 2}`} stroke={INK} strokeWidth={3.5} fill="none" strokeLinecap="round" />
        <path d="M -30,-12 q 4,8 0,14 M 30,-12 q -4,8 0,14" stroke="#8E5636" strokeWidth={3} fill="none" />
      </g>
      {/* listón negro de luto */}
      <path d="M 52,-120 L 92,-80 L 92,-56 L 28,-120 Z" fill={INK} />
    </g>
  );
};

const Altar: React.FC<SetLayerProps> = ({ t, s }) => {
  const eyes = s.num('photoEyes', 0);
  return (
    <g>
      <path d="M 1860,1000 L 2160,1000 L 2160,1030 L 1880,1030 Z" fill="#7A4B2A" stroke={INK} strokeWidth={SW} />
      <path d="M 1900,1030 L 1930,1080 L 1960,1030 M 2100,1030 L 2120,1080 L 2140,1030" fill="#6B4226" stroke={INK} strokeWidth={5} />
      <MotherPhoto x={2010} y={880} eyes={eyes} t={t} />
      {/* rosario */}
      <path d="M 1935,770 Q 2010,830 2085,770" fill="none" stroke="#5a3a2a" strokeWidth={4} strokeDasharray="2 9" strokeLinecap="round" />
      <path d="M 2010,800 l 0,40 M 1996,815 l 28,0" stroke="#5a3a2a" strokeWidth={5} />
      {/* velas */}
      {[1890, 2128].map((x) => (
        <g key={x}>
          <rect x={x - 16} y={900} width={32} height={100} rx={4} fill="#FFF7E0" stroke={INK} strokeWidth={5} />
          <path d={`M ${x - 16},920 q 8,12 0,24`} stroke="#E8DDBE" strokeWidth={5} fill="none" />
          <line x1={x} y1={900} x2={x} y2={888} stroke={INK} strokeWidth={4} />
        </g>
      ))}
      {/* jarrón con flor de izote */}
      <g transform="translate(2128,860)">
        <path d="M -20,40 Q -28,0 -12,-10 L 12,-10 Q 28,0 20,40 Z" fill="#3E7CB1" stroke={INK} strokeWidth={4} />
      </g>
    </g>
  );
};

const AltarFlames: React.FC<SetLayerProps> = ({ t, s }) => {
  const c = s.num('candles', 1);
  return (
    <g opacity={c}>
      <ellipse cx={2010} cy={900} rx={260} ry={200} fill="#FFB347" opacity={0.08 + 0.03 * Math.sin(t * 9)} style={{ mixBlendMode: 'screen' }} />
      <Flame x={1890} y={888} t={t} s={1.1} seed={1} />
      <Flame x={2128} y={888} t={t} s={1.1} seed={4} />
    </g>
  );
};

// ---------------------------------------------------------------------------
const Phone: React.FC<SetLayerProps> = ({ t, s }) => {
  const ring = s.num('phoneRing', 0);
  const on = s.num('receiverOn', 1) > 0.5;
  const shake = ring > 0.5 ? Math.sin(t * 70) * 4 * (Math.sin(t * Math.PI * 2 / 1.2) > -0.2 ? 1 : 0) : 0;
  const { x, y } = PHONE;
  return (
    <g>
      {/* cable de línea: baja por la pared hasta el piso... y NO está conectado */}
      <path
        d={`M ${x + 40},${y + 110} C ${x + 50},${y + 260} ${x + 30},${y + 380} ${x + 30},${JACK.y - 70} C ${x + 40},${JACK.y + 40} ${x + 70},${JACK.y + 80} ${x + 120},${JACK.y + 112}`}
        fill="none"
        stroke={INK}
        strokeWidth={13}
        strokeLinecap="round"
      />
      <path
        d={`M ${x + 40},${y + 110} C ${x + 50},${y + 260} ${x + 30},${y + 380} ${x + 30},${JACK.y - 70} C ${x + 40},${JACK.y + 40} ${x + 70},${JACK.y + 80} ${x + 120},${JACK.y + 112}`}
        fill="none"
        stroke="#E9E2D0"
        strokeWidth={6}
        strokeLinecap="round"
      />
      {/* clavitos */}
      {[260, 380].map((dy) => (
        <rect key={dy} x={x + 30} y={y + dy} width={22} height={10} rx={3} fill="#9a9a9a" stroke={INK} strokeWidth={3} />
      ))}
      {/* enchufe suelto en el piso */}
      <g transform={`translate(${x + 134},${JACK.y + 118}) rotate(20)`}>
        <rect x={-18} y={-12} width={36} height={24} rx={4} fill="#E9E2D0" stroke={INK} strokeWidth={4} />
        <rect x={14} y={-6} width={14} height={12} fill="#c9c2b0" stroke={INK} strokeWidth={3} />
      </g>
      {/* toma telefónica vacía */}
      <rect x={JACK.x - 28} y={JACK.y - 34} width={56} height={68} rx={6} fill="#F4F0E4" stroke={INK} strokeWidth={5} />
      <rect x={JACK.x - 12} y={JACK.y - 10} width={24} height={20} rx={3} fill="#2a2420" />
      {/* cuerpo del teléfono */}
      <g transform={`rotate(${shake} ${x} ${y})`}>
        <rect x={x - 84} y={y - 120} width={168} height={236} rx={30} fill={PHONE_RED} stroke={INK} strokeWidth={SW} />
        <rect x={x - 84} y={y - 120} width={30} height={236} rx={14} fill={PHONE_RED_DARK} />
        <circle cx={x + 10} cy={y + 10} r={62} fill="#F4EEDD" stroke={INK} strokeWidth={6} />
        {Array.from({ length: 10 }).map((_, i) => {
          const a = (-60 + i * 28) * (Math.PI / 180);
          return <circle key={i} cx={x + 10 + Math.cos(a) * 40} cy={y + 10 + Math.sin(a) * 40} r={9} fill="#fff" stroke={INK} strokeWidth={3} />;
        })}
        <circle cx={x + 10} cy={y + 10} r={14} fill={PHONE_RED_DARK} stroke={INK} strokeWidth={3} />
        {/* gancho */}
        <rect x={x - 104} y={y - 90} width={26} height={30} rx={6} fill="#2a2420" />
        <rect x={x - 104} y={y + 50} width={26} height={30} rx={6} fill="#2a2420" />
        {on && (
          <g transform={`translate(${x - 112},${y - 6}) rotate(${90 + shake * 1.5})`}>
            <Receiver />
          </g>
        )}
        {/* campanilla vibrando */}
        {ring > 0.5 && (
          <g stroke={INK} strokeWidth={6} strokeLinecap="round" fill="none">
            {[0, 1, 2].map((i) => (
              <path key={i} d={`M ${x + 110 + i * 26},${y - 90 - i * 8} q 16,${40 + i * 6} 0,${80 + i * 12}`} opacity={0.5 + 0.5 * Math.sin(t * 40 + i)} />
            ))}
            {[0, 1, 2].map((i) => (
              <path key={`l${i}`} d={`M ${x - 140 - i * 26},${y - 110 - i * 8} q -16,${40 + i * 6} 0,${80 + i * 12}`} opacity={0.5 + 0.5 * Math.sin(t * 40 + i + 1)} />
            ))}
          </g>
        )}
      </g>
      {/* cable rizado hacia el auricular */}
      {on ? (
        <CoilCord from={[x - 90, y + 110]} to={[x - 112, y + 80]} sag={60} />
      ) : s.num('receiverDangle', 0) > 0.5 ? null : (
        <CoilCord from={[x - 70, y + 110]} to={[s.num('cordX', 1470), s.num('cordY', 1120)]} sag={160} />
      )}
    </g>
  );
};

const CoilCord: React.FC<{ from: P; to: P; sag: number }> = ({ from, to, sag }) => {
  const pts: string[] = [];
  const n = 90;
  const mx = (from[0] + to[0]) / 2;
  const my = Math.max(from[1], to[1]) + sag;
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const bx = (1 - u) * (1 - u) * from[0] + 2 * (1 - u) * u * mx + u * u * to[0];
    const by = (1 - u) * (1 - u) * from[1] + 2 * (1 - u) * u * my + u * u * to[1];
    const coil = Math.sin(u * Math.PI * 2 * 14) * 9;
    pts.push(`${(bx + coil).toFixed(1)},${(by + Math.cos(u * Math.PI * 2 * 14) * 4).toFixed(1)}`);
  }
  const d = `M ${pts.join(' L ')}`;
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} stroke={INK} strokeWidth={12} />
      <path d={d} stroke={PHONE_RED} strokeWidth={6} />
    </g>
  );
};

/** Auricular colgando del cable después de que Doña Tere lo suelta. */
const DanglingReceiver: React.FC<SetLayerProps> = ({ t, s }) => {
  if (s.num('receiverDangle', 0) < 0.5) return null;
  const dt = s.since('receiverDangle');
  const ang = Math.exp(-dt * 0.9) * Math.sin(dt * 4.2) * 28 + Math.sin(t * 1.1) * 3;
  const top: P = [PHONE.x - 70, PHONE.y + 110];
  const len = 330 + Math.max(0, Math.exp(-dt * 3) * Math.sin(dt * 9) * 40);
  const r = (ang * Math.PI) / 180;
  const end: P = [top[0] + Math.sin(r) * len, top[1] + Math.cos(r) * len];
  return (
    <g>
      <CoilCord from={top} to={[end[0], end[1] - 40]} sag={10} />
      <g transform={`translate(${end[0]},${end[1]}) rotate(${90 - ang})`}>
        <Receiver glow={s.num('ghost', 0)} />
      </g>
    </g>
  );
};

const Switch: React.FC<SetLayerProps> = ({ s }) => {
  const on = s.num('lights', 1) > 0.5;
  return (
    <g>
      <rect x={1270} y={1110} width={70} height={110} rx={10} fill="#F4F0E4" stroke={INK} strokeWidth={5} />
      <rect x={1294} y={on ? 1130 : 1166} width={22} height={34} rx={6} fill="#D9D2C0" stroke={INK} strokeWidth={4} />
      <path d="M 1305,1220 L 1305,1300 Q 1306,1320 1290,1340" stroke={INK} strokeWidth={4} fill="none" opacity={0.5} />
    </g>
  );
};

const Bulb: React.FC<SetLayerProps> = ({ t, s }) => {
  let sw = Math.sin(t * 1.3) * 2;
  for (const k of s.events('knock')) sw += impulse(t, k, 1.5, 5) * 9;
  const len = 420;
  const r = (sw * Math.PI) / 180;
  const bx = 760 + Math.sin(r) * len;
  const by = Math.cos(r) * len;
  const on = s.num('lights', 1);
  return (
    <g>
      <line x1={760} y1={0} x2={bx} y2={by} stroke={INK} strokeWidth={6} />
      <rect x={bx - 22} y={by - 6} width={44} height={40} rx={6} fill="#6b6b6b" stroke={INK} strokeWidth={5} />
      <ellipse cx={bx} cy={by + 70} rx={44} ry={50} fill={on > 0.5 ? '#FFF4B8' : '#cfd3d6'} stroke={INK} strokeWidth={6} />
      <path d={`M ${bx - 12},${by + 70} q 12,-24 24,0`} stroke={on > 0.5 ? '#E8A33C' : '#8a8a8a'} strokeWidth={4} fill="none" />
    </g>
  );
};

const BackWall: React.FC<SetLayerProps> = (p) => {
  const { t } = p;
  return (
    <g>
      {/* techo de vigas */}
      <rect x={0} y={0} width={W} height={240} fill="#5A3A24" />
      {[30, 100, 170].map((y) => (
        <rect key={y} x={0} y={y} width={W} height={34} fill="#6E4A2F" stroke={INK} strokeWidth={5} />
      ))}
      {/* pared encalada */}
      <rect x={0} y={230} width={W} height={FLOOR_Y0 - 230} fill="#F1D7A0" />
      {/* manchas de humedad y adobe expuesto */}
      <path d="M 80,980 q 60,-40 120,0 q 30,60 -40,90 q -90,10 -80,-90 z" fill="#E3C487" />
      <g stroke="#B98F5A" strokeWidth={4} fill="#D9A86A">
        <rect x={100} y={1000} width={60} height={30} />
        <rect x={140} y={1030} width={60} height={30} />
      </g>
      <path d="M 1150,300 q 40,30 20,90 q -10,40 10,80" stroke="#D8B97E" strokeWidth={5} fill="none" />
      <path d="M 1240,1000 l 30,40 l -10,30 l 20,40" stroke="#C9A66C" strokeWidth={4} fill="none" />
      {/* zócalo turquesa */}
      <rect x={0} y={1300} width={W} height={FLOOR_Y0 - 1300} fill="#2FA39B" />
      <rect x={0} y={1290} width={W} height={22} fill="#1F7C76" stroke={INK} strokeWidth={4} />
      <path d="M 0,1500 L 2200,1500" stroke="#28928b" strokeWidth={10} opacity={0.5} />
      <rect x={0} y={230} width={W} height={20} fill="#000" opacity={0.15} />
      <Garland t={t} y={262} />
      <MenuBoard />
      <WindowView t={t} />
      {/* calendario */}
      <g>
        <rect x={1065} y={800} width={150} height={190} fill="#fff" stroke={INK} strokeWidth={5} />
        <rect x={1065} y={800} width={150} height={80} fill="#1F5FBF" />
        <circle cx={1140} cy={838} r={26} fill="#F2C14E" stroke={INK} strokeWidth={3} />
        {[0, 1, 2, 3].map((r) => (
          <path key={r} d={`M 1080,${905 + r * 22} L 1200,${905 + r * 22}`} stroke="#bbb" strokeWidth={3} strokeDasharray="10 8" />
        ))}
        <circle cx={1140} cy={790} r={6} fill={INK} />
      </g>
      <Switch {...p} />
      <Altar {...p} />
    </g>
  );
};

// ---------------------------------------------------------------------------
const Counter: React.FC<SetLayerProps> = ({ t, s }) => {
  const embers = s.num('embers', 1);
  const steam = s.num('steam', 0);
  const dirt = s.num('dirt', 0);
  const coins = Math.round(s.num('coins', 0));
  return (
    <g>
      {/* fogón de ladrillo */}
      <rect x={220} y={1500} width={560} height={460} fill="#B5533A" stroke={INK} strokeWidth={SW} />
      {Array.from({ length: 9 }).map((_, r) =>
        Array.from({ length: 6 }).map((__, c) => (
          <rect
            key={`${r}-${c}`}
            x={220 + c * 96 + (r % 2 ? 48 : 0) - 48}
            y={1500 + r * 51}
            width={96}
            height={51}
            fill={rand(r * 7 + c, 2) > 0.7 ? '#A3472F' : '#B5533A'}
            stroke="#7E3220"
            strokeWidth={4}
          />
        )),
      )}
      <rect x={220} y={1500} width={560} height={460} fill="none" stroke={INK} strokeWidth={SW} />
      {/* boca del fogón */}
      <path d="M 390,1960 L 390,1760 Q 500,1650 610,1760 L 610,1960 Z" fill="#1d0f0a" stroke={INK} strokeWidth={SW} />
      <g opacity={embers}>
        <ellipse cx={500} cy={1930} rx={95} ry={30} fill="#FF7A1A" />
        <path d={`M 430,1940 Q 470,${1850 + Math.sin(t * 9) * 12} 500,1920 Q 530,${1840 + Math.sin(t * 11) * 14} 570,1940 Z`} fill="#FFB43A" />
        <rect x={420} y={1928} width={160} height={18} rx={8} fill="#5a2a14" stroke={INK} strokeWidth={4} transform="rotate(-6 500 1937)" />
      </g>
      {/* plancha / comal */}
      <rect x={200} y={1440} width={600} height={60} rx={10} fill="#3A3F45" stroke={INK} strokeWidth={SW} />
      <rect x={215} y={1446} width={570} height={14} rx={6} fill="#5d646c" />
      {dirt > 0.02 &&
        [0, 1, 2, 3, 4].map((i) => (
          <ellipse key={i} cx={280 + i * 110} cy={1462 + (i % 2) * 8} rx={30} ry={7} fill="#1b1d20" opacity={dirt} />
        ))}
      {/* vapor */}
      {steam > 0 &&
        [0, 1, 2, 3].map((i) => {
          const ph = (t * 0.45 + i * 0.25) % 1;
          return (
            <path
              key={i}
              d={`M ${300 + i * 130 + Math.sin(t * 2 + i) * 20},${1430 - ph * 260} q 30,-40 0,-80 q -30,-40 0,-80`}
              stroke="#fff"
              strokeWidth={14}
              fill="none"
              strokeLinecap="round"
              opacity={steam * (1 - ph) * 0.6}
            />
          );
        })}
      {/* mostrador de madera */}
      <rect x={780} y={1500} width={400} height={460} fill="#9B6A3F" stroke={INK} strokeWidth={SW} />
      {[860, 940, 1020, 1100].map((x) => (
        <line key={x} x1={x} y1={1505} x2={x} y2={1955} stroke="#7A4F2C" strokeWidth={5} />
      ))}
      <path d="M 820,1640 q 40,-40 80,0 q 40,40 80,0 q 40,-40 80,0 q 40,40 80,0" stroke="#F2C14E" strokeWidth={8} fill="none" />
      <rect x={770} y={1470} width={420} height={40} rx={8} fill="#7A4B2A" stroke={INK} strokeWidth={SW} />
      {/* bote de curtido */}
      <g transform="translate(1110,1470)">
        <rect x={-42} y={-120} width={84} height={120} rx={14} fill="#CFEAD6" stroke={INK} strokeWidth={5} opacity={0.95} />
        <rect x={-36} y={-88} width={72} height={84} rx={10} fill="#BFD98A" />
        {[[-20, -60, '#F08A24'], [10, -40, '#F08A24'], [-6, -20, '#E7F2B5'], [20, -74, '#E7F2B5']].map(([x, y, c], i) => (
          <rect key={i} x={x as number} y={y as number} width={14} height={6} rx={3} fill={c as string} />
        ))}
        <rect x={-46} y={-134} width={92} height={22} rx={6} fill="#E3DCC9" stroke={INK} strokeWidth={5} />
        <path d="M -30,-110 L -30,-20" stroke="#fff" strokeWidth={6} opacity={0.6} />
      </g>
      {/* salsa */}
      <g transform="translate(860,1470)">
        <path d="M -26,0 L -26,-90 Q -26,-104 -12,-110 L -6,-140 L 6,-140 L 12,-110 Q 26,-104 26,-90 L 26,0 Z" fill="#D7263D" stroke={INK} strokeWidth={5} />
        <rect x={-18} y={-70} width={36} height={30} fill="#FCE9B0" stroke={INK} strokeWidth={3} />
      </g>
      {/* lata de la caja + monedas */}
      <g transform="translate(985,1472)">
        <ellipse cx={0} cy={-6} rx={78} ry={18} fill="#2E5FA8" stroke={INK} strokeWidth={5} />
        <rect x={-78} y={-58} width={156} height={52} fill="#2E5FA8" stroke={INK} strokeWidth={5} />
        <ellipse cx={0} cy={-58} rx={78} ry={18} fill="#1d3d6e" stroke={INK} strokeWidth={5} />
        <path d="M -70,-34 L 70,-34" stroke="#F2C14E" strokeWidth={6} />
        {/* tapa abierta */}
        <ellipse cx={-96} cy={-40} rx={22} ry={60} fill="#2E5FA8" stroke={INK} strokeWidth={5} transform="rotate(-18 -96 -40)" />
        {Array.from({ length: coins }).map((_, i) => (
          <ellipse key={i} cx={118 + (i % 2) * 3} cy={-10 - i * 9} rx={22} ry={8} fill={i % 3 === 0 ? '#E0B94A' : '#D3D3CB'} stroke={INK} strokeWidth={4} />
        ))}
        <ellipse cx={0} cy={-60} rx={60} ry={10} fill="#D3D3CB" opacity={0.9} />
      </g>
    </g>
  );
};

const TableChairs: React.FC = () => (
  <g>
    {/* silla de plástico roja */}
    <g transform="translate(1990,1990)">
      <path d="M -60,-240 Q 0,-270 60,-240 L 54,-120 L -54,-120 Z" fill="#D7263D" stroke={INK} strokeWidth={SW} />
      <path d="M -40,-220 L 40,-220 M -40,-190 L 40,-190 M -40,-160 L 40,-160" stroke="#A11B2C" strokeWidth={8} />
      <path d="M -70,-120 L 70,-120 L 66,-96 L -66,-96 Z" fill="#E33A4F" stroke={INK} strokeWidth={SW} />
      <path d="M -60,-96 L -74,10 M 60,-96 L 74,10" stroke={INK} strokeWidth={22} strokeLinecap="round" />
      <path d="M -60,-96 L -74,10 M 60,-96 L 74,10" stroke="#D7263D" strokeWidth={10} strokeLinecap="round" />
    </g>
    {/* mesa con mantel floreado */}
    <g>
      <path d="M 1830,1980 L 1830,1800 M 2130,1980 L 2130,1800" stroke={INK} strokeWidth={24} />
      <path d="M 1830,1980 L 1830,1800 M 2130,1980 L 2130,1800" stroke="#7A4B2A" strokeWidth={12} />
      <path d="M 1790,1720 L 2200,1720 L 2200,1860 Q 2150,1840 2100,1862 Q 2040,1840 1990,1862 Q 1930,1840 1880,1862 Q 1830,1840 1790,1860 Z" fill="#F7F1E3" stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      {[[1840, 1770], [1930, 1800], [2020, 1765], [2110, 1810], [1880, 1835], [2060, 1835]].map(([x, y], i) => (
        <g key={i} transform={`translate(${x},${y})`}>
          {[0, 90, 180, 270].map((a) => (
            <circle key={a} cx={Math.cos((a * Math.PI) / 180) * 9} cy={Math.sin((a * Math.PI) / 180) * 9} r={8} fill={i % 2 ? '#E8665A' : '#1F5FBF'} />
          ))}
          <circle r={5} fill="#F2C14E" />
        </g>
      ))}
      {/* servilletero y botellita */}
      <rect x={1950} y={1660} width={70} height={60} rx={6} fill="#C0C7CF" stroke={INK} strokeWidth={5} />
      <path d="M 1962,1660 L 1966,1620 L 2004,1620 L 2008,1660" fill="#fff" stroke={INK} strokeWidth={4} />
    </g>
  </g>
);

// ---------------------------------------------------------------------------
const Dust: React.FC<SetLayerProps> = ({ t, s }) => {
  const knocks = s.events('knock');
  const q = tileQuad(...COUNTED_TILES[2]);
  const parts: React.ReactNode[] = [];
  knocks.forEach((k, ki) => {
    const d = t - k;
    if (d < 0 || d > 1.6) return;
    for (let i = 0; i < 14; i++) {
      const u = rand(i, ki + 1);
      const edge = quadPoint(q, u, i % 2 ? 0.05 : 0.95);
      const vx = (rand(i, ki + 9) - 0.5) * 260;
      const vy = -120 - rand(i, ki + 3) * 220;
      const x = edge[0] + vx * d;
      const y = edge[1] + vy * d + 160 * d * d;
      parts.push(
        <circle key={`${ki}-${i}`} cx={x} cy={y} r={10 + d * 30} fill="#d8c7a6" opacity={Math.max(0, 0.75 - d * 0.5)} />,
      );
    }
  });
  return <g>{parts}</g>;
};

/** Oscuridad (multiplicar) + luces emisivas por encima. */
const Lighting: React.FC<SetLayerProps> = ({ t, s }) => {
  const lights = s.num('lights', 1);
  const dark = (1 - lights) * 0.66;
  const ghost = s.num('ghost', 0);
  const tileGlow = s.num('tileGlow', 0);
  const flick = 1 + noise(t * 8, 2) * 0.05;
  const q = tileQuad(...COUNTED_TILES[2]);
  const tc = quadPoint(q, 0.5, 0.5);
  return (
    <g>
      <defs>
        <radialGradient id="bulbGlow">
          <stop offset="0" stopColor="#FFE9A8" stopOpacity={0.55} />
          <stop offset="1" stopColor="#FFE9A8" stopOpacity={0} />
        </radialGradient>
        <radialGradient id="ghostGlow">
          <stop offset="0" stopColor="#7CFFB2" stopOpacity={0.75} />
          <stop offset="1" stopColor="#7CFFB2" stopOpacity={0} />
        </radialGradient>
        <radialGradient id="emberGlow">
          <stop offset="0" stopColor="#FF8A2A" stopOpacity={0.5} />
          <stop offset="1" stopColor="#FF8A2A" stopOpacity={0} />
        </radialGradient>
        <linearGradient id="moonBeam" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#A9C4FF" stopOpacity={0.22} />
          <stop offset="1" stopColor="#A9C4FF" stopOpacity={0.02} />
        </linearGradient>
      </defs>
      {/* cálido general con la luz encendida */}
      <rect x={0} y={0} width={W} height={H} fill="#FFB14A" opacity={0.08 * lights} style={{ mixBlendMode: 'soft-light' }} />
      {dark > 0 && <rect x={0} y={0} width={W} height={H} fill="#1B2452" opacity={dark} style={{ mixBlendMode: 'multiply' }} />}
      {dark > 0 && <rect x={0} y={0} width={W} height={H} fill="#0a0f2a" opacity={dark * 0.12} />}
      {/* haz de luna desde la ventana */}
      {lights < 1 && (
        <polygon points={`1755,355 2055,355 1640,${H} 1020,${H}`} fill="url(#moonBeam)" opacity={1 - lights} style={{ mixBlendMode: 'screen' }} />
      )}
      {lights > 0 && <circle cx={760} cy={490} r={900 * flick} fill="url(#bulbGlow)" opacity={lights} style={{ mixBlendMode: 'screen' }} />}
      <ellipse cx={500} cy={1900} rx={420} ry={260} fill="url(#emberGlow)" opacity={s.num('embers', 1) * (0.4 + 0.6 * (1 - lights))} style={{ mixBlendMode: 'screen' }} />
      {ghost > 0 && (
        <circle cx={s.num('ghostX', PHONE.x)} cy={s.num('ghostY', PHONE.y)} r={(300 + Math.sin(t * 5) * 30) * (0.6 + ghost * 0.4)} fill="url(#ghostGlow)" opacity={ghost * 0.55} style={{ mixBlendMode: 'screen' }} />
      )}
      {tileGlow > 0 && (
        <>
          <ellipse cx={tc[0]} cy={tc[1]} rx={420} ry={240} fill="url(#ghostGlow)" opacity={tileGlow * (0.75 + 0.25 * Math.sin(t * 6))} style={{ mixBlendMode: 'screen' }} />
          <polygon points={poly(q)} fill="none" stroke="#B9FFD6" strokeWidth={6} opacity={tileGlow} />
        </>
      )}
    </g>
  );
};

const Emissive: React.FC<SetLayerProps> = (p) => (
  <g>
    <AltarFlames {...p} />
  </g>
);

export const PupuseriaInterior: SetModule = {
  id: 'pupuseria_interior',
  width: W,
  height: H,
  description: 'Interior de pupusería salvadoreña de noche (plancha, mostrador, teléfono rojo, baldosas).',
  stateKeys: ['lights', 'embers', 'steam', 'dirt', 'coins', 'phoneRing', 'receiverOn', 'receiverDangle', 'ghost', 'ghostX', 'ghostY', 'tileCount', 'tileGlow', 'tileCrack', 'knock', 'photoEyes', 'candles', 'cordX', 'cordY'],
  eventKeys: ['knock'],
  marks: { plancha: { x: 520, y: 1880 }, caja: { x: 930, y: 1880 }, apagador: { x: 1235, y: 1880 }, telefono: { x: 1300, y: 1880 }, baldosa: { x: 1540, y: 2120 } },
  cameras: { general: { x: 1100, y: 1500, zoom: 0.9 }, plancha: { x: 560, y: 1240, zoom: 1.45 }, telefono: { x: 1330, y: 1300, zoom: 1.6 }, baldosa: { x: 1540, y: 2120, zoom: 2.7 } },
  depthScale: (y) => 1 + (y - 1880) * 0.00055,
  layers: [
    { z: 0, render: BackWall },
    { z: 1, render: Floor },
    { z: 2, render: Phone },
    { z: 3, render: Bulb },
    { z: 5, render: DanglingReceiver },
    { z: 30, render: Counter },
    { z: 40, render: TableChairs },
    { z: 60, render: Dust },
    { z: 900, render: Lighting },
    { z: 910, render: Emissive },
  ],
};
