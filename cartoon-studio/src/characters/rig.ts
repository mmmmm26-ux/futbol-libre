/**
 * Rig 2D genérico para personajes humanoides.
 * Cada articulación es un ángulo independiente; la cara es un conjunto de
 * parámetros (párpados, pupilas, cejas, boca) que se mezclan suavemente.
 *
 * Convención de brazos: los números describen el brazo derecho de pantalla (R)
 * en grados SVG; el brazo izquierdo (L) usa los mismos números espejados, así que
 * un mismo valor produce poses simétricas.
 *   shoulder: 0 = colgando; negativo = se abre hacia afuera / arriba (-90 horizontal, -170 arriba)
 *   elbow: positivo = el antebrazo se dobla hacia el centro del cuerpo
 */
export type HandShape = 'open' | 'fist' | 'grip' | 'point' | 'relaxed';

export interface Pose {
  x: number; // desplazamiento extra del cuerpo (balanceo)
  bob: number; // desplazamiento vertical del torso (negativo = arriba)
  jump: number; // desplazamiento vertical de todo el cuerpo
  lean: number; // inclinación del torso (grados)
  squash: number; // 1 = normal (<1 aplasta, >1 estira)
  headTilt: number;
  headTurn: number; // -1..1 giro aparente de la cabeza
  headUp: number; // -1..1 mirar abajo/arriba
  shoulderR: number;
  elbowR: number;
  wristR: number;
  shoulderL: number;
  elbowL: number;
  wristL: number;
  handR: HandShape;
  handL: HandShape;
  armRFront: number; // 1 = brazo delante del torso
  armLFront: number;
  hipR: number; // positivo = pierna hacia +x
  kneeR: number; // positivo = rodilla doblada
  hipL: number;
  kneeL: number;
  tremble: number; // 0..1 temblor de miedo
}

export interface Face {
  lidR: number; // apertura de párpado 0 (cerrado) .. 1 normal .. 1.4 desorbitado
  lidL: number;
  lowerLid: number; // 0..1 párpado inferior (sonrisa/sospecha)
  pupilX: number; // -1..1
  pupilY: number;
  pupilScale: number; // 1 normal, <1 terror
  browR: number; // -1 (fruncida abajo) .. 1 (arriba)
  browL: number;
  browAngleR: number; // grados: + preocupación (interior arriba), - enfado
  browAngleL: number;
  mood: number; // -1 triste .. 1 sonrisa
  jaw: number; // apertura extra de boca 0..1
  mouthWide: number; // 0..1
  teeth: number; // 0..1 dientes apretados visibles
  blush: number;
  sweat: number;
  pale: number; // 0..1 palidez (miedo)
}

export const DEFAULT_POSE: Pose = {
  x: 0,
  bob: 0,
  jump: 0,
  lean: 0,
  squash: 1,
  headTilt: 0,
  headTurn: 0,
  headUp: 0,
  shoulderR: -10,
  elbowR: 12,
  wristR: 0,
  shoulderL: -10,
  elbowL: 12,
  wristL: 0,
  handR: 'relaxed',
  handL: 'relaxed',
  armRFront: 1,
  armLFront: 1,
  hipR: 0,
  kneeR: 0,
  hipL: 0,
  kneeL: 0,
  tremble: 0,
};

export const DEFAULT_FACE: Face = {
  lidR: 1,
  lidL: 1,
  lowerLid: 0,
  pupilX: 0,
  pupilY: 0,
  pupilScale: 1,
  browR: 0,
  browL: 0,
  browAngleR: 0,
  browAngleL: 0,
  mood: 0.2,
  jaw: 0,
  mouthWide: 0,
  teeth: 0,
  blush: 0.5,
  sweat: 0,
  pale: 0,
};

