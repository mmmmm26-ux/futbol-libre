/** Objetos que los personajes pueden sostener. Coordenadas locales de la mano (muñeca en 0,0, mano hacia +y). */
import React from 'react';
import { INK } from './parts';

export const PHONE_RED = '#C7323D';
export const PHONE_RED_DARK = '#8E1F2A';

/** Auricular de teléfono antiguo (también lo usa el set cuando cuelga del cable). */
export const Receiver: React.FC<{ glow?: number }> = ({ glow = 0 }) => (
  <g>
    {glow > 0 && <ellipse cx={0} cy={0} rx={120} ry={60} fill="#7CFFB2" opacity={glow * 0.35} />}
    <path
      d="M -95,-18 C -100,-46 -60,-52 -52,-26 L 52,-26 C 60,-52 100,-46 95,-18 L 88,22 C 84,44 52,44 48,22 L 44,6 L -44,6 L -48,22 C -52,44 -84,44 -88,22 Z"
      fill={PHONE_RED}
      stroke={INK}
      strokeWidth={6}
      strokeLinejoin="round"
    />
    <path d="M -50,-20 L 50,-20" stroke={PHONE_RED_DARK} strokeWidth={8} strokeLinecap="round" />
    <ellipse cx={-68} cy={30} rx={18} ry={8} fill={PHONE_RED_DARK} />
    <ellipse cx={68} cy={30} rx={18} ry={8} fill={PHONE_RED_DARK} />
    <path d="M -40,-32 Q 0,-40 40,-32" stroke="#ff8f8f" strokeWidth={5} fill="none" strokeLinecap="round" />
  </g>
);

export const PropInHand: React.FC<{ prop: string; side: 1 | -1 }> = ({ prop: raw }) => {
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
