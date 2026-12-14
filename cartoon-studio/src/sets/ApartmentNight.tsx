/**
 * Set: apartamento pequeño de un cuarto piso, de madrugada.
 * Mundo de 2200 x 2600. Pared del fondo hasta y=1720; piso de madera hasta abajo.
 * De izquierda a derecha: puerta de entrada (mirilla, cadena, rendija de luz),
 * ventana con lluvia y ciudad, sofá, mesita con reloj digital y lámpara,
 * puerta del dormitorio (se abre hacia la oscuridad) y refrigeradora con nota.
 *
 * Estado:
 *   lights 0..1        luz general (0 = solo la noche)
 *   lamp 0..1          lámpara de la mesita (cálida)
 *   flicker 0..1       parpadeo de la lámpara
 *   clock "3:17"       hora del reloj digital (texto)
 *   doorGap 0..1       luz del pasillo bajo la puerta de entrada
 *   feet 0..1          sombras de dos pies en esa rendija
 *   knock              evento: la puerta tiembla con un golpe
 *   chain 0/1          cadena puesta
 *   bedroom 0..1       apertura de la puerta del dormitorio
 *   eyes 0..1          dos ojos pálidos en la oscuridad del dormitorio
 *   note 0..1          nota adhesiva en la refrigeradora
 *   rain 0..1          lluvia en la ventana
 *   lightning          evento: relámpago en la ventana
 */
import React from 'react';
import { clamp, impulse, noise, rand } from '../engine/anim';
import { INK, SW, poly, type SetLayerProps, type SetModule } from './common';

const W = 2200;
const H = 2600;
const WALL = 1720;
const DOOR = { x: 180, y: 600, w: 460, h: WALL - 600 };
const PEEP = { x: 410, y: 1030 };
const BED = { x: 1630, y: 700, w: 280, h: WALL - 700 };
const FRIDGE = { x: 1960, y: 640, w: 300 };
const NOTE = { x: 2060, y: 800 };

const doorShake = (t: number, s: SetLayerProps['s']) => {
  let k = 0;
  for (const e of s.events('knock')) k += impulse(t, e, 9, 46);
  return k;
};