export const EXPRESSIONS: Record<string, Partial<Face>> = {
  neutral: {},
  tired: { lidR: 0.55, lidL: 0.55, browR: -0.2, browL: -0.2, browAngleR: 8, browAngleL: 8, mood: -0.1 },
  content: { lidR: 0.8, lidL: 0.8, lowerLid: 0.35, mood: 0.8, blush: 0.8 },
  smile: { mood: 1, lowerLid: 0.3, browR: 0.25, browL: 0.25, blush: 0.9 },
  annoyed: { lidR: 0.6, lidL: 0.7, browR: -0.4, browL: -0.2, browAngleR: -12, browAngleL: -6, mood: -0.4 },
  surprised: { lidR: 1.25, lidL: 1.25, browR: 0.9, browL: 0.9, pupilScale: 0.85, mood: -0.1, jaw: 0.35 },
  confused: { lidR: 1.05, lidL: 0.8, browR: 0.8, browL: -0.3, browAngleR: 12, browAngleL: -10, mood: -0.3 },
  scared: {
    lidR: 1.3, lidL: 1.3, browR: 0.8, browL: 0.8, browAngleR: 22, browAngleL: 22,
    pupilScale: 0.6, mood: -0.8, jaw: 0.2, teeth: 0.4, sweat: 0.6, pale: 0.35, blush: 0,
  },
  terrified: {
    lidR: 1.42, lidL: 1.42, browR: 1, browL: 1, browAngleR: 28, browAngleL: 28,
    pupilScale: 0.42, mood: -1, jaw: 0.65, mouthWide: 0.4, sweat: 1, pale: 0.6, blush: 0,
  },
  frozen: {
    lidR: 1.38, lidL: 1.38, browR: 0.95, browL: 0.95, browAngleR: 18, browAngleL: 18,
    pupilScale: 0.38, mood: -0.6, jaw: 0.1, teeth: 0.6, sweat: 0.8, pale: 0.55, blush: 0,
  },
  suspicious: { lidR: 0.5, lidL: 0.75, lowerLid: 0.4, browR: -0.5, browL: 0.3, browAngleR: -14, browAngleL: 6, mood: -0.3 },
  sad: { lidR: 0.7, lidL: 0.7, browR: 0.3, browL: 0.3, browAngleR: 25, browAngleL: 25, mood: -0.7 },
  grim: { lidR: 0.72, lidL: 0.72, lowerLid: 0.25, browR: -0.55, browL: -0.55, browAngleR: -10, browAngleL: -10, mood: -0.35 },
  worried: { lidR: 1.05, lidL: 1.05, browR: 0.45, browL: 0.45, browAngleR: 20, browAngleL: 20, mood: -0.45, pale: 0.15 },
  shouting: {
    lidR: 1.2, lidL: 1.2, browR: 0.7, browL: 0.7, browAngleR: 24, browAngleL: 24,
    pupilScale: 0.55, mood: -0.9, jaw: 0.9, mouthWide: 0.6, sweat: 0.8, pale: 0.4,
  },
};

/** Forma de boca: semiancho, apertura superior/inferior, dientes. */
export interface MouthShape {
  w: number;
  top: number;
  bot: number;
  teeth: number;
  round: number;
}

export const VISEMES: Record<string, MouthShape> = {
  X: { w: 34, top: 0, bot: 0, teeth: 0, round: 0 },
  M: { w: 30, top: 0, bot: 0, teeth: 0, round: 0.2 },
  A: { w: 36, top: 16, bot: 44, teeth: 0.6, round: 0.3 },
  E: { w: 40, top: 12, bot: 26, teeth: 0.8, round: 0.1 },
  I: { w: 42, top: 8, bot: 15, teeth: 1, round: 0 },
  O: { w: 25, top: 20, bot: 32, teeth: 0.2, round: 1 },
  U: { w: 17, top: 12, bot: 16, teeth: 0, round: 1 },
  F: { w: 34, top: 5, bot: 9, teeth: 1, round: 0 },
  C: { w: 34, top: 7, bot: 15, teeth: 0.7, round: 0.2 },
};

export function lerpNum(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

export function blendRecord<T extends object>(a: T, b: T, t: number): T {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const out = { ...a } as Record<string, unknown>;
  for (const k of Object.keys(b) as (keyof T)[]) {
    const va = a[k] as unknown;
    const vb = b[k] as unknown;
    if (typeof va === 'number' && typeof vb === 'number') out[k as string] = lerpNum(va, vb, t);
    else out[k as string] = t < 0.5 ? va : vb;
  }
  return out as T;
}

export function blendMouth(a: MouthShape, b: MouthShape, t: number): MouthShape {
  return blendRecord(a, b, t);
}
