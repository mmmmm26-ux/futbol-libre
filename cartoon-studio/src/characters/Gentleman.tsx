/**
 * Caballero de 1920 — rig paramétrico estilo novela gráfica (tinta gruesa, sombras
 * profundas con tramado). Usa las mismas articulaciones y acciones que el resto
 * de personajes del motor, así que cualquier acción de actions.ts funciona aquí.
 * De este rig salen Randolph Carter y Harley Warren (consistencia visual garantizada).
 */
import React from 'react';
import { noise } from '../engine/anim';
import type { CharacterRenderProps } from './DonaTere';
import { Eye, Hand, INK, Limb, LimbFill, Mouth, fk2 } from './parts';
import { PropInHand } from './props';

export interface GentlemanLook {
  skin: string;
  skinShade: string;
  hair: string;
  coat: string;
  coatShade: string;
  trousers: string;
  shirt: string;
  tie: string;
  hat: 'fedora' | 'bowler' | 'none';
  hatColor: string;
  hatBand: string;
  glasses: boolean;
  beard: boolean;
  mustache: 'thin' | 'full' | 'none';
  greyHair: boolean;
  age: number; // 0..1 arrugas
  iris: string;
}

const SH_Y = -880;
const SH_X = 122;
const HIP_Y = -520;
const HIP_X = 52;
const UPPER = 150;
const FORE = 140;
const THIGH = 250;
const SHIN = 236;
const NECK = -930;
const HEAD_Y = -1062;

