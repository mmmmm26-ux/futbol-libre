/**
 * Persona contemporánea — rig paramétrico de estilo cartoon cinematográfico
 * (contorno negro grueso, color plano, una sola sombra por pieza).
 *
 * Usa las mismas articulaciones, constantes de altura y acciones que el caballero
 * de 1920, así que los encuadres automáticos y toda acción de actions.ts funcionan.
 * Del mismo `makeModernPerson` salen personajes distintos cambiando el `look`
 * (pelo, ropa, piel, edad) y su doble inquietante (`uncanny: true`): misma cara,
 * pero sin brillo en los ojos, pupilas mínimas, piel apagada y sonrisa fija.
 */
import React from 'react';
import { noise } from '../engine/anim';
import type { CharacterRenderProps } from './DonaTere';
import { Eye, Hand, INK, Limb, LimbFill, Mouth, fk2 } from './parts';
import { PropInHand } from './props';

export interface ModernLook {
  skin: string;
  skinShade: string;
  hair: string;
  hairShade: string;
  hairStyle: 'long' | 'bob' | 'short' | 'bun';
  top: string;
  topShade: string;
  /** sweater: suéter holgado; hoodie: sudadera con capucha caída; shirt: camisa. */
  topStyle: 'sweater' | 'hoodie' | 'shirt';
  pants: string;
  pantsShade: string;
  shoes: 'slippers' | 'sneakers';
  shoeColor: string;
  iris: string;
  lip: string;
  lashes: boolean;
  /** 0..1 rasgos de edad (arrugas, ojeras). */
  age: number;
  /** Doble inquietante: mirada muerta, sonrisa fija, no parpadea. */
  uncanny?: boolean;
}

const SH_Y = -880;
const SH_X = 112;
const HIP_Y = -520;
const HIP_X = 50;
const UPPER = 150;
const FORE = 140;
const THIGH = 250;
const SHIN = 236;
const NECK = -930;
const HEAD_Y = -1062;