const Wall: React.FC<SetLayerProps> = ({ t, s, uid }) => {
  const rain = s.num('rain', 1);
  const flashes = s.events('lightning');
  let flash = 0;
  for (const e of flashes) flash = Math.max(flash, clamp(1 - (t - e) / 0.35) * (t >= e ? 1 : 0));
  return (
    <g>
      <rect x={0} y={0} width={W} height={WALL} fill="#2d3546" />
      {/* papel tapiz de rayas tenues */}
      {Array.from({ length: 28 }).map((_, i) => (
        <rect key={i} x={i * 80} y={0} width={34} height={WALL} fill="#333c4f" />
      ))}
      {/* moldura del techo */}
      <rect x={0} y={0} width={W} height={70} fill="#222837" stroke={INK} strokeWidth={SW} />
      {/* ventana */}
      <defs>
        <linearGradient id={`${uid}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0c1424" />
          <stop offset="1" stopColor="#24324a" />
        </linearGradient>
        <clipPath id={`${uid}-win`}>
          <rect x={840} y={500} width={440} height={640} />
        </clipPath>
      </defs>
      <rect x={810} y={470} width={500} height={700} fill="#1b2130" stroke={INK} strokeWidth={SW} />
      <g clipPath={`url(#${uid}-win)`}>
        <rect x={840} y={500} width={440} height={640} fill={`url(#${uid}-sky)`} />
        <rect x={840} y={500} width={440} height={640} fill="#dfe8ff" opacity={flash * 0.8} />
        {/* edificios de enfrente con ventanas encendidas */}
        {[
          [850, 760, 150],
          [1010, 690, 130],
          [1150, 800, 140],
        ].map(([x, y, w], i) => (
          <g key={i}>
            <rect x={x} y={y} width={w} height={600} fill="#121927" stroke={INK} strokeWidth={5} />
            {Array.from({ length: 12 }).map((_, j) => {
              const on = rand(i * 13 + j, 3) > 0.62;
              return on ? <rect key={j} x={x + 18 + (j % 3) * 40} y={y + 30 + Math.floor(j / 3) * 70} width={22} height={34} fill="#e7c77a" opacity={0.7} /> : null;
            })}
          </g>
        ))}
        {/* lluvia */}
        {rain > 0 &&
          Array.from({ length: 60 }).map((_, i) => {
            const x = 840 + rand(i, 5) * 460;
            const y = ((rand(i, 6) * 700 + t * (900 + rand(i, 7) * 300)) % 720) + 480;
            return <line key={i} x1={x} y1={y} x2={x - 8} y2={y + 34} stroke="#9fb4d6" strokeWidth={2.5} opacity={0.5 * rain} />;
          })}
        {/* gotas en el vidrio */}
        {Array.from({ length: 14 }).map((_, i) => (
          <circle key={i} cx={860 + rand(i, 8) * 400} cy={520 + ((rand(i, 9) * 600 + t * 20 * rand(i, 10)) % 600)} r={5 + rand(i, 11) * 6} fill="#bcd0ee" opacity={0.35 * rain} />
        ))}
      </g>
      {/* marco y cruz de la ventana */}
      <path d="M 1060,500 L 1060,1140 M 840,820 L 1280,820" stroke="#1b2130" strokeWidth={18} />
      <rect x={840} y={500} width={440} height={640} fill="none" stroke={INK} strokeWidth={SW} />
      <rect x={790} y={1160} width={540} height={34} fill="#3a4357" stroke={INK} strokeWidth={SW} />
      {/* cortina a medio correr */}
      <path d={`M 800,470 C 820,700 ${790 + Math.sin(t * 0.7) * 6},950 830,1200 L 760,1200 C 740,900 760,700 740,470 Z`} fill="#5b3c47" stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      <path d={`M 1320,470 C 1300,700 ${1330 + Math.sin(t * 0.6) * 6},950 1290,1200 L 1370,1200 C 1390,900 1370,700 1390,470 Z`} fill="#5b3c47" stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      <rect x={720} y={450} width={700} height={24} rx={8} fill="#1d1a1a" stroke={INK} strokeWidth={5} />
      {/* cuadro torcido */}
      <g transform="translate(1480,700) rotate(4)">
        <rect x={-90} y={-70} width={180} height={140} fill="#6b5a3a" stroke={INK} strokeWidth={SW} />
        <rect x={-70} y={-50} width={140} height={100} fill="#8fa2a6" />
        <path d="M -70,30 L -20,-10 L 10,20 L 40,-20 L 70,30 Z" fill="#4f6a5a" stroke={INK} strokeWidth={4} />
      </g>
      {/* zócalo */}
      <rect x={0} y={WALL - 40} width={W} height={40} fill="#1c212d" stroke={INK} strokeWidth={SW} />
    </g>
  );
};

const FrontDoor: React.FC<SetLayerProps> = ({ t, s }) => {
  const shake = doorShake(t, s);
  const gap = s.num('doorGap', 1);
  const feet = s.num('feet', 0);
  const chain = s.num('chain', 1);
  const { x, y, w, h } = DOOR;
  return (
    <g>
      {/* marco */}
      <rect x={x - 40} y={y - 40} width={w + 80} height={h + 40} fill="#1e2330" stroke={INK} strokeWidth={SW} />
      <g transform={`translate(${shake * 6},0)`}>
        <rect x={x} y={y} width={w} height={h} fill="#5a3b2c" stroke={INK} strokeWidth={SW} />
        <rect x={x + 50} y={y + 70} width={w - 100} height={360} fill="#4b3024" stroke={INK} strokeWidth={5} />
        <rect x={x + 50} y={y + 520} width={w - 100} height={480} fill="#4b3024" stroke={INK} strokeWidth={5} />
        <path d={`M ${x + 14},${y + 10} L ${x + 14},${y + h - 10}`} stroke="#71503d" strokeWidth={10} />
        {/* número del apartamento */}
        <text x={x + w / 2} y={y + 60} textAnchor="middle" fontFamily="Oswald, sans-serif" fontSize={44} fill="#c8b27a" stroke={INK} strokeWidth={2}>
          4B
        </text>
        {/* mirilla */}
        <circle cx={PEEP.x} cy={PEEP.y} r={22} fill="#b8a46a" stroke={INK} strokeWidth={6} />
        <circle cx={PEEP.x} cy={PEEP.y} r={9} fill={gap > 0.3 ? '#f3e2a0' : '#141414'} />
        {/* manija y cerrojo */}
        <circle cx={x + w - 70} cy={y + 640} r={30} fill="#c9b37a" stroke={INK} strokeWidth={6} />
        <rect x={x + w - 82} y={y + 520} width={28} height={50} rx={6} fill="#c9b37a" stroke={INK} strokeWidth={5} />
        {/* cadena */}
        {chain > 0.5 && (
          <g>
            <rect x={x + w - 110} y={y + 470} width={60} height={20} fill="#9a9a94" stroke={INK} strokeWidth={4} />
            <path d={`M ${x + w + 30},${y + 470} Q ${x + w - 30},${y + 540 + shake * 20} ${x + w - 100},${y + 480}`} stroke="#b9b9b2" strokeWidth={9} fill="none" strokeDasharray="12 6" />
          </g>
        )}
      </g>
      {/* rendija de luz del pasillo y sombras de pies */}
      <rect x={x + 6} y={WALL - 14} width={w - 12} height={14} fill="#f2cf7c" opacity={gap} />
      {feet > 0 && (
        <g opacity={feet}>
          <rect x={x + 130} y={WALL - 14} width={70} height={14} fill="#120d0a" />
          <rect x={x + 250} y={WALL - 14} width={70} height={14} fill="#120d0a" />
        </g>
      )}
      {/* abanico de luz sobre el piso */}
      <polygon points={poly([[x + 6, WALL], [x + w - 6, WALL], [x + w + 140, WALL + 260], [x - 140, WALL + 260]])} fill="#f2cf7c" opacity={gap * 0.2} />
    </g>
  );
};

const Furniture: React.FC<SetLayerProps> = ({ t, s }) => {
  const clock = s.str('clock', '3:17');
  const lamp = s.num('lamp', 0.6);
  const fl = 1 - s.num('flicker', 0) * (noise(t * 18, 4) > 0.2 ? 1 : 0.2);
  const colon = Math.floor(t * 2) % 2 === 0;
  const lampOn = lamp * fl;
  return (
    <g>
      {/* alfombra */}
      <ellipse cx={1080} cy={2050} rx={520} ry={120} fill="#4b3a46" stroke={INK} strokeWidth={SW} />
      <ellipse cx={1080} cy={2050} rx={430} ry={90} fill="none" stroke="#6b5260" strokeWidth={8} />
      {/* sofá */}
      <path d="M 760,1500 Q 760,1430 830,1430 L 1310,1430 Q 1380,1430 1380,1500 L 1380,1760 L 760,1760 Z" fill="#3f5a5e" stroke={INK} strokeWidth={SW} />
      <rect x={800} y={1560} width={540} height={110} rx={20} fill="#4d6c70" stroke={INK} strokeWidth={SW} />
      <rect x={730} y={1530} width={90} height={240} rx={30} fill="#3a5357" stroke={INK} strokeWidth={SW} />
      <rect x={1320} y={1530} width={90} height={240} rx={30} fill="#3a5357" stroke={INK} strokeWidth={SW} />
      {/* cobija arrugada */}
      <path d="M 880,1560 C 960,1520 1060,1600 1130,1550 C 1200,1520 1250,1600 1260,1680 L 1220,1780 C 1100,1760 980,1800 900,1760 Z" fill="#8a6f9a" stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      <path d="M 940,1620 Q 1010,1650 1080,1610 M 1000,1720 Q 1100,1700 1180,1730" stroke="#6b5379" strokeWidth={8} fill="none" />
      <rect x={780} y={1760} width={24} height={40} fill={INK} />
      <rect x={1340} y={1760} width={24} height={40} fill={INK} />
      {/* mesita */}
      <rect x={1420} y={1480} width={170} height={30} fill="#5d4433" stroke={INK} strokeWidth={SW} />
      <rect x={1440} y={1510} width={130} height={250} fill="#4d382a" stroke={INK} strokeWidth={SW} />
      <circle cx={1505} cy={1600} r={9} fill="#c9b37a" stroke={INK} strokeWidth={3} />
      {/* reloj digital */}
      <rect x={1430} y={1400} width={110} height={78} rx={12} fill="#141414" stroke={INK} strokeWidth={SW} />
      <text x={1485} y={1456} textAnchor="middle" fontFamily="Oswald, sans-serif" fontWeight={700} fontSize={46} fill="#ff3b3b" style={{ letterSpacing: 2 }}>
        {colon ? clock : clock.replace(':', ' ')}
      </text>
      <rect x={1430} y={1400} width={110} height={78} rx={12} fill="#ff3b3b" opacity={0.08} />
      {/* lámpara */}
      <path d="M 1560,1480 L 1560,1300" stroke={INK} strokeWidth={10} />
      <ellipse cx={1560} cy={1478} rx={34} ry={10} fill="#2a2a2a" stroke={INK} strokeWidth={5} />
      <path d="M 1500,1300 L 1620,1300 L 1590,1210 L 1530,1210 Z" fill={lampOn > 0.1 ? '#f0d59a' : '#8a7a5a'} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      {/* puerta del dormitorio (marco) */}
      <rect x={BED.x - 36} y={BED.y - 36} width={BED.w + 72} height={BED.h + 36} fill="#1e2330" stroke={INK} strokeWidth={SW} />
    </g>
  );
};

const Bedroom: React.FC<SetLayerProps> = ({ t, s }) => {
  const open = clamp(s.num('bedroom', 0.12));
  const eyes = s.num('eyes', 0);
  const { x, y, w, h } = BED;
  // la hoja gira hacia dentro: se ve como un trapecio que se estrecha
  const leafW = w * (1 - open * 0.82);
  const blink = noise(t * 0.7, 21) > 0.85 ? 0.1 : 1;
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} fill="#050507" />
      {eyes > 0 && (
        <g opacity={eyes} transform={`translate(${x + w * 0.74},${y + 380})`}>
          <ellipse cx={-26} cy={0} rx={13} ry={9 * blink} fill="#e8ecef" />
          <ellipse cx={26} cy={0} rx={13} ry={9 * blink} fill="#e8ecef" />
          <circle cx={-26} cy={1} r={3} fill="#050507" />
          <circle cx={26} cy={1} r={3} fill="#050507" />
        </g>
      )}
      <polygon
        points={poly([
          [x, y],
          [x + leafW, y + open * 40],
          [x + leafW, y + h - open * 40],
          [x, y + h],
        ])}
        fill="#4a4e5c"
        stroke={INK}
        strokeWidth={SW}
        strokeLinejoin="round"
      />
      <circle cx={x + leafW - 34} cy={y + 560} r={18} fill="#a9a389" stroke={INK} strokeWidth={5} />
    </g>
  );
};

