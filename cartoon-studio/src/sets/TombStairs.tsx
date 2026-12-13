/**
 * Set: la escalera de la tumba vista desde abajo, mirando hacia la boca iluminada
 * por la luna. Es el punto de vista de "lo que espera abajo": nunca se muestra.
 * Mundo de 1400 x 2600.
 *
 * Estado:
 *   moonLight 0..1        luz que entra por la boca de la tumba
 *   lampX, lampY          posición de la luz del farol (para la máscara de oscuridad)
 *   lamp 0..1             intensidad de la luz del farol
 *   lampFloor 0/1         el farol yace en el suelo en (floorX, floorY)
 *   flame 0..1            llama del farol del suelo (0 = apagado)
 *   shadow 0..1           avance de una sombra informe que cruza la pared
 *   wireX, wireY          extremo inferior del cable telefónico
 *   dust 0..1             polvo que cae
 *   tremor                evento: el techo tiembla y cae polvo
 */
import React from 'react';
import { clamp, impulse, noise, rand } from '../engine/anim';
import { INK, SW, poly, type SetLayerProps, type SetModule } from './common';

const W = 1400;
const H = 2600;
type P = [number, number];

const TOP_L: P = [500, 560];
const TOP_R: P = [900, 560];
const BOT_L: P = [-160, 2480];
const BOT_R: P = [1560, 2480];
const N = 13;

const stepY = (k: number) => 560 + (2480 - 560) * Math.pow(k, 1.55);
const edgeX = (y: number, side: 'L' | 'R') => {
  const k = (y - 560) / (2480 - 560);
  return side === 'L' ? TOP_L[0] + (BOT_L[0] - TOP_L[0]) * k : TOP_R[0] + (BOT_R[0] - TOP_R[0]) * k;
};

