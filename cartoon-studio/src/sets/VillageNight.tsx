/**
 * Set: pueblo de Morazán de noche. Mundo vertical de 1300 x 3500 para paneos
 * desde la luna hasta la calle empedrada frente a la pupusería.
 * Estado: windowLight 0..1, lampFlicker 0..1
 */
import React from 'react';
import { noise, rand } from '../engine/anim';
import { INK, Pine, SW, TileRoof, type SetLayerProps, type SetModule } from './common';

const W = 1300;
const H = 3500;

const Sky: React.FC<SetLayerProps> = ({ t }) => (
  <g>
    <defs>
      <linearGradient id="vsky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#070d26" />
        <stop offset="0.55" stopColor="#1a2156" />
        <stop offset="1" stopColor="#4a2f66" />
      </linearGradient>
      <radialGradient id="moonhalo">
        <stop offset="0" stopColor="#FFF6C8" stopOpacity={0.45} />
        <stop offset="1" stopColor="#FFF6C8" stopOpacity={0} />
      </radialGradient>
    </defs>
    <rect x={0} y={0} width={W} height={2300} fill="url(#vsky)" />
    {Array.from({ length: 90 }).map((_, i) => {
      const x = rand(i, 1) * W;
      const y = rand(i, 2) * 1900;
      const tw = 0.4 + 0.6 * Math.abs(Math.sin(t * (1 + rand(i, 3) * 3) + i));
      const r = 2 + rand(i, 4) * 3.5;
      return i % 9 === 0 ? (
        <path key={i} d={`M ${x},${y - r * 3} L ${x + r * 0.8},${y} L ${x},${y + r * 3} L ${x - r * 0.8},${y} Z M ${x - r * 3},${y} L ${x},${y + r * 0.8} L ${x + r * 3},${y} L ${x},${y - r * 0.8} Z`} fill="#FFF8DC" opacity={tw} />
      ) : (
        <circle key={i} cx={x} cy={y} r={r} fill="#FFF8DC" opacity={tw} />
      );
    })}
    <circle cx={840} cy={640} r={420} fill="url(#moonhalo)" />
    <circle cx={840} cy={640} r={170} fill="#FBF3CF" stroke={INK} strokeWidth={SW} />
    <circle cx={790} cy={590} r={34} fill="#E9DFB2" />
    <circle cx={900} cy={700} r={24} fill="#E9DFB2" />
    <circle cx={880} cy={570} r={14} fill="#E9DFB2" />
    <path d="M 700,700 Q 760,790 860,800" stroke="#E9DFB2" strokeWidth={14} fill="none" strokeLinecap="round" />
  </g>
);

const Clouds: React.FC<SetLayerProps> = ({ t }) => (
  <g>
    {[
      { y: 520, s: 1.2, sp: 14, o: 0 },
      { y: 900, s: 0.9, sp: 22, o: 600 },
      { y: 1250, s: 1.4, sp: 10, o: 300 },
    ].map((c, i) => {
      const x = ((c.o + t * c.sp) % (W + 700)) - 400;
      return (
        <g key={i} transform={`translate(${x},${c.y}) scale(${c.s})`} opacity={0.92}>
          <path d="M 0,40 Q -10,0 40,-6 Q 60,-50 120,-30 Q 170,-60 210,-10 Q 260,-4 250,40 Z" fill="#3a3a74" stroke={INK} strokeWidth={6} />
          <path d="M 30,30 Q 90,16 150,28" stroke="#5a5aa0" strokeWidth={8} fill="none" strokeLinecap="round" />
        </g>
      );
    })}
  </g>
);