const Fridge: React.FC<SetLayerProps> = ({ t, s }) => {
  const note = s.num('note', 0);
  const { x, y, w } = FRIDGE;
  const hum = Math.sin(t * 50) * 0.6;
  return (
    <g>
      <rect x={x} y={y} width={w} height={WALL + 30 - y} rx={26} fill="#c9ccc4" stroke={INK} strokeWidth={SW} />
      <path d={`M ${x},${y + 330} L ${x + w},${y + 330}`} stroke={INK} strokeWidth={SW} />
      <rect x={x + 26} y={y + 120} width={20} height={150} rx={8} fill="#8e918a" stroke={INK} strokeWidth={4} />
      <rect x={x + 26} y={y + 390} width={20} height={220} rx={8} fill="#8e918a" stroke={INK} strokeWidth={4} />
      <rect x={x} y={y} width={60} height={WALL + 30 - y} rx={26} fill="#a7aaa2" opacity={0.6} />
      {/* imanes y dibujo infantil viejo */}
      <circle cx={x + 120} cy={y + 80} r={16} fill="#d34b4b" stroke={INK} strokeWidth={4} />
      <rect x={x + 170} y={y + 470} width={110} height={130} fill="#efe9d8" stroke={INK} strokeWidth={4} transform={`rotate(-6 ${x + 220} ${y + 530})`} />
      <circle cx={x + 225} cy={y + 525} r={24} fill="none" stroke="#3a6ea8" strokeWidth={5} />
      <circle cx={x + 230} cy={y + 462} r={12} fill="#3aa86a" stroke={INK} strokeWidth={4} />
      {/* nota adhesiva con su letra */}
      {note > 0 && (
        <g opacity={note} transform={`translate(${NOTE.x},${NOTE.y + hum}) rotate(-4)`}>
          <rect x={-78} y={-70} width={156} height={150} fill="#f3e27a" stroke={INK} strokeWidth={5} />
          <rect x={-78} y={-70} width={156} height={26} fill="#e6d160" />
          <text x={0} y={-6} textAnchor="middle" fontFamily="'Special Elite', monospace" fontSize={26} fill="#1b1b6a">
            NO LE
          </text>
          <text x={0} y={24} textAnchor="middle" fontFamily="'Special Elite', monospace" fontSize={26} fill="#1b1b6a">
            ABRAS.
          </text>
          <text x={0} y={56} textAnchor="middle" fontFamily="'Special Elite', monospace" fontSize={17} fill="#8a1b1b">
            YA ESTÁ ADENTRO
          </text>
        </g>
      )}
    </g>
  );
};

