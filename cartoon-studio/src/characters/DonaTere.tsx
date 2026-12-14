/**
 * Doña Tere — pupusera de Morazán. Rig vectorial con piezas independientes:
 * piernas (cadera/rodilla), torso (inclinación, respiración), brazos
 * (hombro/codo/muñeca), manos intercambiables, cabeza (inclinación y giro),
 * ojos, párpados, pupilas, cejas, boca con visemas, aretes con física simple.
 *
 * Origen: centro entre los pies. Altura aproximada: 1100 unidades.
 */
import React from 'react';
import { noise } from '../engine/anim';
import { Eye, Hand, INK, LW, Limb, LimbFill, LimbOutline, Mouth, fk2 } from './parts';
import type { Face, MouthShape, Pose } from './rig';
import { PropInHand } from './props';

export const TERE_PALETTE = {
  skin: '#C88257',
  skinShade: '#A2603B',
  hair: '#2a1a15',
  hairHi: '#4d3830',
  grey: '#c9c3bb',
  blouse: '#E8665A',
  blouseShade: '#BF4A41',
  flower: '#FFF1DA',
  apron: '#FBF7EC',
  apronShade: '#DDD3BD',
  trim: '#1F5FBF',
  skirt: '#283A6B',
  skirtShade: '#1B2850',
  band: '#F2C14E',
  ribbon: '#D7263D',
  gold: '#F2B33D',
  sandal: '#7A4A2A',
  iris: '#4a2a18',
};

export interface CharacterRenderProps {
  id: string;
  pose: Pose;
  face: Face;
  mouth: MouthShape;
  hold: { R?: string | null; L?: string | null };
  t: number;
}

const SHOULDER_Y = -742;
const SHOULDER_X = 112;
const HIP_Y = -340;
const HIP_X = 48;
const UPPER = 140;
const FORE = 128;
const THIGH = 165;
const SHIN = 152;
const NECK_Y = -790;