const Opening: React.FC<SetLayerProps> = ({ t, s, uid }) => {
  const m = s.num('moonLight', 1);
  return (
    <g>
      <rect x={0} y={0} width={W} height={H} fill="#020203" />
      <defs>
        <linearGradient id={`${uid}-msky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5a6670" />
          <stop offset="1" stopColor="#b9c2c4" />
        </linearGradient>
      </defs>
      {/* boca de la tumba: cielo nocturno con niebla */}
      <polygon points={poly([[470, 300], [930, 300], TOP_R, TOP_L])} fill={`url(#${uid}-msky)`} opacity={0.25 + 0.75 * m} />
      <circle cx={820} cy={330} r={46} fill="#eeeee2" opacity={m} />
      {/* rama y cruz recortadas contra el cielo */}
      <path d="M 470,330 Q 560,360 600,420 M 560,372 Q 580,330 620,320" stroke="#07090a" strokeWidth={12} fill="none" strokeLinecap="round" />
      <path d="M 690,560 L 690,440 M 660,470 L 720,470" stroke="#07090a" strokeWidth={16} />
      {Array.from({ length: 4 }).map((_, i) => (
        <ellipse key={i} cx={((i * 260 + t * 30) % 600) + 400} cy={520 - i * 40} rx={160} ry={16} fill="#dfe5e4" opacity={0.25 * m} />
      ))}
      {/* losa a un lado de la boca */}
      <polygon points={poly([[900, 300], [1080, 250], [1100, 290], [920, 340]])} fill="#5a5e58" stroke={INK} strokeWidth={SW} />
      <polygon points={poly([[420, 260], [980, 260], [930, 300], [470, 300]])} fill="#2a2d2a" stroke={INK} strokeWidth={SW} />
    </g>
  );
};

const Walls: React.FC<SetLayerProps> = ({ t, s }) => {
  const blocks: React.ReactNode[] = [];
  for (const side of ['L', 'R'] as const) {
    const sx = side === 'L' ? -1 : 1;
    // muro: desde el borde de la escalera hacia afuera
    const inner: P[] = [side === 'L' ? TOP_L : TOP_R, side === 'L' ? BOT_L : BOT_R];
    const wallTop = side === 'L' ? [[470, 300], [470, 0], [-400, 0], [-400, 2600]] : [[930, 300], [930, 0], [1800, 0], [1800, 2600]];
    blocks.push(
      <polygon key={`w${side}`} points={poly([[inner[0][0], inner[0][1]], ...(wallTop as P[]).slice(0, 1), ...(wallTop as P[]).slice(1), inner[1]])} fill="#1e211f" stroke={INK} strokeWidth={SW} />,
    );
    // hiladas de piedra en perspectiva
    for (let r = 0; r < 12; r++) {
      const k = r / 12;
      const y0 = 300 + k * 2300;
      const xIn = side === 'L' ? 470 + (BOT_L[0] - 470) * Math.pow(k, 1.2) : 930 + (BOT_R[0] - 930) * Math.pow(k, 1.2);
      const xOut = side === 'L' ? -400 : 1800;
      blocks.push(<line key={`r${side}${r}`} x1={xIn} y1={y0 + Math.pow(k, 2) * 300} x2={xOut} y2={y0 + Math.pow(k, 2) * 300 + 200 * k} stroke={INK} strokeWidth={5} opacity={0.8} />);
      for (let c = 0; c < 4; c++) {
        const u = (c + (r % 2) * 0.5) / 4;
        const x = xIn + (xOut - xIn) * u;
        blocks.push(<line key={`c${side}${r}${c}`} x1={x} y1={y0 + Math.pow(k, 2) * 300 + 200 * k * u} x2={x} y2={y0 + 180 + Math.pow(k, 2) * 360 + 200 * k * u} stroke={INK} strokeWidth={4} opacity={0.6} />);
      }
    }
    // nicho con un cráneo y salitre
    const nx = side === 'L' ? 170 : 1230;
    const ny = side === 'L' ? 1180 : 1500;
    blocks.push(
      <g key={`n${side}`} transform={`translate(${nx},${ny}) scale(${side === 'L' ? 1 : 1.2})`}>
        <path d="M -90,80 L -90,-40 Q 0,-120 90,-40 L 90,80 Z" fill="#070807" stroke={INK} strokeWidth={6} />
        <ellipse cx={0} cy={40} rx={34} ry={30} fill="#8c8a7e" stroke={INK} strokeWidth={5} />
        <circle cx={-12} cy={38} r={8} fill="#070807" />
        <circle cx={12} cy={38} r={8} fill="#070807" />
        <path d="M -14,66 L 14,66 L 14,76 L -14,76 Z" fill="#8c8a7e" stroke={INK} strokeWidth={3} />
      </g>,
    );
    void sx;
  }
  // raíces colgando del techo
  const roots = Array.from({ length: 9 }).map((_, i) => {
    const x = 380 + rand(i, 5) * 640;
    const len = 140 + rand(i, 6) * 260;
    const sw = Math.sin(t * 0.9 + i) * 8;
    return <path key={`root${i}`} d={`M ${x},300 q ${sw},${len / 2} ${sw * 2 - 10},${len}`} stroke="#0c0d0b" strokeWidth={8 + rand(i, 7) * 8} fill="none" strokeLinecap="round" />;
  });
  void s;
  return (
    <g>
      {blocks}
      {roots}
    </g>
  );
};

const Stairs: React.FC<SetLayerProps> = ({ s }) => {
  const m = s.num('moonLight', 1);
  const out: React.ReactNode[] = [];
  for (let i = 0; i < N; i++) {
    const y0 = stepY(i / N);
    const y1 = stepY((i + 1) / N);
    const rise = (y1 - y0) * 0.38;
    const a: P = [edgeX(y0, 'L'), y0];
    const b: P = [edgeX(y0, 'R'), y0];
    const c: P = [edgeX(y1, 'R'), y1];
    const d: P = [edgeX(y1, 'L'), y1];
    const lit = Math.max(0, 1 - i / 6) * m; // la luna ilumina los primeros peldaños
    out.push(
      <g key={i}>
        {/* huella */}
        <polygon points={poly([a, b, [c[0], y1 - rise], [d[0], y1 - rise]])} fill="#4f534d" stroke={INK} strokeWidth={5} />
        <polygon points={poly([a, b, [c[0], y1 - rise], [d[0], y1 - rise]])} fill="#c9d0cf" opacity={lit * 0.35} />
        {/* contrahuella */}
        <polygon points={poly([[d[0], y1 - rise], [c[0], y1 - rise], c, d])} fill="#272a27" stroke={INK} strokeWidth={5} />
        {i % 3 === 1 && <path d={`M ${(a[0] + b[0]) / 2 - 60},${y0 + 6} l 30,20 l 20,-6 l 40,18`} stroke={INK} strokeWidth={4} fill="none" />}
      </g>,
    );
  }
  return <g>{out}</g>;
};

/** Cable telefónico que baja por la escalera. */
const Wire: React.FC<SetLayerProps> = ({ s }) => {
  const wx = s.num('wireX', 620);
  const wy = s.num('wireY', 2400);
  return <path d={`M 600,560 Q ${(600 + wx) / 2 - 80},${(560 + wy) / 2 + 60} ${wx},${wy}`} stroke="#050505" strokeWidth={7} fill="none" />;
};

/** Farol tirado en el suelo, con llama que se apaga. */
const FloorLamp: React.FC<SetLayerProps> = ({ t, s }) => {
  if (s.num('lampFloor', 0) < 0.5) return null;
  const x = s.num('floorX', 900);
  const y = s.num('floorY', 2300);
  const f = clamp(s.num('flame', 1));
  const fl = f * (0.7 + 0.3 * noise(t * 9, 2));
  return (
    <g transform={`translate(${x},${y}) rotate(78)`}>
      <path d="M -40,0 L 40,0 L 34,-128 L -34,-128 Z" fill={f > 0.05 ? '#ffe2a0' : '#3a3a36'} stroke={INK} strokeWidth={7} opacity={0.4 + 0.6 * Math.max(fl, 0.2)} />
      {f > 0.05 && <path d={`M 0,-30 Q ${14 + noise(t * 12, 3) * 6},-60 0,${-80 - fl * 10} Q -14,-60 0,-30 Z`} fill="#ff9d2e" opacity={fl} />}
      {[-20, 0, 20].map((xx) => (
        <line key={xx} x1={xx} y1={0} x2={xx * 0.85} y2={-128} stroke={INK} strokeWidth={5} />
      ))}
      <rect x={-46} y={-4} width={92} height={22} rx={5} fill="#2b2925" stroke={INK} strokeWidth={6} />
      <rect x={-36} y={-146} width={72} height={20} rx={5} fill="#2b2925" stroke={INK} strokeWidth={6} />
    </g>
  );
};

/** Sombra informe que cruza la pared al fondo de la luz: sugiere, no muestra. */
const Shadow: React.FC<SetLayerProps> = ({ t, s, uid }) => {
  const k = s.num('shadow', 0);
  if (k <= 0) return null;
  const x = 1750 - k * 1900;
  const y = 1950 - k * 250;
  const wob = Math.sin(t * 2.3) * 20;
  return (
    <g opacity={0.82 * Math.min(1, k * 4) * (1 - Math.max(0, k - 0.85) / 0.15)}>
      <defs>
        <filter id={`${uid}-blur`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation={24} />
        </filter>
      </defs>
      <g filter={`url(#${uid}-blur)`} fill="#000">
        <ellipse cx={x} cy={y} rx={300} ry={520 + wob} />
        {Array.from({ length: 5 }).map((_, i) => (
          <path key={i} d={`M ${x - 200},${y - 300 + i * 140} q ${-300 - i * 40},${-80 + wob} ${-560 - i * 60},${40 + i * 30}`} stroke="#000" strokeWidth={46 - i * 6} fill="none" strokeLinecap="round" />
        ))}
      </g>
    </g>
  );
};

/** Oscuridad con un hueco de luz alrededor del farol y la boca de la tumba. */
const Darkness: React.FC<SetLayerProps> = ({ t, s, uid }) => {
  const lamp = s.num('lamp', 0);
  const lx = s.num('lampX', 700);
  const ly = s.num('lampY', 800);
  const floor = s.num('lampFloor', 0) > 0.5;
  const flame = clamp(s.num('flame', 1));
  const fx = s.num('floorX', 900);
  const fy = s.num('floorY', 2300);
  const fl = 0.85 + 0.15 * noise(t * 8, 1);
  const m = s.num('moonLight', 1);
  const tremors = s.events('tremor');
  let shake = 0;
  for (const e of tremors) shake += impulse(t, e, 1.2, 4);
  const dust = Math.min(1, s.num('dust', 0.3) + shake);
  return (
    <g>
      <defs>
        <radialGradient id={`${uid}-hole`}>
          <stop offset="0" stopColor="#000" />
          <stop offset="0.55" stopColor="#000" stopOpacity={0.6} />
          <stop offset="1" stopColor="#000" stopOpacity={0} />
        </radialGradient>
        <mask id={`${uid}-mask`} maskUnits="userSpaceOnUse" x={-400} y={-400} width={W + 800} height={H + 800}>
          <rect x={-400} y={-400} width={W + 800} height={H + 800} fill="#fff" />
          <ellipse cx={700} cy={500} rx={520} ry={700} fill={`url(#${uid}-hole)`} opacity={0.4 + 0.6 * m} />
          {lamp > 0 && <circle cx={lx} cy={ly} r={620 * lamp * fl} fill={`url(#${uid}-hole)`} />}
          {lamp > 0 && <circle cx={lx} cy={ly} r={560 * lamp * fl} fill={`url(#${uid}-warm)`} style={{ mixBlendMode: 'screen' }} />}
      {floor && flame > 0 && <circle cx={fx} cy={fy - 40} r={560 * flame * fl} fill={`url(#${uid}-hole)`} />}
        </mask>
        <radialGradient id={`${uid}-warm`}>
          <stop offset="0" stopColor="#ffbf6a" stopOpacity={0.55} />
          <stop offset="1" stopColor="#ffbf6a" stopOpacity={0} />
        </radialGradient>
      </defs>
      <rect x={-400} y={-400} width={W + 800} height={H + 800} fill="#010102" opacity={0.93} mask={`url(#${uid}-mask)`} />
      {lamp > 0 && <circle cx={lx} cy={ly} r={560 * lamp * fl} fill={`url(#${uid}-warm)`} style={{ mixBlendMode: 'screen' }} />}
      {floor && flame > 0 && <circle cx={fx} cy={fy - 40} r={480 * flame * fl} fill={`url(#${uid}-warm)`} style={{ mixBlendMode: 'screen' }} />}
      {/* rayos de luna */}
      <polygon points={poly([[480, 300], [930, 300], [1200, 2200], [300, 2200]])} fill="#cfd8d8" opacity={0.06 * m} style={{ mixBlendMode: 'screen' }} />
      {/* polvo en suspensión */}
      {Array.from({ length: 40 }).map((_, i) => {
        const x = 420 + rand(i, 11) * 560 + Math.sin(t * 0.8 + i) * 20;
        const y = ((rand(i, 12) * 1800 + t * (30 + rand(i, 13) * 60 + shake * 400)) % 1900) + 320;
        return <circle key={i} cx={x} cy={y} r={2 + rand(i, 14) * 3} fill="#d9dfdc" opacity={dust * 0.5} />;
      })}
    </g>
  );
};

export const TombStairs: SetModule = {
  id: 'tomb_stairs',
  width: W,
  height: H,
  description: 'Escalera de una cripta vista desde abajo, hacia la boca iluminada por la luna (punto de vista de lo que espera abajo).',
  stateKeys: ['moonLight', 'lamp', 'lampX', 'lampY', 'lampFloor', 'floorX', 'floorY', 'flame', 'shadow', 'wireX', 'wireY', 'dust', 'tremor'],
  eventKeys: ['tremor'],
  marks: { boca: { x: 700, y: 600 }, mitad: { x: 740, y: 1300 }, fondo: { x: 760, y: 2200 } },
  cameras: { desdeAbajo: { x: 700, y: 1300, zoom: 0.85 }, boca: { x: 700, y: 700, zoom: 1.3 }, fondo: { x: 900, y: 2150, zoom: 2.2 } },
  depthScale: (y) => 0.22 + ((y - 560) / (2480 - 560)) * 1.05,
  layers: [
    { z: 0, render: Opening },
    { z: 1, render: Walls },
    { z: 2, render: Stairs },
    { z: 3, render: Wire },
    { z: 4, render: FloorLamp },
    { z: 5, render: Shadow },
    { z: 50, render: Darkness },
  ],
};