const Floor: React.FC<SetLayerProps> = () => (
  <g>
    <rect x={0} y={WALL} width={W} height={H - WALL} fill="#4a3426" />
    {Array.from({ length: 14 }).map((_, i) => {
      const y = WALL + Math.pow(i / 14, 1.6) * (H - WALL);
      return <line key={i} x1={0} y1={y} x2={W} y2={y} stroke="#2f2018" strokeWidth={4} />;
    })}
    {Array.from({ length: 18 }).map((_, i) => {
      const xt = -200 + i * 150;
      const xb = 1100 + (xt - 1100) * 1.9;
      return <line key={`v${i}`} x1={xt} y1={WALL} x2={xb} y2={H} stroke="#3a281d" strokeWidth={3} />;
    })}
  </g>
);

const Light: React.FC<SetLayerProps> = ({ t, s, uid }) => {
  const lights = s.num('lights', 0);
  const lamp = s.num('lamp', 0.6);
  const fl = 1 - s.num('flicker', 0) * (noise(t * 18, 4) > 0.2 ? 1 : 0.2);
  const lampOn = lamp * fl;
  const gap = s.num('doorGap', 1);
  const flashes = s.events('lightning');
  let flash = 0;
  for (const e of flashes) flash = Math.max(flash, clamp(1 - (t - e) / 0.35) * (t >= e ? 1 : 0));
  return (
    <g>
      <defs>
        <radialGradient id={`${uid}-hole`}>
          <stop offset="0" stopColor="#000" />
          <stop offset="0.5" stopColor="#000" stopOpacity={0.6} />
          <stop offset="1" stopColor="#000" stopOpacity={0} />
        </radialGradient>
        <radialGradient id={`${uid}-warm`}>
          <stop offset="0" stopColor="#ffc777" stopOpacity={0.5} />
          <stop offset="1" stopColor="#ffc777" stopOpacity={0} />
        </radialGradient>
        <mask id={`${uid}-m`} maskUnits="userSpaceOnUse" x={-600} y={-600} width={W + 1200} height={H + 1200}>
          <rect x={-600} y={-600} width={W + 1200} height={H + 1200} fill="#fff" />
          {lampOn > 0.02 && <circle cx={1560} cy={1320} r={760 * lampOn} fill={`url(#${uid}-hole)`} />}
          <ellipse cx={1060} cy={1500} rx={520} ry={900} fill={`url(#${uid}-hole)`} opacity={0.55} />
          {gap > 0 && <ellipse cx={410} cy={WALL + 40} rx={460} ry={220} fill={`url(#${uid}-hole)`} opacity={gap * 0.85} />}
        </mask>
      </defs>
      <rect x={-600} y={-600} width={W + 1200} height={H + 1200} fill="#05070d" opacity={(0.74 - lights * 0.64) * (1 - flash * 0.6)} mask={`url(#${uid}-m)`} />
      {lampOn > 0.02 && <circle cx={1560} cy={1320} r={640 * lampOn} fill={`url(#${uid}-warm)`} style={{ mixBlendMode: 'screen' }} />}
      {/* haz frío de la ventana */}
      <polygon points={poly([[840, 1140], [1280, 1140], [1500, 2500], [700, 2500]])} fill="#8fa6d6" opacity={0.07 + flash * 0.25} style={{ mixBlendMode: 'screen' }} />
    </g>
  );
};