export const DonaTere: React.FC<CharacterRenderProps> = ({ id, pose, face, mouth, hold, t }) => {
  const P = TERE_PALETTE;
  const tr = pose.tremble;
  const jit = (seed: number, amp: number) => (tr > 0 ? noise(t * 22, seed) * amp * tr : 0);

  // --- piernas -------------------------------------------------------------
  const leg = (side: 1 | -1) => {
    const hip = side === 1 ? pose.hipR : pose.hipL;
    const knee = side === 1 ? pose.kneeR : pose.kneeL;
    const hx = side * HIP_X;
    const r1 = (hip * Math.PI) / 180;
    const r2 = ((hip - knee) * Math.PI) / 180;
    const K: [number, number] = [hx + Math.sin(r1) * THIGH, HIP_Y + Math.cos(r1) * THIGH];
    const A: [number, number] = [K[0] + Math.sin(r2) * SHIN, K[1] + Math.cos(r2) * SHIN];
    const footRot = (hip - knee) * 0.5;
    return (
      <g key={side}>
        <Limb pts={[[hx, HIP_Y], K, A]} w={56} color={P.skin} />
        <g transform={`translate(${A[0]},${A[1]}) rotate(${-footRot})`}>
          {/* sandalia */}
          <path d="M -26,-8 C -30,14 -20,26 6,26 L 52,26 C 66,26 66,8 50,2 L 10,-10 Z" fill={P.skin} stroke={INK} strokeWidth={6} strokeLinejoin="round" />
          <path d="M -30,22 L 62,22 L 60,32 L -28,32 Z" fill={P.sandal} stroke={INK} strokeWidth={6} strokeLinejoin="round" />
          <path d="M 4,-6 L 30,20 M 26,-2 L 16,20" stroke={P.sandal} strokeWidth={8} strokeLinecap="round" />
        </g>
      </g>
    );
  };

  // --- brazos --------------------------------------------------------------
  const arm = (side: 1 | -1) => {
    const sh = side === 1 ? pose.shoulderR : pose.shoulderL;
    const el = side === 1 ? pose.elbowR : pose.elbowL;
    const wr = side === 1 ? pose.wristR : pose.wristL;
    const shape = side === 1 ? pose.handR : pose.handL;
    const S: [number, number] = [side * SHOULDER_X, SHOULDER_Y];
    const { mid: E, end: W, endAngle } = fk2(S, sh + jit(side * 3, 6), el + jit(side * 5, 8), UPPER, FORE, side);
    const sleeveEnd: [number, number] = [S[0] + (E[0] - S[0]) * 0.42, S[1] + (E[1] - S[1]) * 0.42];
    const prop = side === 1 ? hold.R : hold.L;
    return (
      <g key={side}>
        <Limb pts={[S, E, W]} w={46} color={P.skin} />
        {/* sombra del antebrazo */}
        <LimbFill pts={[E, W]} w={14} color={P.skinShade} />
        {/* manga abombada */}
        <Limb pts={[[S[0] - side * 2, S[1] - 2], sleeveEnd]} w={86} color={P.blouse} />
        <path d={`M ${sleeveEnd[0] - 30},${sleeveEnd[1] + 6} q 30,14 60,0`} stroke={P.blouseShade} strokeWidth={6} fill="none" strokeLinecap="round" />
        <circle cx={sleeveEnd[0]} cy={sleeveEnd[1]} r={6} fill={P.flower} />
        <g transform={`translate(${W[0]},${W[1]}) scale(${side},1) rotate(${side * (endAngle + wr)})`}>
          <Hand shape={prop ? 'grip' : shape} skin={P.skin} shade={P.skinShade} propBehind={prop ? <PropInHand prop={prop} side={side} /> : undefined} />
        </g>
      </g>
    );
  };

  // --- cabeza ---------------------------------------------------------------
  const turn = pose.headTurn + jit(11, 0.03);
  const up = pose.headUp;
  const fx = turn * 34; // desplazamiento de rasgos
  const fy = -up * 14;
  const lookX = face.pupilX + turn * 0.3;
  const eyeY = -962 + fy;
  const browLift = (v: number, lid: number) => -v * 22 - Math.max(0, lid - 1) * 30;
  const head = (
    <g transform={`rotate(${pose.headTilt + jit(13, 2.5)} 0 ${NECK_Y}) translate(${jit(17, 3)},0)`}>
      {/* cabello posterior + moño */}
      <g transform={`translate(${-turn * 26},0)`}>
        <ellipse cx={0} cy={-955} rx={156} ry={150} fill={P.hair} stroke={INK} strokeWidth={LW} />
        <circle cx={-10} cy={-1112} r={66} fill={P.hair} stroke={INK} strokeWidth={LW} />
        <path d="M -52,-1120 Q -40,-1160 0,-1170 M -30,-1090 Q 0,-1080 30,-1120" stroke={P.hairHi} strokeWidth={7} fill="none" strokeLinecap="round" />
        {/* listón */}
        <path d="M -70,-1080 Q -10,-1060 52,-1086 L 56,-1062 Q -10,-1034 -72,-1056 Z" fill={P.ribbon} stroke={INK} strokeWidth={6} strokeLinejoin="round" />
        <path d="M 52,-1076 Q 96,-1106 104,-1070 Q 92,-1040 54,-1066 Z M 54,-1068 Q 100,-1050 88,-1016 Q 62,-1020 54,-1062 Z" fill={P.ribbon} stroke={INK} strokeWidth={6} strokeLinejoin="round" />
      </g>
      {/* cuello */}
      <Limb pts={[[0, -760], [0, -830]]} w={78} color={P.skinShade} />
      {/* orejas + aretes */}
      {[1, -1].map((s) => {
        const ex = s * (134 - s * turn * 18);
        const swing = Math.sin(t * 3 + s) * 4 + (pose.headTilt + jit(13, 2.5)) * -0.8;
        return (
          <g key={s}>
            <g transform={`translate(${ex},-905) rotate(${swing})`}>
              <circle cx={0} cy={52} r={21} fill="none" stroke={INK} strokeWidth={14} />
              <circle cx={0} cy={52} r={21} fill="none" stroke={P.gold} strokeWidth={7} />
            </g>
            <ellipse cx={ex} cy={-930} rx={26} ry={36} fill={P.skin} stroke={INK} strokeWidth={6} />
            <path d={`M ${ex - s * 4},-948 q ${s * 10},12 0,30`} fill="none" stroke={P.skinShade} strokeWidth={5} strokeLinecap="round" />
          </g>
        );
      })}
      {/* cara: unión de cráneo + cachetes (contornos primero, rellenos después) */}
      <g>
        <ellipse cx={0} cy={-945} rx={134} ry={140} fill="none" stroke={INK} strokeWidth={LW * 2} />
        <ellipse cx={0} cy={-858} rx={120} ry={80} fill="none" stroke={INK} strokeWidth={LW * 2} />
        <ellipse cx={0} cy={-945} rx={134} ry={140} fill={P.skin} />
        <ellipse cx={0} cy={-858} rx={120} ry={80} fill={P.skin} />
        {/* sombreado lateral */}
        <defs>
          <clipPath id={`face-${id}`}>
            <ellipse cx={0} cy={-945} rx={134} ry={140} />
            <ellipse cx={0} cy={-858} rx={120} ry={80} />
          </clipPath>
        </defs>
        <g clipPath={`url(#face-${id})`}>
          <ellipse cx={-150 + turn * 30} cy={-900} rx={70} ry={190} fill={P.skinShade} opacity={0.55} />
          <ellipse cx={0} cy={-760} rx={150} ry={30} fill={P.skinShade} opacity={0.5} />
          {face.pale > 0 && <rect x={-200} y={-1100} width={400} height={400} fill="#9fb4c8" opacity={face.pale * 0.55} />}
        </g>
      </g>
      {/* mejillas */}
      {[1, -1].map((s) => (
        <ellipse key={s} cx={s * 84 + fx * 0.8} cy={-880 + fy} rx={30} ry={18} fill="#e06a5e" opacity={0.35 * face.blush} />
      ))}
      {/* arrugas de expresión */}
      <path d={`M ${-58 + fx},${-892 + fy} Q ${-78 + fx},${-860 + fy} ${-62 + fx},${-832 + fy} M ${58 + fx},${-892 + fy} Q ${78 + fx},${-860 + fy} ${62 + fx},${-832 + fy}`} fill="none" stroke={P.skinShade} strokeWidth={5} strokeLinecap="round" />
      <path d={`M ${-40 + fx * 0.8},-782 Q ${fx * 0.8},-768 ${40 + fx * 0.8},-782`} fill="none" stroke={P.skinShade} strokeWidth={5} strokeLinecap="round" />
      {/* ojos */}
      <Eye id={`${id}-r`} cx={56 + fx} cy={eyeY} rx={33} ry={40} lid={face.lidR} lower={face.lowerLid} px={lookX} py={face.pupilY - up * 0.3} pupilScale={face.pupilScale} skin={P.skin} iris={P.iris} side={1} />
      <Eye id={`${id}-l`} cx={-56 + fx} cy={eyeY} rx={33} ry={40} lid={face.lidL} lower={face.lowerLid} px={lookX} py={face.pupilY - up * 0.3} pupilScale={face.pupilScale} skin={P.skin} iris={P.iris} side={-1} />
      {/* ojeras / arrugas bajo los ojos */}
      <path d={`M ${30 + fx},${eyeY + 50} q 26,10 50,-4 M ${-30 + fx},${eyeY + 50} q -26,10 -50,-4`} fill="none" stroke={P.skinShade} strokeWidth={4} strokeLinecap="round" />
      {/* cejas */}
      {[1, -1].map((s) => {
        const raise = s === 1 ? face.browR : face.browL;
        const ang = s === 1 ? face.browAngleR : face.browAngleL;
        const lid = s === 1 ? face.lidR : face.lidL;
        return (
          <g key={s} transform={`translate(${s * 58 + fx},${-1018 + fy + browLift(raise, lid)}) rotate(${s * ang})`}>
            <path d="M -32,8 Q 0,-12 32,4" fill="none" stroke={P.hair} strokeWidth={17} strokeLinecap="round" />
          </g>
        );
      })}
      {/* frente: arrugas de sorpresa */}
      {(face.browR + face.browL) / 2 > 0.6 && (
        <path d={`M ${-40 + fx},${-1046 + fy} q 40,-10 80,0 M ${-28 + fx},${-1062 + fy} q 28,-8 56,0`} fill="none" stroke={P.skinShade} strokeWidth={4} strokeLinecap="round" opacity={0.8} />
      )}
      {/* nariz */}
      <g transform={`translate(${fx * 1.15},${-898 + fy})`}>
        <path d="M -6,-52 Q -14,-28 -20,-8" fill="none" stroke={P.skinShade} strokeWidth={5} strokeLinecap="round" />
        <ellipse cx={2} cy={-2} rx={30} ry={24} fill={P.skin} stroke={INK} strokeWidth={6} />
        <ellipse cx={-6} cy={-10} rx={9} ry={6} fill="#e3a07a" />
        <path d="M -14,12 q 6,-8 12,0 M 10,12 q 6,-8 12,0" fill="none" stroke={INK} strokeWidth={4} strokeLinecap="round" />
      </g>
      {/* lunar */}
      <circle cx={46 + fx} cy={-862 + fy} r={5} fill={INK} />
      {/* boca */}
      <g transform={`translate(${fx * 0.95},${-842 + fy * 0.8})`}>
        <Mouth m={mouth} mood={face.mood} id={id} />
      </g>
      {/* flequillo con mechón gris */}
      <g transform={`translate(${turn * 14},0)`}>
        <path
          d="M -142,-940 C -150,-1040 -90,-1100 -8,-1096 C 70,-1094 140,-1050 142,-950 C 120,-1000 80,-1030 40,-1036 C 20,-1000 -20,-1000 -40,-1030 C -80,-1020 -120,-990 -142,-940 Z"
          fill={P.hair}
          stroke={INK}
          strokeWidth={LW}
          strokeLinejoin="round"
        />
        <path d="M -20,-1092 C -40,-1060 -40,-1036 -44,-1030" fill="none" stroke={P.grey} strokeWidth={12} strokeLinecap="round" />
        <path d="M 30,-1088 C 60,-1070 80,-1050 96,-1012" fill="none" stroke={P.hairHi} strokeWidth={7} strokeLinecap="round" />
      </g>
      {/* sudor */}
      {face.sweat > 0.25 &&
        [0, 1].map((i) => {
          const cyc = ((t * 0.7 + i * 0.5) % 1);
          const sx = (i === 0 ? 112 : -118) + fx * 0.5;
          const sy = -1010 + cyc * 120;
          return (
            <path
              key={i}
              d={`M ${sx},${sy - 22} Q ${sx + 14},${sy} ${sx},${sy + 8} Q ${sx - 14},${sy} ${sx},${sy - 22} Z`}
              fill="#bfe6ff"
              stroke={INK}
              strokeWidth={4}
              opacity={Math.min(1, face.sweat) * (1 - cyc * 0.6)}
            />
          );
        })}
    </g>
  );

  // --- torso ----------------------------------------------------------------
  const hemSwing = (pose.hipR + pose.hipL) * 0.9;
  const skirt = (
    <g>
      <path
        d={`M -122,-540 L 122,-540 L ${168 + hemSwing},-196 Q ${120 + hemSwing},-180 ${80 + hemSwing},-198 Q ${40 + hemSwing},-180 ${0 + hemSwing},-196 Q ${-40 + hemSwing},-180 ${-80 + hemSwing},-198 Q ${-120 + hemSwing},-180 ${-168 + hemSwing},-196 Z`}
        fill={P.skirt}
        stroke={INK}
        strokeWidth={LW}
        strokeLinejoin="round"
      />
      <path d={`M -100,-520 L ${-150 + hemSwing},-210 L ${-110 + hemSwing},-206 L -70,-520 Z`} fill={P.skirtShade} />
      <path d={`M ${-158 + hemSwing * 0.95},-236 Q ${hemSwing},-224 ${158 + hemSwing * 0.95},-236`} fill="none" stroke={P.band} strokeWidth={12} />
      <path d={`M ${-50 + hemSwing * 0.4},-470 L ${-60 + hemSwing * 0.8},-260 M ${70 + hemSwing * 0.4},-470 L ${90 + hemSwing * 0.8},-260`} stroke={P.skirtShade} strokeWidth={6} strokeLinecap="round" />
    </g>
  );

  const flowers = [
    [-70, -700], [60, -690], [-20, -650], [90, -600], [-95, -590], [10, -560], [-50, -545],
  ];
  const torso = (
    <g>
      {/* blusa */}
      <path
        d="M -118,-768 C -150,-700 -150,-600 -136,-520 L 136,-520 C 150,-600 150,-700 118,-768 C 70,-800 -70,-800 -118,-768 Z"
        fill={P.blouse}
        stroke={INK}
        strokeWidth={LW}
        strokeLinejoin="round"
      />
      <path d="M -118,-760 C -146,-690 -146,-600 -134,-526 L -100,-526 C -116,-600 -116,-690 -96,-770 Z" fill={P.blouseShade} />
      {flowers.map(([x, y], i) => (
        <g key={i} transform={`translate(${x},${y})`}>
          {[0, 72, 144, 216, 288].map((a) => (
            <circle key={a} cx={Math.cos((a * Math.PI) / 180) * 9} cy={Math.sin((a * Math.PI) / 180) * 9} r={6.5} fill={P.flower} />
          ))}
          <circle r={5} fill={P.band} />
        </g>
      ))}
      {/* escote */}
      <path d="M -60,-788 Q 0,-730 60,-788" fill={P.skin} stroke={INK} strokeWidth={6} />
      {/* delantal */}
      <path
        d="M -88,-700 L 88,-700 L 96,-540 C 126,-480 134,-360 124,-300 L -124,-300 C -134,-360 -126,-480 -96,-540 Z"
        fill={P.apron}
        stroke={INK}
        strokeWidth={LW}
        strokeLinejoin="round"
      />
      <path d="M -96,-540 C -126,-480 -134,-360 -124,-300 L -96,-300 C -104,-360 -100,-470 -76,-540 Z" fill={P.apronShade} />
      {/* volante azul */}
      <g transform="translate(0,-38)"><path d="M -128,-262 Q -112,-244 -96,-262 Q -80,-244 -64,-262 Q -48,-244 -32,-262 Q -16,-244 0,-262 Q 16,-244 32,-262 Q 48,-244 64,-262 Q 80,-244 96,-262 Q 112,-244 128,-262 L 130,-250 Q 112,-226 96,-244 Q 80,-226 64,-244 Q 48,-226 32,-244 Q 16,-226 0,-244 Q -16,-226 -32,-244 Q -48,-226 -64,-244 Q -80,-226 -96,-244 Q -112,-226 -130,-250 Z" fill={P.trim} stroke={INK} strokeWidth={5} strokeLinejoin="round" /></g>
      <path d="M -88,-700 L 88,-700" stroke={P.trim} strokeWidth={12} />
      <path d="M -96,-540 L 96,-540" stroke={P.trim} strokeWidth={10} />
      {/* bolsa con bordado de pupusa */}
      <rect x={-56} y={-468} width={112} height={84} rx={14} fill={P.apron} stroke={INK} strokeWidth={6} />
      <path d="M -56,-452 L 56,-452" stroke={P.trim} strokeWidth={8} />
      <ellipse cx={0} cy={-414} rx={26} ry={16} fill="#E9B872" stroke={INK} strokeWidth={4} />
      <path d="M -12,-418 q 6,-5 12,0 q 6,5 12,0" stroke="#A66A2C" strokeWidth={3} fill="none" />
      {/* tiras del delantal */}
      <path d="M -88,-700 L -58,-790 M 88,-700 L 58,-790" stroke={P.trim} strokeWidth={10} strokeLinecap="round" />
    </g>
  );

  const armsBehind = [pose.armRFront < 0.5 ? arm(1) : null, pose.armLFront < 0.5 ? arm(-1) : null];
  const armsFront = [pose.armRFront >= 0.5 ? arm(1) : null, pose.armLFront >= 0.5 ? arm(-1) : null];

  const sq = pose.squash;
  return (
    <g transform={`translate(0,${pose.jump}) scale(${1 / Math.sqrt(sq)},${sq})`}>
      {/* sombra en el piso */}
      <ellipse cx={pose.x * 0.3} cy={22 - pose.jump / sq} rx={190 * (1 + pose.jump / 900)} ry={30} fill="#000" opacity={0.28} />
      {leg(-1)}
      {leg(1)}
      <g transform={`translate(${pose.x + jit(23, 3)},${pose.bob})`}>
        {skirt}
        <g transform={`rotate(${pose.lean} 0 ${HIP_Y - 40})`}>
          {armsBehind}
          {torso}
          {head}
          {armsFront}
        </g>
      </g>
    </g>
  );
};

// Contornos no usados directamente pero exportados para otros rigs
export { LimbOutline };