const Mountains: React.FC<SetLayerProps> = ({ t }) => (
  <g>
    <path d="M 0,1700 L 120,1500 L 260,1580 L 420,1380 L 600,1560 L 780,1420 L 980,1600 L 1140,1470 L 1300,1560 L 1300,2400 L 0,2400 Z" fill="#2b2f63" stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
    <path d="M 0,1880 Q 200,1700 420,1800 Q 640,1660 880,1800 Q 1100,1700 1300,1820 L 1300,2400 L 0,2400 Z" fill="#1f2a4a" stroke={INK} strokeWidth={SW} />
    {Array.from({ length: 26 }).map((_, i) => {
      const x = (i / 25) * W + rand(i, 7) * 30;
      const y = 1830 + Math.sin(i * 1.3) * 40 + rand(i, 8) * 40;
      return <Pine key={i} x={x} y={y} s={0.7 + rand(i, 9) * 0.5} color="#142036" />;
    })}
    {/* iglesia colonial en la loma */}
    <g transform="translate(300,1760)">
      <rect x={-90} y={-150} width={180} height={150} fill="#EDE6D6" stroke={INK} strokeWidth={6} />
      <path d="M -100,-150 L 0,-230 L 100,-150 Z" fill="#D9CFB8" stroke={INK} strokeWidth={6} strokeLinejoin="round" />
      <rect x={70} y={-300} width={70} height={300} fill="#EDE6D6" stroke={INK} strokeWidth={6} />
      <path d="M 64,-300 L 105,-360 L 146,-300 Z" fill="#B9502F" stroke={INK} strokeWidth={6} strokeLinejoin="round" />
      <rect x={92} y={-270} width={26} height={40} rx={13} fill="#FFD36B" stroke={INK} strokeWidth={4} opacity={0.8 + 0.2 * Math.sin(t * 2)} />
      <path d="M 105,-360 L 105,-400 M 92,-386 L 118,-386" stroke={INK} strokeWidth={6} />
      <path d="M -24,0 L -24,-70 Q 0,-100 24,-70 L 24,0 Z" fill="#5b3a24" stroke={INK} strokeWidth={5} />
      <circle cx={0} cy={-120} r={14} fill="#FFD36B" stroke={INK} strokeWidth={4} />
    </g>
    {/* luces lejanas del pueblo */}
    {Array.from({ length: 12 }).map((_, i) => (
      <rect key={i} x={480 + rand(i, 11) * 780} y={1880 + rand(i, 12) * 160} width={10} height={10} fill="#FFD36B" opacity={0.5 + 0.5 * Math.sin(t * 1.5 + i * 2)} />
    ))}
  </g>
);