export const ApartmentNight: SetModule = {
  id: 'apartment_night',
  width: W,
  height: H,
  description: 'Apartamento pequeño de madrugada: puerta con mirilla y rendija de luz, ventana con lluvia, sofá, reloj digital, dormitorio oscuro y refrigeradora con nota.',
  stateKeys: ['lights', 'lamp', 'flicker', 'clock', 'doorGap', 'feet', 'knock', 'chain', 'bedroom', 'eyes', 'note', 'rain', 'lightning'],
  eventKeys: ['knock', 'lightning'],
  marks: {
    sofa: { x: 1080, y: 1900 },
    centro: { x: 1100, y: 2050 },
    puerta: { x: 560, y: 1880 },
    contraPuerta: { x: 470, y: 1830 },
    dormitorio: { x: 1500, y: 1930 },
    refri: { x: 2080, y: 1920 },
  },
  cameras: {
    general: { x: 1100, y: 1350, zoom: 0.78 },
    puerta: { x: 410, y: 1180, zoom: 1.35 },
    mirilla: { x: PEEP.x, y: PEEP.y, zoom: 5.5 },
    rendija: { x: 410, y: WALL - 70, zoom: 4.2 },
    reloj: { x: 1485, y: 1440, zoom: 6 },
    ventana: { x: 1060, y: 820, zoom: 2.2 },
    dormitorio: { x: 1720, y: 1150, zoom: 1.6 },
    ojos: { x: BED.x + BED.w * 0.74, y: BED.y + 420, zoom: 4.6 },
    nota: { x: NOTE.x, y: NOTE.y + 70, zoom: 6 },
    refri: { x: 1950, y: 1250, zoom: 1.35 },
  },
  depthScale: (y) => 1 + (y - 1900) * 0.0006,
  layers: [
    { z: 0, render: Wall },
    { z: 1, render: Floor },
    { z: 2, render: FrontDoor },
    { z: 3, render: Furniture },
    { z: 4, render: Bedroom },
    { z: 5, render: Fridge },
    { z: 60, render: Light },
  ],
};