/** Tramado diagonal recortado a una forma (sombras de novela gráfica). */
const Hatch: React.FC<{ d: string; id: string; spacing?: number; width?: number; opacity?: number }> = ({
  d,
  id,
  spacing = 16,
  width = 3,
  opacity = 0.55,
}) => {
  const lines: React.ReactNode[] = [];
  for (let k = -1400; k < 400; k += spacing) {
    lines.push(<line key={k} x1={-400} y1={k} x2={400} y2={k + 800} stroke={INK} strokeWidth={width} />);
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

export function makeGentleman(L: GentlemanLook): React.FC<CharacterRenderProps> {
  const Comp: React.FC<CharacterRenderProps> = ({ id, pose, face, mouth, hold, t }) => {
    const tr = pose.tremble;
    const jit = (seed: number, amp: number) => (tr > 0 ? noise(t * 22, seed) * amp * tr : 0);

    // --- piernas (pantalón + zapatos) ---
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
          <Limb pts={[[hx, HIP_Y], K, A]} w={64} color={L.trousers} />
          <LimbFill pts={[K, A]} w={14} color="#00000055" />
          <g transform={`translate(${A[0]},${A[1]}) rotate(${-(hip - knee) * 0.5})`}>
            <path d="M -30,-14 L 20,-14 C 60,-12 78,4 76,22 L -34,22 Z" fill="#141210" stroke={INK} strokeWidth={6} strokeLinejoin="round" />
            <path d="M 10,-8 Q 40,-6 58,6" stroke="#4a4540" strokeWidth={4} fill="none" />
          </g>
        </g>
      );
    };

    // --- brazos con manga de abrigo ---
    const arm = (side: 1 | -1) => {
      const sh = side === 1 ? pose.shoulderR : pose.shoulderL;
      const el = side === 1 ? pose.elbowR : pose.elbowL;
      const wr = side === 1 ? pose.wristR : pose.wristL;
      const shape = side === 1 ? pose.handR : pose.handL;
      const S: [number, number] = [side * SH_X, SH_Y];
      const { mid: E, end: W, endAngle } = fk2(S, sh + jit(side * 3, 6), el + jit(side * 5, 8), UPPER, FORE, side);
      const prop = side === 1 ? hold.R : hold.L;
      const cuff: [number, number] = [E[0] + (W[0] - E[0]) * 0.86, E[1] + (W[1] - E[1]) * 0.86];
      return (
        <g key={side}>
          <Limb pts={[S, E, cuff]} w={70} color={L.coat} />
          <LimbFill pts={[E, cuff]} w={22} color={L.coatShade} />
          <Limb pts={[cuff, W]} w={30} color={L.shirt} outline={5} />
          <g transform={`translate(${W[0]},${W[1]}) scale(${side * 0.88},0.88) rotate(${side * (endAngle + wr)})`}>
            <Hand shape={prop ? 'grip' : shape} skin={L.skin} shade={L.skinShade} propBehind={prop ? <PropInHand prop={prop} side={side} handRot={side * (endAngle + wr)} /> : undefined} />
          </g>
        </g>
      );
    };

    // --- cabeza ---
    const turn = pose.headTurn + jit(11, 0.03);
    const up = pose.headUp;
    const fx = turn * 26;
    const fy = -up * 12;
    const lookX = face.pupilX + turn * 0.3;
    const eyeY = HEAD_Y - 6 + fy;
    const faceD = `M -92,${HEAD_Y - 40} C -96,${HEAD_Y - 120} -60,${HEAD_Y - 150} 0,${HEAD_Y - 150} C 60,${HEAD_Y - 150} 96,${HEAD_Y - 120} 92,${HEAD_Y - 40} C 90,${HEAD_Y + 30} 74,${HEAD_Y + 80} 40,${HEAD_Y + 104} C 20,${HEAD_Y + 116} -20,${HEAD_Y + 116} -40,${HEAD_Y + 104} C -74,${HEAD_Y + 80} -90,${HEAD_Y + 30} -92,${HEAD_Y - 40} Z`;
    const shadowD = `M -92,${HEAD_Y - 40} C -96,${HEAD_Y - 120} -60,${HEAD_Y - 150} -10,${HEAD_Y - 150} C -40,${HEAD_Y - 80} ${-20 + fx},${HEAD_Y + 20} ${-10 + fx},${HEAD_Y + 116} C -20,${HEAD_Y + 116} -30,${HEAD_Y + 110} -40,${HEAD_Y + 104} C -74,${HEAD_Y + 80} -90,${HEAD_Y + 30} -92,${HEAD_Y - 40} Z`;
    const hairColor = L.greyHair ? '#8f8b86' : L.hair;
    const head = (
      <g transform={`rotate(${pose.headTilt + jit(13, 2.5)} 0 ${NECK}) translate(${jit(17, 3)},0)`}>
        <Limb pts={[[0, NECK + 30], [0, NECK - 50]]} w={70} color={L.skinShade} />
        {/* cuello de camisa + corbata */}
        <path d={`M -46,${NECK + 10} L 0,${NECK + 52} L 46,${NECK + 10} L 34,${NECK - 18} L 0,${NECK + 14} L -34,${NECK - 18} Z`} fill={L.shirt} stroke={INK} strokeWidth={6} strokeLinejoin="round" />
        {/* orejas */}
        {[1, -1].map((s) => (
          <g key={s}>
            <ellipse cx={s * (90 - s * turn * 14)} cy={HEAD_Y - 6} rx={18} ry={30} fill={s < 0 ? L.skinShade : L.skin} stroke={INK} strokeWidth={6} />
          </g>
        ))}
        <path d={faceD} fill={L.skin} stroke={INK} strokeWidth={8} strokeLinejoin="round" />
        {/* claroscuro: mitad de la cara en sombra con tramado */}
        <path d={shadowD} fill={L.skinShade} opacity={0.85} />
        <Hatch d={shadowD} id={`hf-${id}`} spacing={13} width={2.5} opacity={0.45} />
        {face.pale > 0 && <path d={faceD} fill="#b9c4c8" opacity={face.pale * 0.45} />}
        {/* pómulos / arrugas */}
        <path d={`M ${54 + fx},${HEAD_Y + 18} Q ${66 + fx},${HEAD_Y + 50} ${48 + fx},${HEAD_Y + 74}`} stroke={INK} strokeWidth={4} fill="none" opacity={0.7} />
        {L.age > 0.3 && (
          <path d={`M ${-40 + fx},${HEAD_Y - 92} q 40,-8 80,0 M ${-30 + fx},${HEAD_Y - 76} q 30,-6 60,0`} stroke={INK} strokeWidth={3.5} fill="none" opacity={0.6} />
        )}
        {/* barba */}
        {L.beard && (
          <path
            d={`M -84,${HEAD_Y + 10} C -80,${HEAD_Y + 90} -40,${HEAD_Y + 150} 0,${HEAD_Y + 158} C 40,${HEAD_Y + 150} 80,${HEAD_Y + 90} 84,${HEAD_Y + 10} C 70,${HEAD_Y + 60} 40,${HEAD_Y + 60} ${fx},${HEAD_Y + 52} C -40,${HEAD_Y + 60} -70,${HEAD_Y + 60} -84,${HEAD_Y + 10} Z`}
            fill={hairColor}
            stroke={INK}
            strokeWidth={7}
            strokeLinejoin="round"
          />
        )}
        {/* ojos */}
        <Eye id={`${id}-r`} cx={38 + fx} cy={eyeY} rx={22} ry={18} lid={face.lidR} lower={face.lowerLid} px={lookX} py={face.pupilY - up * 0.3} pupilScale={face.pupilScale * 0.7} skin={L.skin} iris={L.iris} side={1} />
        <Eye id={`${id}-l`} cx={-38 + fx} cy={eyeY} rx={22} ry={18} lid={face.lidL} lower={face.lowerLid} px={lookX} py={face.pupilY - up * 0.3} pupilScale={face.pupilScale * 0.7} skin={L.skinShade} iris={L.iris} side={-1} />
        {/* ojeras */}
        <path d={`M ${22 + fx},${eyeY + 26} q 18,8 34,-2 M ${-22 + fx},${eyeY + 26} q -18,8 -34,-2`} stroke={INK} strokeWidth={3} fill="none" opacity={0.6} />
        {/* cejas angulosas */}
        {[1, -1].map((s) => {
          const raise = s === 1 ? face.browR : face.browL;
          const ang = s === 1 ? face.browAngleR : face.browAngleL;
          const lid = s === 1 ? face.lidR : face.lidL;
          const by = eyeY - 34 - raise * 16 - Math.max(0, lid - 1) * 22;
          return (
            <g key={s} transform={`translate(${s * 40 + fx},${by}) rotate(${s * ang})`}>
              <path d="M -26,6 L -6,-4 L 26,0" fill="none" stroke={L.greyHair ? '#cfcac2' : L.hair} strokeWidth={L.greyHair ? 13 : 11} strokeLinecap="round" strokeLinejoin="round" />
              {L.greyHair && <path d="M -26,6 L -6,-4 L 26,0" fill="none" stroke={INK} strokeWidth={3} opacity={0.5} />}
            </g>
          );
        })}
        {/* anteojos redondos */}
        {L.glasses && (
          <g fill="none" stroke={INK} strokeWidth={5}>
            <circle cx={38 + fx} cy={eyeY} r={30} />
            <circle cx={-38 + fx} cy={eyeY} r={30} />
            <path d={`M ${-8 + fx},${eyeY - 4} Q ${fx},${eyeY - 12} ${8 + fx},${eyeY - 4} M ${68 + fx},${eyeY - 6} L 90,${eyeY - 12} M ${-68 + fx},${eyeY - 6} L -90,${eyeY - 12}`} />
            <path d={`M ${22 + fx},${eyeY - 18} l 14,-6`} stroke="#fff" strokeWidth={4} opacity={0.6} />
          </g>
        )}
        {/* nariz larga */}
        <path d={`M ${-2 + fx * 1.2},${eyeY + 2} C ${8 + fx * 1.3},${eyeY + 30} ${18 + fx * 1.4},${eyeY + 50} ${10 + fx * 1.3},${eyeY + 58} C ${4 + fx},${eyeY + 64} ${-12 + fx},${eyeY + 62} ${-16 + fx},${eyeY + 56}`} fill={L.skin} stroke={INK} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" />
        {/* boca */}
        <g transform={`translate(${fx},${HEAD_Y + 74 + fy * 0.6}) scale(0.72)`}>
          <Mouth m={mouth} mood={face.mood} id={id} lip="#7a3a32" />
        </g>
        {/* bigote */}
        {L.mustache !== 'none' && (
          <path
            d={
              L.mustache === 'thin'
                ? `M ${-34 + fx},${HEAD_Y + 62} Q ${fx},${HEAD_Y + 50} ${34 + fx},${HEAD_Y + 62} Q ${fx},${HEAD_Y + 58} ${-34 + fx},${HEAD_Y + 62} Z`
                : `M ${-50 + fx},${HEAD_Y + 72} Q ${-30 + fx},${HEAD_Y + 44} ${fx},${HEAD_Y + 52} Q ${30 + fx},${HEAD_Y + 44} ${50 + fx},${HEAD_Y + 72} Q ${20 + fx},${HEAD_Y + 62} ${fx},${HEAD_Y + 66} Q ${-20 + fx},${HEAD_Y + 62} ${-50 + fx},${HEAD_Y + 72} Z`
            }
            fill={hairColor}
            stroke={INK}
            strokeWidth={L.mustache === 'thin' ? 4 : 6}
            strokeLinejoin="round"
          />
        )}
        {/* pelo lateral */}
        <path d={`M -94,${HEAD_Y - 30} C -100,${HEAD_Y - 110} -60,${HEAD_Y - 150} 0,${HEAD_Y - 152} C 60,${HEAD_Y - 150} 100,${HEAD_Y - 110} 94,${HEAD_Y - 30} C 86,${HEAD_Y - 70} 70,${HEAD_Y - 96} 40,${HEAD_Y - 104} C 10,${HEAD_Y - 96} -40,${HEAD_Y - 100} -60,${HEAD_Y - 80} C -76,${HEAD_Y - 70} -86,${HEAD_Y - 50} -94,${HEAD_Y - 30} Z`} fill={hairColor} stroke={INK} strokeWidth={7} strokeLinejoin="round" />
        {/* sombrero */}
        {L.hat === 'fedora' && (
          <g transform={`translate(${turn * 6},0)`}>
            <path d={`M -150,${HEAD_Y - 112} Q 0,${HEAD_Y - 150} 150,${HEAD_Y - 112} Q 160,${HEAD_Y - 92} 130,${HEAD_Y - 94} Q 0,${HEAD_Y - 122} -130,${HEAD_Y - 94} Q -160,${HEAD_Y - 92} -150,${HEAD_Y - 112} Z`} fill={L.hatColor} stroke={INK} strokeWidth={7} strokeLinejoin="round" />
            <path d={`M -88,${HEAD_Y - 124} C -96,${HEAD_Y - 200} -70,${HEAD_Y - 240} -20,${HEAD_Y - 226} Q 0,${HEAD_Y - 206} 20,${HEAD_Y - 226} C 70,${HEAD_Y - 240} 96,${HEAD_Y - 200} 88,${HEAD_Y - 124} Z`} fill={L.hatColor} stroke={INK} strokeWidth={7} strokeLinejoin="round" />
            <path d={`M -90,${HEAD_Y - 150} Q 0,${HEAD_Y - 168} 90,${HEAD_Y - 150} L 88,${HEAD_Y - 126} Q 0,${HEAD_Y - 142} -88,${HEAD_Y - 126} Z`} fill={L.hatBand} stroke={INK} strokeWidth={5} />
            <Hatch d={`M -88,${HEAD_Y - 124} C -96,${HEAD_Y - 200} -70,${HEAD_Y - 240} -20,${HEAD_Y - 226} L -20,${HEAD_Y - 124} Z`} id={`hh-${id}`} spacing={12} />
          </g>
        )}
        {L.hat === 'bowler' && (
          <g transform={`translate(${turn * 6},0)`}>
            <path d={`M -122,${HEAD_Y - 112} Q 0,${HEAD_Y - 140} 122,${HEAD_Y - 112} Q 130,${HEAD_Y - 96} 110,${HEAD_Y - 98} Q 0,${HEAD_Y - 120} -110,${HEAD_Y - 98} Q -130,${HEAD_Y - 96} -122,${HEAD_Y - 112} Z`} fill={L.hatColor} stroke={INK} strokeWidth={7} strokeLinejoin="round" />
            <path d={`M -86,${HEAD_Y - 120} C -90,${HEAD_Y - 230} 90,${HEAD_Y - 230} 86,${HEAD_Y - 120} Z`} fill={L.hatColor} stroke={INK} strokeWidth={7} />
            <path d={`M -86,${HEAD_Y - 136} Q 0,${HEAD_Y - 152} 86,${HEAD_Y - 136}`} stroke={L.hatBand} strokeWidth={14} fill="none" />
            <path d={`M 30,${HEAD_Y - 200} Q 60,${HEAD_Y - 190} 70,${HEAD_Y - 160}`} stroke="#6a6a72" strokeWidth={5} fill="none" />
          </g>
        )}
        {face.sweat > 0.25 && (
          <path d={`M ${72 + fx},${HEAD_Y - 50 + ((t * 60) % 80)} q 10,16 0,22 q -10,-6 0,-22 z`} fill="#cfe3ea" stroke={INK} strokeWidth={3} opacity={face.sweat} />
        )}
      </g>
    );

    // --- torso: gabardina larga ---
    const hemSwing = (pose.hipR + pose.hipL) * 1.6;
    const coatD = `M -128,${SH_Y - 10} C -150,${SH_Y + 120} -140,${HIP_Y - 40} -132,${HIP_Y} L ${-150 + hemSwing},-300 L ${150 + hemSwing},-300 L 132,${HIP_Y} C 140,${HIP_Y - 40} 150,${SH_Y + 120} 128,${SH_Y - 10} C 60,${SH_Y - 40} -60,${SH_Y - 40} -128,${SH_Y - 10} Z`;
    const coatShadeD = `M -128,${SH_Y - 10} C -150,${SH_Y + 120} -140,${HIP_Y - 40} -132,${HIP_Y} L ${-150 + hemSwing},-300 L ${-80 + hemSwing},-300 L -70,${HIP_Y} C -80,${SH_Y + 120} -90,${SH_Y + 20} -80,${SH_Y - 26} Z`;
    const torso = (
      <g>
        <path d={coatD} fill={L.coat} stroke={INK} strokeWidth={8} strokeLinejoin="round" />
        <path d={coatShadeD} fill={L.coatShade} />
        <Hatch d={coatShadeD} id={`hc-${id}`} spacing={15} width={3} opacity={0.5} />
        {/* camisa/chaleco visible y solapas */}
        <path d={`M -40,${SH_Y - 26} L 0,${SH_Y + 150} L 40,${SH_Y - 26} Z`} fill={L.shirt} stroke={INK} strokeWidth={5} />
        <path d={`M -10,${SH_Y + 10} L 10,${SH_Y + 10} L 16,${SH_Y + 120} L 0,${SH_Y + 146} L -16,${SH_Y + 120} Z`} fill={L.tie} stroke={INK} strokeWidth={4} />
        <path d={`M -44,${SH_Y - 28} L -86,${SH_Y + 40} L -40,${SH_Y + 60} L 0,${SH_Y + 170} L -60,${SH_Y + 230} M 44,${SH_Y - 28} L 86,${SH_Y + 40} L 40,${SH_Y + 60} L 0,${SH_Y + 170} L 60,${SH_Y + 230}`} fill="none" stroke={INK} strokeWidth={7} strokeLinejoin="round" />
        {/* cinturón */}
        <path d={`M -136,${HIP_Y - 60} L 136,${HIP_Y - 60} L 136,${HIP_Y - 26} L -136,${HIP_Y - 26} Z`} fill={L.coatShade} stroke={INK} strokeWidth={6} />
        <rect x={-22} y={HIP_Y - 66} width={44} height={46} fill="none" stroke="#b8a36a" strokeWidth={6} />
        {/* botones */}
        {[0, 1, 2].map((i) => (
          <circle key={i} cx={46} cy={SH_Y + 200 + i * 60} r={8} fill="#1a1612" />
        ))}
        <path d={`M 0,${HIP_Y - 26} L ${hemSwing * 0.7},-300`} stroke={INK} strokeWidth={6} />
      </g>
    );

    const armsBehind = [pose.armRFront < 0.5 ? arm(1) : null, pose.armLFront < 0.5 ? arm(-1) : null];
    const armsFront = [pose.armRFront >= 0.5 ? arm(1) : null, pose.armLFront >= 0.5 ? arm(-1) : null];
    const sq = pose.squash;
    return (
      <g transform={`translate(0,${pose.jump}) scale(${1 / Math.sqrt(sq)},${sq})`}>
        <ellipse cx={pose.x * 0.3} cy={18} rx={180} ry={28} fill="#000" opacity={0.45} />
        {leg(-1)}
        {leg(1)}
        <g transform={`translate(${pose.x + jit(23, 3)},${pose.bob})`}>
          <g transform={`rotate(${pose.lean} 0 ${HIP_Y})`}>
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

export const Carter = makeGentleman({
  skin: '#d6ad8c',
  skinShade: '#9a7560',
  hair: '#1c1714',
  coat: '#8a7d68',
  coatShade: '#5a5246',
  trousers: '#3a3a3e',
  shirt: '#e8e2d4',
  tie: '#6e2222',
  hat: 'fedora',
  hatColor: '#5b534a',
  hatBand: '#1c1714',
  glasses: false,
  beard: false,
  mustache: 'thin',
  greyHair: false,
  age: 0.1,
  iris: '#3c4a52',
});

export const Warren = makeGentleman({
  skin: '#cfa384',
  skinShade: '#8f6a55',
  hair: '#8f8b86',
  coat: '#2c2b31',
  coatShade: '#17161a',
  trousers: '#24232a',
  shirt: '#ddd6c6',
  tie: '#1a1a1a',
  hat: 'bowler',
  hatColor: '#1d1c22',
  hatBand: '#3a3842',
  glasses: true,
  beard: true,
  mustache: 'full',
  greyHair: true,
  age: 0.8,
  iris: '#2a2420',
});