const Street: React.FC<SetLayerProps> = ({ t, s }) => {
  const win = s.num('windowLight', 1);
  const flick = noise(t * 6, 3) > 0.75 ? 0.4 : 1;
  return (
    <g>
      {/* calle empedrada */}
      <rect x={0} y={3050} width={W} height={H - 3050} fill="#3a3550" stroke={INK} strokeWidth={SW} />
      {Array.from({ length: 70 }).map((_, i) => {
        const row = Math.floor(i / 10);
        const x = (i % 10) * 140 + (row % 2) * 70 - 30;
        const y = 3090 + row * 60;
        return <ellipse key={i} cx={x} cy={y} rx={58} ry={22} fill={rand(i, 4) > 0.5 ? '#4c4668' : '#443e5e'} stroke={INK} strokeWidth={4} />;
      })}
      {/* casa vecina izquierda */}
      <rect x={-40} y={2560} width={260} height={490} fill="#d6cbb6" stroke={INK} strokeWidth={SW} />
      <rect x={-40} y={2880} width={260} height={170} fill="#5E8C61" stroke={INK} strokeWidth={5} />
      <TileRoof x={-60} y={2470} w={300} h={110} rows={3} />
      <rect x={60} y={2700} width={100} height={130} fill="#1b1730" stroke={INK} strokeWidth={6} />
      {/* PUPUSERÍA */}
      <rect x={240} y={2520} width={1000} height={530} fill="#F3E4C4" stroke={INK} strokeWidth={SW} />
      <rect x={240} y={2880} width={1000} height={170} fill="#2FA39B" stroke={INK} strokeWidth={5} />
      <path d="M 240,2880 L 1240,2880" stroke="#1F7C76" strokeWidth={14} />
      <TileRoof x={200} y={2380} w={1100} h={160} rows={4} />
      <rect x={200} y={2530} width={1100} height={26} fill="#5a3a24" stroke={INK} strokeWidth={5} />
      {/* rótulo pintado a mano */}
      <g transform="translate(740,2630)">
        <rect x={-330} y={-66} width={660} height={132} rx={18} fill="#1F5FBF" stroke={INK} strokeWidth={SW} />
        <rect x={-316} y={-52} width={632} height={104} rx={12} fill="none" stroke="#fff" strokeWidth={5} />
        <text x={0} y={-6} textAnchor="middle" fontFamily="Luckiest Guy" fontSize={54} fill="#FFFFFF" letterSpacing={2}>
          PUPUSERÍA
        </text>
        <text x={0} y={42} textAnchor="middle" fontFamily="Luckiest Guy" fontSize={44} fill="#F2C14E" letterSpacing={3}>
          DOÑA TERE
        </text>
        <ellipse cx={-270} cy={0} rx={36} ry={24} fill="#E9B872" stroke={INK} strokeWidth={4} />
        <ellipse cx={270} cy={0} rx={36} ry={24} fill="#E9B872" stroke={INK} strokeWidth={4} />
      </g>
      {/* ventana iluminada con barrotes */}
      <rect x={300} y={2730} width={250} height={240} fill="#6B4226" stroke={INK} strokeWidth={SW} />
      <rect x={320} y={2750} width={210} height={200} fill={win > 0.5 ? '#FFD36B' : '#1b1730'} />
      {win > 0.5 && (
        <g>
          {/* silueta de Doña Tere limpiando dentro */}
          <g transform={`translate(${430 + Math.sin(t * 10) * 10},2950)`}>
            <circle cx={0} cy={-150} r={40} fill="#6b4a22" />
            <circle cx={-8} cy={-196} r={22} fill="#6b4a22" />
            <path d="M -60,0 Q -60,-110 0,-110 Q 60,-110 60,0 Z" fill="#6b4a22" />
          </g>
        </g>
      )}
      {[350, 400, 450, 500].map((x) => (
        <rect key={x} x={x - 5} y={2750} width={10} height={200} fill="#2b2b2b" />
      ))}
      {/* puerta */}
      <rect x={700} y={2740} width={220} height={310} fill="#7A3E1F" stroke={INK} strokeWidth={SW} />
      <rect x={720} y={2760} width={80} height={130} fill="#8E4E2A" stroke={INK} strokeWidth={4} />
      <rect x={820} y={2760} width={80} height={130} fill="#8E4E2A" stroke={INK} strokeWidth={4} />
      <rect x={720} y={2910} width={80} height={120} fill="#8E4E2A" stroke={INK} strokeWidth={4} />
      <rect x={820} y={2910} width={80} height={120} fill="#8E4E2A" stroke={INK} strokeWidth={4} />
      <circle cx={900} cy={2900} r={10} fill="#F2B33D" stroke={INK} strokeWidth={3} />
      <rect x={700} y={2740} width={220} height={310} fill="#FFD36B" opacity={win > 0.5 ? 0.12 : 0} />
      {/* pizarrita "CERRADO" girando */}
      <g transform={`translate(810,2700) rotate(${Math.sin(t * 1.4) * 5})`}>
        <line x1={-40} y1={-30} x2={0} y2={-60} stroke={INK} strokeWidth={4} />
        <line x1={40} y1={-30} x2={0} y2={-60} stroke={INK} strokeWidth={4} />
        <rect x={-70} y={-30} width={140} height={50} rx={6} fill="#D7263D" stroke={INK} strokeWidth={5} />
        <text x={0} y={6} textAnchor="middle" fontFamily="Luckiest Guy" fontSize={30} fill="#fff">
          CERRADO
        </text>
      </g>
      {/* banderitas azul y blanco */}
      {Array.from({ length: 12 }).map((_, i) => {
        const x = 260 + i * 82;
        const y = 2560 + Math.sin((i / 11) * Math.PI) * 50;
        return (
          <path key={i} d={`M ${x},${y} L ${x + 60},${y} L ${x + 30 + Math.sin(t * 2 + i) * 6},${y + 50} Z`} fill={i % 2 ? '#fff' : '#1F5FBF'} stroke={INK} strokeWidth={4} />
        );
      })}
      {/* maceta y planta */}
      <g transform="translate(1100,3050)">
        <path d="M -60,0 L -50,-90 L 50,-90 L 60,0 Z" fill="#B9502F" stroke={INK} strokeWidth={5} />
        {[-50, -20, 10, 40].map((x, i) => (
          <path key={i} d={`M ${x / 2},-90 Q ${x},-200 ${x * 1.6},${-230 + Math.sin(t * 2 + i) * 6}`} stroke="#3D8B46" strokeWidth={22} fill="none" strokeLinecap="round" />
        ))}
      </g>
      {/* perro dormido */}
      <g transform="translate(560,3080)">
        <ellipse cx={0} cy={0} rx={110} ry={46 + Math.sin(t * 2.2) * 4} fill="#C99A62" stroke={INK} strokeWidth={6} />
        <ellipse cx={-90} cy={-14} rx={50} ry={40} fill="#C99A62" stroke={INK} strokeWidth={6} />
        <path d={`M -120,-46 Q -136,${-80 + Math.max(0, Math.sin(t * 0.8) * 20)} -104,-50 Z`} fill="#8E6A3E" stroke={INK} strokeWidth={5} />
        <path d="M -110,-14 q 10,6 20,0" stroke={INK} strokeWidth={4} fill="none" />
        <circle cx={-134} cy={-4} r={8} fill={INK} />
        <path d="M 100,-10 Q 150,-30 140,20" stroke="#C99A62" strokeWidth={18} fill="none" strokeLinecap="round" />
        <text x={-60} y={-80 - ((t * 20) % 40)} fontFamily="Luckiest Guy" fontSize={30} fill="#fff" opacity={0.7}>
          z
        </text>
      </g>
    </g>
  );
};