/** Mezcla un color hex hacia gris (para la piel apagada del doble). */
function desaturate(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const l = 0.3 * r + 0.59 * g + 0.11 * b;
  const mix = (c: number) => Math.round(c + (l * 0.92 - c) * k);
  return `#${[mix(r), mix(g), mix(b)].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

export function makeModernPerson(look: ModernLook): React.FC<CharacterRenderProps> {
  const L: ModernLook = look.uncanny
    ? { ...look, skin: desaturate(look.skin, 0.45), skinShade: desaturate(look.skinShade, 0.45), lip: desaturate(look.lip, 0.6) }
    : look;

  const Comp: React.FC<CharacterRenderProps> = ({ id, pose, face: rawFace, mouth, hold, t }) => {
    const face = L.uncanny
      ? {
          ...rawFace,
          lidR: Math.max(rawFace.lidR, 1.08),
          lidL: Math.max(rawFace.lidL, 1.08),
          pupilScale: Math.min(rawFace.pupilScale, 0.34),
          mood: 1,
          browAngleR: -4,
          browAngleL: -4,
          blush: 0,
          sweat: 0,
        }
      : rawFace;
    const tr = pose.tremble;
    const jit = (seed: number, amp: number) => (tr > 0 ? noise(t * 22, seed) * amp * tr : 0);

    // --- piernas: pantalón de pijama o jean + calzado ---
    const leg = (side: 1 | -1) => {
      const hip = side === 1 ? pose.hipR : pose.hipL;
      const knee = side === 1 ? pose.kneeR : pose.kneeL;
      const hx = side * HIP_X;
      const r1 = (hip * Math.PI) / 180;
      const r2 = ((hip - knee) * Math.PI) / 180;
      const K: [number, number] = [hx + Math.sin(r1) * THIGH, HIP_Y + Math.cos(r1) * THIGH];
      const A: [number, number] = [K[0] + Math.sin(r2) * SHIN, K[1] + Math.cos(r2) * SHIN];
      return (
        <g key={side}>
          <Limb pts={[[hx, HIP_Y], K, A]} w={70} color={L.pants} />
          <LimbFill pts={[K, A]} w={18} color={L.pantsShade} />
          <g transform={`translate(${A[0]},${A[1]}) rotate(${-(hip - knee) * 0.5})`}>
            {L.shoes === 'slippers' ? (
              <path d="M -34,-10 L 24,-12 C 62,-10 76,6 72,22 L -38,22 Z" fill={L.shoeColor} stroke={INK} strokeWidth={6} strokeLinejoin="round" />
            ) : (
              <>
                <path d="M -32,-16 L 22,-16 C 64,-10 80,6 76,22 L -36,22 Z" fill={L.shoeColor} stroke={INK} strokeWidth={6} strokeLinejoin="round" />
                <path d="M -36,14 L 76,14" stroke="#f2f0ea" strokeWidth={8} />
              </>
            )}
          </g>
        </g>
      );
    };

    // --- brazos con manga ---
    const arm = (side: 1 | -1) => {
      const sh = side === 1 ? pose.shoulderR : pose.shoulderL;
      const el = side === 1 ? pose.elbowR : pose.elbowL;
      const wr = side === 1 ? pose.wristR : pose.wristL;
      const shape = side === 1 ? pose.handR : pose.handL;
      const S: [number, number] = [side * SH_X, SH_Y];
      const { mid: E, end: W, endAngle } = fk2(S, sh + jit(side * 3, 6), el + jit(side * 5, 8), UPPER, FORE, side);
      const prop = side === 1 ? hold.R : hold.L;
      const cuff: [number, number] = [E[0] + (W[0] - E[0]) * 0.82, E[1] + (W[1] - E[1]) * 0.82];
      return (
        <g key={side}>
          <Limb pts={[S, E, cuff]} w={72} color={L.top} />
          <LimbFill pts={[E, cuff]} w={20} color={L.topShade} />
          <Limb pts={[cuff, W]} w={34} color={L.skin} outline={5} />
          <g transform={`translate(${W[0]},${W[1]}) scale(${side * 0.84},0.84) rotate(${side * (endAngle + wr)})`}>
            <Hand shape={prop ? 'grip' : shape} skin={L.skin} shade={L.skinShade} propBehind={prop ? <PropInHand prop={prop} side={side} handRot={side * (endAngle + wr)} /> : undefined} />
          </g>
        </g>
      );
    };

    // --- cabeza ---
    const turn = pose.headTurn + jit(11, 0.03);
    const up = pose.headUp;
    const fx = turn * 24;
    const fy = -up * 12;
    const lookX = face.pupilX + turn * 0.3;
    const eyeY = HEAD_Y - 4 + fy;
    const headTf = `rotate(${pose.headTilt + jit(13, 2.5)} 0 ${NECK}) translate(${jit(17, 3)},0)`;
    const faceD = `M -88,${HEAD_Y - 40} C -92,${HEAD_Y - 124} -54,${HEAD_Y - 150} 0,${HEAD_Y - 150} C 54,${HEAD_Y - 150} 92,${HEAD_Y - 124} 88,${HEAD_Y - 40} C 86,${HEAD_Y + 26} 66,${HEAD_Y + 74} 32,${HEAD_Y + 98} C 14,${HEAD_Y + 110} -14,${HEAD_Y + 110} -32,${HEAD_Y + 98} C -66,${HEAD_Y + 74} -86,${HEAD_Y + 26} -88,${HEAD_Y - 40} Z`;
    // sombra simple: una franja en el lado opuesto a la luz
    const shadowD = `M -88,${HEAD_Y - 40} C -92,${HEAD_Y - 124} -54,${HEAD_Y - 150} -20,${HEAD_Y - 150} C -52,${HEAD_Y - 90} ${-46 + fx},${HEAD_Y + 20} ${-18 + fx},${HEAD_Y + 108} C -24,${HEAD_Y + 106} -28,${HEAD_Y + 102} -32,${HEAD_Y + 98} C -66,${HEAD_Y + 74} -86,${HEAD_Y + 26} -88,${HEAD_Y - 40} Z`;

    const hairBack = (() => {
      if (L.hairStyle === 'long')
        return `M -104,${HEAD_Y - 60} C -120,${HEAD_Y - 170} 120,${HEAD_Y - 170} 104,${HEAD_Y - 60} C 120,${HEAD_Y + 60} 150,${SH_Y + 80} 140,${SH_Y + 190} C 90,${SH_Y + 214} 40,${SH_Y + 200} 0,${SH_Y + 206} C -40,${SH_Y + 200} -90,${SH_Y + 214} -140,${SH_Y + 190} C -150,${SH_Y + 80} -120,${HEAD_Y + 60} -104,${HEAD_Y - 60} Z`;
      if (L.hairStyle === 'bob')
        return `M -106,${HEAD_Y - 60} C -122,${HEAD_Y - 170} 122,${HEAD_Y - 170} 106,${HEAD_Y - 60} C 116,${HEAD_Y + 20} 122,${HEAD_Y + 80} 110,${HEAD_Y + 112} C 60,${HEAD_Y + 124} -60,${HEAD_Y + 124} -110,${HEAD_Y + 112} C -122,${HEAD_Y + 80} -116,${HEAD_Y + 20} -106,${HEAD_Y - 60} Z`;
      return null;
    })();

    const headBack = hairBack ? (
      <g transform={headTf}>
        <path d={hairBack} fill={L.hair} stroke={INK} strokeWidth={8} strokeLinejoin="round" />
        <path d={`M 40,${HEAD_Y + 10} C 70,${HEAD_Y + 80} 90,${SH_Y + 60} 80,${SH_Y + 150}`} stroke={L.hairShade} strokeWidth={14} fill="none" strokeLinecap="round" opacity={L.hairStyle === 'long' ? 1 : 0} />
      </g>
    ) : null;

    const bangs = (() => {
      switch (L.hairStyle) {
        case 'long':
        case 'bob':
          // raya al lado, mechón que cae sobre la frente
          return `M -96,${HEAD_Y - 30} C -104,${HEAD_Y - 130} -50,${HEAD_Y - 162} 10,${HEAD_Y - 158} C 70,${HEAD_Y - 156} 104,${HEAD_Y - 118} 96,${HEAD_Y - 30} C 88,${HEAD_Y - 80} 70,${HEAD_Y - 100} 40,${HEAD_Y - 108} C 10,${HEAD_Y - 80} -30,${HEAD_Y - 66} -70,${HEAD_Y - 70} C -84,${HEAD_Y - 60} -90,${HEAD_Y - 44} -96,${HEAD_Y - 30} Z`;
        case 'bun':
          return `M -94,${HEAD_Y - 40} C -100,${HEAD_Y - 130} -50,${HEAD_Y - 160} 0,${HEAD_Y - 160} C 50,${HEAD_Y - 160} 100,${HEAD_Y - 130} 94,${HEAD_Y - 40} C 80,${HEAD_Y - 100} 40,${HEAD_Y - 118} 0,${HEAD_Y - 118} C -40,${HEAD_Y - 118} -80,${HEAD_Y - 100} -94,${HEAD_Y - 40} Z`;
        default:
          return `M -94,${HEAD_Y - 40} C -100,${HEAD_Y - 130} -50,${HEAD_Y - 164} 0,${HEAD_Y - 164} C 50,${HEAD_Y - 164} 100,${HEAD_Y - 130} 94,${HEAD_Y - 40} C 86,${HEAD_Y - 84} 60,${HEAD_Y - 104} 30,${HEAD_Y - 100} C 10,${HEAD_Y - 112} -30,${HEAD_Y - 110} -50,${HEAD_Y - 96} C -76,${HEAD_Y - 90} -88,${HEAD_Y - 64} -94,${HEAD_Y - 40} Z`;
      }
    })();

    const head = (
      <g transform={headTf}>
        <Limb pts={[[0, NECK + 30], [0, NECK - 50]]} w={62} color={L.skinShade} />
        {[1, -1].map((s) => (
          <ellipse key={s} cx={s * (86 - s * turn * 14)} cy={HEAD_Y - 4} rx={16} ry={26} fill={s < 0 ? L.skinShade : L.skin} stroke={INK} strokeWidth={6} />
        ))}
        <path d={faceD} fill={L.skin} stroke={INK} strokeWidth={8} strokeLinejoin="round" />
        <path d={shadowD} fill={L.skinShade} opacity={0.75} />
        {face.pale > 0 && <path d={faceD} fill="#b9c8cf" opacity={face.pale * 0.45} />}
        {face.blush > 0 && !L.uncanny && (
          <g opacity={face.blush * 0.35}>
            <ellipse cx={50 + fx} cy={HEAD_Y + 36} rx={20} ry={11} fill="#e07a6a" />
            <ellipse cx={-50 + fx} cy={HEAD_Y + 36} rx={20} ry={11} fill="#e07a6a" />
          </g>
        )}
        {/* ojeras: cansancio, edad o el doble */}
        {(L.age > 0.2 || L.uncanny) && (
          <path d={`M ${20 + fx},${eyeY + 30} q 20,10 40,-2 M ${-20 + fx},${eyeY + 30} q -20,10 -40,-2`} stroke={L.uncanny ? '#3b3640' : INK} strokeWidth={L.uncanny ? 6 : 3} fill="none" opacity={L.uncanny ? 0.7 : 0.5} />
        )}
        <Eye id={`${id}-r`} cx={38 + fx} cy={eyeY} rx={25} ry={23} lid={face.lidR} lower={face.lowerLid} px={lookX} py={face.pupilY - up * 0.3} pupilScale={face.pupilScale * 0.78} skin={L.skin} iris={L.iris} side={1} glint={!L.uncanny} />
        <Eye id={`${id}-l`} cx={-38 + fx} cy={eyeY} rx={25} ry={23} lid={face.lidL} lower={face.lowerLid} px={lookX} py={face.pupilY - up * 0.3} pupilScale={face.pupilScale * 0.78} skin={L.skinShade} iris={L.iris} side={-1} glint={!L.uncanny} />
        {/* cejas finas y curvas */}
        {[1, -1].map((s) => {
          const raise = s === 1 ? face.browR : face.browL;
          const ang = s === 1 ? face.browAngleR : face.browAngleL;
          const lid = s === 1 ? face.lidR : face.lidL;
          const by = eyeY - 38 - raise * 16 - Math.max(0, lid - 1) * 22;
          return (
            <g key={s} transform={`translate(${s * 40 + fx},${by}) rotate(${s * ang})`}>
              <path d="M -24,6 Q 0,-8 26,2" fill="none" stroke={L.hair} strokeWidth={9} strokeLinecap="round" />
            </g>
          );
        })}
        {/* nariz pequeña */}
        <path d={`M ${2 + fx * 1.2},${eyeY + 22} C ${10 + fx * 1.3},${eyeY + 40} ${14 + fx * 1.3},${eyeY + 50} ${4 + fx * 1.2},${eyeY + 54} C ${-2 + fx},${eyeY + 56} ${-8 + fx},${eyeY + 54} ${-10 + fx},${eyeY + 50}`} fill="none" stroke={INK} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
        {/* boca */}
        <g transform={`translate(${fx},${HEAD_Y + 70 + fy * 0.6}) scale(${L.uncanny ? 0.86 : 0.66},0.66)`}>
          <Mouth m={L.uncanny && mouth.top + mouth.bot < 3 ? { ...mouth, w: 44 } : mouth} mood={face.mood} id={id} lip={L.lip} />
        </g>
        {L.age > 0.5 && <path d={`M ${-36 + fx},${HEAD_Y - 96} q 36,-8 72,0`} stroke={INK} strokeWidth={3} fill="none" opacity={0.5} />}
        {/* pelo delantero */}
        <path d={bangs} fill={L.hair} stroke={INK} strokeWidth={7} strokeLinejoin="round" />
        <path d={`M ${-60},${HEAD_Y - 120} Q -20,${HEAD_Y - 146} 30,${HEAD_Y - 140}`} stroke={L.hairShade} strokeWidth={10} fill="none" strokeLinecap="round" />
        {L.hairStyle === 'bun' && <circle cx={0} cy={HEAD_Y - 186} r={50} fill={L.hair} stroke={INK} strokeWidth={7} />}
        {face.sweat > 0.25 && (
          <path d={`M ${70 + fx},${HEAD_Y - 50 + ((t * 60) % 80)} q 10,16 0,22 q -10,-6 0,-22 z`} fill="#cfe3ea" stroke={INK} strokeWidth={3} opacity={face.sweat} />
        )}
      </g>
    );

    // --- torso ---
    const hemSwing = (pose.hipR + pose.hipL) * 0.8;
    const loose = L.topStyle === 'shirt' ? 0 : 22;
    const topD = `M -118,${SH_Y - 12} C ${-140 - loose},${SH_Y + 110} ${-132 - loose},${HIP_Y - 40} ${-128 - loose * 0.5 + hemSwing},${HIP_Y + 40} C -60,${HIP_Y + 56} 60,${HIP_Y + 56} ${128 + loose * 0.5 + hemSwing},${HIP_Y + 40} C ${132 + loose},${HIP_Y - 40} ${140 + loose},${SH_Y + 110} 118,${SH_Y - 12} C 60,${SH_Y - 40} -60,${SH_Y - 40} -118,${SH_Y - 12} Z`;
    const topShadeD = `M -118,${SH_Y - 12} C ${-140 - loose},${SH_Y + 110} ${-132 - loose},${HIP_Y - 40} ${-128 - loose * 0.5 + hemSwing},${HIP_Y + 40} C -110,${HIP_Y + 46} -90,${HIP_Y + 50} -66,${HIP_Y + 52} C -80,${SH_Y + 200} -84,${SH_Y + 60} -70,${SH_Y - 28} Z`;
    const torso = (
      <g>
        <path d={topD} fill={L.top} stroke={INK} strokeWidth={8} strokeLinejoin="round" />
        <path d={topShadeD} fill={L.topShade} />
        {L.topStyle === 'sweater' && (
          <>
            <path d={`M -54,${SH_Y - 26} Q 0,${SH_Y + 30} 54,${SH_Y - 26}`} fill={L.topShade} stroke={INK} strokeWidth={6} />
            <path d={`M ${-124 + hemSwing},${HIP_Y + 20} C -60,${HIP_Y + 34} 60,${HIP_Y + 34} ${124 + hemSwing},${HIP_Y + 20}`} stroke={INK} strokeWidth={5} fill="none" />
          </>
        )}
        {L.topStyle === 'hoodie' && (
          <>
            <path d={`M -90,${SH_Y - 30} C -110,${SH_Y + 40} 110,${SH_Y + 40} 90,${SH_Y - 30} C 50,${SH_Y + 10} -50,${SH_Y + 10} -90,${SH_Y - 30} Z`} fill={L.topShade} stroke={INK} strokeWidth={6} />
            <path d={`M -20,${SH_Y + 20} L -24,${SH_Y + 130} M 20,${SH_Y + 20} L 24,${SH_Y + 130}`} stroke="#e8e4da" strokeWidth={6} strokeLinecap="round" />
            <path d={`M -80,${HIP_Y - 90} L 80,${HIP_Y - 90} L 70,${HIP_Y - 10} L -70,${HIP_Y - 10} Z`} fill="none" stroke={INK} strokeWidth={5} />
          </>
        )}
        {L.topStyle === 'shirt' && (
          <>
            <path d={`M -40,${SH_Y - 26} L 0,${SH_Y + 40} L 40,${SH_Y - 26}`} fill={L.skin} stroke={INK} strokeWidth={5} />
            <path d={`M 0,${SH_Y + 40} L 0,${HIP_Y + 40}`} stroke={INK} strokeWidth={5} />
            {[0, 1, 2, 3].map((i) => (
              <circle key={i} cx={10} cy={SH_Y + 80 + i * 70} r={6} fill={L.topShade} stroke={INK} strokeWidth={3} />
            ))}
          </>
        )}
      </g>
    );

    const armsBehind = [pose.armRFront < 0.5 ? arm(1) : null, pose.armLFront < 0.5 ? arm(-1) : null];
    const armsFront = [pose.armRFront >= 0.5 ? arm(1) : null, pose.armLFront >= 0.5 ? arm(-1) : null];
    const sq = pose.squash;
    return (
      <g transform={`translate(0,${pose.jump}) scale(${1 / Math.sqrt(sq)},${sq})`}>
        <ellipse cx={pose.x * 0.3} cy={18} rx={170} ry={26} fill="#000" opacity={0.4} />
        {leg(-1)}
        {leg(1)}
        <g transform={`translate(${pose.x + jit(23, 3)},${pose.bob})`}>
          <g transform={`rotate(${pose.lean} 0 ${HIP_Y})`}>
            {headBack}
            {armsBehind}
            {torso}
            {head}
            {armsFront}
          </g>
        </g>
      </g>
    );
  };
  return Comp;
}

/** Lucía — protagonista de «3:17». Veinteañera, pelo largo negro, suéter mostaza de dormir. */
export const LUCIA_LOOK: ModernLook = {
  skin: '#c99a78',
  skinShade: '#94694f',
  hair: '#1d1716',
  hairShade: '#3a2e2b',
  hairStyle: 'long',
  top: '#c79a3c',
  topShade: '#8f6c27',
  topStyle: 'sweater',
  pants: '#4b5a72',
  pantsShade: '#33405a',
  shoes: 'slippers',
  shoeColor: '#d9d2c4',
  iris: '#4a3222',
  lip: '#9a4a42',
  lashes: true,
  age: 0.25,
};

export const Lucia = makeModernPerson(LUCIA_LOOK);
/** La otra Lucía: idéntica, salvo por los detalles que el espectador nota tarde. */
export const LuciaOtra = makeModernPerson({ ...LUCIA_LOOK, uncanny: true });
