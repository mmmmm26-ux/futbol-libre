/** Objetos que los personajes pueden sostener. Coordenadas locales de la mano (muñeca en 0,0, mano hacia +y). */
import React from 'react';
import { INK } from './parts';
import { OBJECTS } from '../objects/registry';
import { NarrativeObject, lookFor, objectBox } from '../objects/NarrativeObject';
import { parseHeldObject } from '../objects/types';

export const PHONE_RED = '#C7323D';
export const PHONE_RED_DARK = '#8E1F2A';

/** Auricular de teléfono antiguo (también lo usa el set cuando cuelga del cable). */
export const Receiver: React.FC<{ glow?: number; color?: string; dark?: string }> = ({ glow = 0, color = PHONE_RED, dark = PHONE_RED_DARK }) => (
  <g>
    {glow > 0 && <ellipse cx={0} cy={0} rx={120} ry={60} fill="#7CFFB2" opacity={glow * 0.35} />}
    <path
      d="M -95,-18 C -100,-46 -60,-52 -52,-26 L 52,-26 C 60,-52 100,-46 95,-18 L 88,22 C 84,44 52,44 48,22 L 44,6 L -44,6 L -48,22 C -52,44 -84,44 -88,22 Z"
      fill={color}
      stroke={INK}
      strokeWidth={6}
      strokeLinejoin="round"
    />
    <path d="M -50,-20 L 50,-20" stroke={dark} strokeWidth={8} strokeLinecap="round" />
    <ellipse cx={-68} cy={30} rx={18} ry={8} fill={dark} />
    <ellipse cx={68} cy={30} rx={18} ry={8} fill={dark} />
    <path d="M -40,-32 Q 0,-40 40,-32" stroke={color === PHONE_RED ? '#ff8f8f' : '#77736c'} strokeWidth={5} fill="none" strokeLinecap="round" />
  </g>
);

export const PropInHand: React.FC<{ prop: string; side: 1 | -1; handRot?: number }> = ({ prop: raw, handRot = 0 }) => {
  // Objeto narrativo por datos: "obj:<id>[@estado][?vars]". Se sostiene por su borde superior.
  const held = parseHeldObject(raw);
  if (held) {
    const def = OBJECTS[held.id];
    if (!def) return null;
    const box = objectBox(def, lookFor(def, held.state, held.vars));
    const k = def.holdScale ?? 150 / Math.max(box.x1 - box.x0, box.y1 - box.y0);
    return (
      <g transform={`rotate(${-handRot * 0.6 + (lookFor(def, held.state).holdRot ?? 0)}) translate(0,${lookFor(def, held.state).grip === 'center' ? -((box.y0 + box.y1) / 2) * k : -box.y0 * k + 6}) scale(${k})`}>
        <NarrativeObject def={def} state={held.state} t={0} uid={`hand-${def.id}`} vars={held.vars} />
      </g>
    );
  }
  const [prop, arg] = raw.split('@');
  switch (prop) {
    case 'rag':
      return (
        <g transform="translate(0,34)">
          <path d="M -30,-6 C -10,-14 20,-12 34,-4 C 40,30 30,62 40,96 C 10,104 -20,100 -40,92 C -30,60 -40,28 -30,-6 Z" fill="#7FB7D9" stroke={INK} strokeWidth={6} strokeLinejoin="round" />
          <path d="M -32,30 L 34,30 M -34,62 L 36,62 M -4,-8 L -8,96 M 18,-8 L 18,98" stroke="#E9F4FB" strokeWidth={6} />
        </g>
      );
    case 'receiver':
      return (
        <g transform={arg ?? 'translate(20,15) rotate(-35)'}>
          <Receiver />
        </g>
      );
    case 'handset':
      return (
        <g transform={arg ?? 'translate(10,-30) rotate(100) scale(0.9)'}>
          <Receiver color="#24221f" dark="#0e0d0c" />
        </g>
      );
    case 'lantern':
      // el farol cuelga siempre vertical: compensa el giro de la mano
      return (
        <g transform={`rotate(${-handRot})`}>
          <Lantern flame={arg !== 'off'} />
        </g>
      );
    case 'spool':
      return (
        <g transform={`rotate(${-handRot}) translate(0,40)`}>
          <rect x={-60} y={-12} width={120} height={70} rx={10} fill="#6b4a2c" stroke={INK} strokeWidth={6} />
          {[0, 1, 2, 3, 4].map((i) => (
            <line key={i} x1={-56} y1={-2 + i * 12} x2={56} y2={-2 + i * 12} stroke="#2a2420" strokeWidth={5} />
          ))}
          <ellipse cx={-62} cy={22} rx={14} ry={46} fill="#8a6440" stroke={INK} strokeWidth={6} />
          <ellipse cx={62} cy={22} rx={14} ry={46} fill="#8a6440" stroke={INK} strokeWidth={6} />
        </g>
      );
    case 'coin':
      return (
        <g transform="translate(-4,56)">
          <ellipse rx={20} ry={20} fill="#D8D8D0" stroke={INK} strokeWidth={5} />
          <ellipse rx={11} ry={11} fill="none" stroke="#A8A8A0" strokeWidth={3} />
        </g>
      );
    case 'spatula':
      return (
        <g transform="translate(0,30)">
          <rect x={-60} y={-10} width={90} height={20} rx={8} fill="#6B3E22" stroke={INK} strokeWidth={5} />
          <path d="M 30,-8 L 60,-4 L 120,-30 L 130,24 L 60,8 L 30,8 Z" fill="#B9C2C9" stroke={INK} strokeWidth={5} strokeLinejoin="round" />
        </g>
      );
    default:
      return null;
  }
};

/** Farol de queroseno de 1920 colgando de la mano, con halo de luz cálida. */
export const Lantern: React.FC<{ flame?: boolean; t?: number }> = ({ flame = true }) => (
  <g transform="translate(0,30)">
    {flame && (
      <>
        <circle cx={0} cy={110} r={520} fill="url(#lanternHalo)" style={{ mixBlendMode: 'screen' }} />
        <defs>
          <radialGradient id="lanternHalo">
            <stop offset="0" stopColor="#ffd78a" stopOpacity={0.55} />
            <stop offset="0.35" stopColor="#ffb25a" stopOpacity={0.18} />
            <stop offset="1" stopColor="#ffb25a" stopOpacity={0} />
          </radialGradient>
        </defs>
      </>
    )}
    <path d="M -30,0 Q 0,-34 30,0" fill="none" stroke={INK} strokeWidth={6} />
    <rect x={-34} y={0} width={68} height={22} rx={6} fill="#3d3a35" stroke={INK} strokeWidth={6} />
    <path d="M -40,22 L 40,22 L 34,150 L -34,150 Z" fill={flame ? '#ffe7a8' : '#4a4a44'} stroke={INK} strokeWidth={6} />
    {flame && <path d="M 0,60 Q 18,96 0,120 Q -18,96 0,60 Z" fill="#ff9d2e" stroke={INK} strokeWidth={3} />}
    {[-20, 0, 20].map((x) => (
      <line key={x} x1={x} y1={22} x2={x * 0.85} y2={150} stroke={INK} strokeWidth={5} />
    ))}
    <rect x={-46} y={150} width={92} height={24} rx={6} fill="#3d3a35" stroke={INK} strokeWidth={6} />
  </g>
);

/** Nombres de objetos disponibles para "hold" (el validador los usa). Formato: "nombre" o "nombre@transform". */
export const PROP_NAMES = ['rag', 'receiver', 'handset', 'lantern', 'spool', 'coin', 'spatula'] as const;