const Foreground: React.FC<SetLayerProps> = ({ t }) => {
  const lampOn = noise(t * 5, 2) > -0.85 ? 1 : 0.3;
  return (
    <g>
      {/* poste de luz y cables */}
      <path d="M -20,2350 Q 600,2450 1320,2300" stroke={INK} strokeWidth={5} fill="none" />
      <path d="M -20,2390 Q 600,2500 1320,2350" stroke={INK} strokeWidth={5} fill="none" />
      <rect x={1180} y={2150} width={40} height={1000} fill="#5a3a24" stroke={INK} strokeWidth={6} />
      <rect x={1110} y={2250} width={180} height={22} fill="#5a3a24" stroke={INK} strokeWidth={5} />
      <path d="M 1200,2300 Q 1120,2300 1110,2350" stroke={INK} strokeWidth={8} fill="none" />
      <path d="M 1070,2350 L 1150,2350 L 1130,2380 L 1090,2380 Z" fill="#555" stroke={INK} strokeWidth={5} />
      <ellipse cx={1110} cy={2390} rx={26} ry={14} fill={lampOn > 0.5 ? '#FFE08A' : '#8a7a4a'} stroke={INK} strokeWidth={4} />
      <polygon points="1090,2395 1130,2395 1260,3060 960,3060" fill="#FFD36B" opacity={0.12 * lampOn} />
      {/* polillas */}
      {[0, 1, 2].map((i) => (
        <circle key={i} cx={1110 + Math.sin(t * (5 + i) + i) * 40} cy={2400 + Math.cos(t * (4 + i)) * 30} r={4} fill="#fff" opacity={lampOn} />
      ))}
      {/* maquilishuat con flores rosadas */}
      <g transform="translate(70,3060)">
        <path d="M 0,0 L 10,-420 M 10,-300 L -60,-430 M 10,-360 L 90,-470" stroke={INK} strokeWidth={36} strokeLinecap="round" />
        <path d="M 0,0 L 10,-420 M 10,-300 L -60,-430 M 10,-360 L 90,-470" stroke="#6B4226" strokeWidth={22} strokeLinecap="round" />
        {Array.from({ length: 16 }).map((_, i) => (
          <circle key={i} cx={-140 + rand(i, 31) * 300} cy={-460 - rand(i, 32) * 220} r={60 + rand(i, 33) * 30} fill={i % 3 ? '#E58FB4' : '#F2B6CF'} stroke={INK} strokeWidth={5} />
        ))}
      </g>
      {/* pétalos que caen */}
      {Array.from({ length: 8 }).map((_, i) => {
        const ph = (t * 0.15 + rand(i, 41)) % 1;
        return (
          <ellipse key={i} cx={60 + rand(i, 42) * 500 + Math.sin(t * 2 + i) * 30} cy={2650 + ph * 450} rx={9} ry={5} fill="#F2B6CF" stroke={INK} strokeWidth={2} transform={`rotate(${t * 90 + i * 40} ${60 + rand(i, 42) * 500} ${2650 + ph * 450})`} />
        );
      })}
      {/* luciérnagas */}
      {Array.from({ length: 10 }).map((_, i) => (
        <circle key={`f${i}`} cx={200 + rand(i, 51) * 900 + Math.sin(t + i) * 30} cy={2900 + rand(i, 52) * 300 + Math.cos(t * 1.3 + i) * 20} r={5} fill="#E8FF8A" opacity={0.3 + 0.7 * Math.abs(Math.sin(t * 2 + i))} />
      ))}
      <rect x={0} y={0} width={W} height={H} fill="#1B2452" opacity={0.18} style={{ mixBlendMode: 'multiply' }} />
    </g>
  );
};

export const VillageNight: SetModule = {
  id: 'village_night',
  width: W,
  height: H,
  description: 'Pueblo de Morazán de noche: cielo estrellado, luna, iglesia, calle empedrada y fachada de la pupusería.',
  stateKeys: ['windowLight'],
  eventKeys: [],
  marks: { calle: { x: 650, y: 3200 } },
  cameras: { cielo: { x: 650, y: 960, zoom: 1.0 }, fachada: { x: 650, y: 2700, zoom: 1.0 }, ventana: { x: 430, y: 2840, zoom: 2.6 } },
  layers: [
    { z: 0, render: Sky },
    { z: 1, render: Clouds },
    { z: 2, render: Mountains },
    { z: 3, render: Street },
    { z: 50, render: Foreground },
  ],
};
