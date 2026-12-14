/** Evalúa la pista de un actor (acciones, expresiones, mirada, desplazamientos, lip-sync) en el instante t. */
import { runAction } from '../characters/actions';
import {
  DEFAULT_FACE,
  DEFAULT_POSE,
  EXPRESSIONS,
  VISEMES,
  blendMouth,
  blendRecord,
  type Face,
  type MouthShape,
  type Pose,
} from '../characters/rig';
import { clamp, ease, lerp, noise, rand } from './anim';
import type { ResolvedActor, ResolvedLine, ResolvedTrackItem } from './types';

export interface ActorFrame {
  x: number;
  y: number;
  scale: number;
  facing: 1 | -1;
  z: number;
  pose: Pose;
  face: Face;
  mouth: MouthShape;
  hold: { R?: string | null; L?: string | null };
  talking: boolean;
}

interface Seg {
  name: string;
  start: number;
  blend: number;
  params: Record<string, number | string | boolean>;
}

function segments(items: ResolvedTrackItem[], key: 'action' | 'expression', fallback: string): Seg[] {
  const segs: Seg[] = [{ name: fallback, start: -1e9, blend: 0, params: {} }];
  const list = items.filter((i) => i[key] !== undefined);
  list.forEach((it, idx) => {
    segs.push({
      name: it[key] as string,
      start: it.t,
      blend: it.blend ?? (key === 'action' ? 0.25 : 0.18),
      params: it.params ?? {},
    });
    const next = list[idx + 1];
    if (it.until !== null && (!next || next.t > it.until)) {
      segs.push({ name: fallback, start: it.until, blend: it.blend ?? 0.3, params: {} });
    }
  });
  return segs;
}

function activeIndex(segs: Seg[], t: number) {
  let i = 0;
  while (i < segs.length - 1 && segs[i + 1].start <= t) i++;
  return i;
}

function poseAt(segs: Seg[], i: number, t: number): { pose: Pose; face: Partial<Face> } {
  const s = segs[i];
  const out = runAction(s.name, Math.max(0, t - s.start), s.params);
  const tremble = typeof s.params.tremble === 'number' ? (s.params.tremble as number) : undefined;
  const pose = { ...DEFAULT_POSE, ...out.pose };
  if (tremble !== undefined) pose.tremble = Math.max(pose.tremble, tremble);
  return { pose, face: out.face ?? {} };
}

function lastValue<T>(items: ResolvedTrackItem[], t: number, pick: (i: ResolvedTrackItem) => T | undefined, def: T): T {
  let v = def;
  for (const it of items) {
    if (it.t > t) break;
    const x = pick(it);
    if (x !== undefined) v = x;
  }
  return v;
}

export function evalActor(actor: ResolvedActor, t: number, lines: ResolvedLine[]): ActorFrame {
  const tr = actor.track;

  // --- posición ---
  let x = actor.x;
  let y = actor.y;
  for (const it of tr) {
    if (!it.moveTo || it.t > t) continue;
    const d = it.duration ?? 1;
    const p = ease(it.ease ?? 'inOut', (t - it.t) / d);
    x = lerp(x, it.moveTo.x, p);
    y = lerp(y, it.moveTo.y, p);
  }
  const facing = lastValue(tr, t, (i) => i.facing, actor.facing);
  const z = lastValue(tr, t, (i) => i.z, actor.z);
  const hold: ActorFrame['hold'] = {};
  for (const it of tr) {
    if (it.t > t) break;
    if (it.hold !== undefined) hold[it.holdHand ?? 'R'] = it.hold;
  }

  // --- acciones con fundido ---
  const aSegs = segments(tr, 'action', 'idle');
  const ai = activeIndex(aSegs, t);
  let { pose, face: actionFace } = poseAt(aSegs, ai, t);
  const aw = aSegs[ai].blend > 0 ? ease('inOut', (t - aSegs[ai].start) / aSegs[ai].blend) : 1;
  if (aw < 1 && ai > 0) {
    const prev = poseAt(aSegs, ai - 1, t);
    pose = blendRecord(prev.pose, pose, aw);
    actionFace = blendRecord({ ...prev.face }, { ...prev.face, ...actionFace }, aw);
  }

  // --- expresión ---
  const eSegs = segments(tr, 'expression', 'neutral');
  const ei = activeIndex(eSegs, t);
  const exprFace = (i: number) => ({ ...DEFAULT_FACE, ...(EXPRESSIONS[eSegs[i].name] ?? {}) });
  let face = exprFace(ei);
  const ew = eSegs[ei].blend > 0 ? ease('out', (t - eSegs[ei].start) / eSegs[ei].blend) : 1;
  if (ew < 1 && ei > 0) face = blendRecord(exprFace(ei - 1), face, ew);
  face = { ...face, ...actionFace };

  // --- mirada ---
  const lookItems = tr.filter((i) => i.look !== undefined && i.t <= t);
  const lookIt = lookItems[lookItems.length - 1];
  if (lookIt && lookIt.look) {
    const k = ease('out', (t - lookIt.t) / 0.25);
    let lx = 0;
    let ly = 0;
    if (lookIt.look !== 'camera') {
      const hx = x;
      const hy = y - 950 * actor.scale;
      lx = clamp(((lookIt.look[0] - hx) / 420) * facing, -1, 1);
      ly = clamp((lookIt.look[1] - hy) / 420, -1, 1);
    }
    face.pupilX = lerp(face.pupilX, lx, k);
    face.pupilY = lerp(face.pupilY, ly, k);
    pose.headTurn = lerp(pose.headTurn, pose.headTurn + lx * 0.45, k);
    pose.headUp = lerp(pose.headUp, pose.headUp - ly * 0.35, k);
  }

  // --- parpadeo automático ---
  if (face.lidR < 1.2) {
    const seed = actor.id.length * 3.1;
    let b = 0.8 + rand(0, seed) * 2;
    let i = 1;
    while (b <= t) {
      const k = (t - b) / 0.14;
      if (k <= 1) {
        const c = 1 - Math.sin(k * Math.PI);
        face.lidR *= c;
        face.lidL *= c;
      }
      b += 2.6 + rand(i, seed) * 2.4;
      i++;
    }
  }

  // --- lip-sync con las marcas de tiempo reales de ElevenLabs ---
  let mouth = VISEMES.X;
  let talking = false;
  const line = lines.find((l) => l.character === actor.character && t >= l.start - 0.02 && t <= l.end + 0.08);
  if (line && line.visemes.length) {
    talking = true;
    const vs = line.visemes;
    let i = 0;
    while (i < vs.length - 1 && vs[i + 1].t <= t) i++;
    const cur = VISEMES[vs[i].v] ?? VISEMES.X;
    const prev = i > 0 ? VISEMES[vs[i - 1].v] ?? VISEMES.X : VISEMES.X;
    const k = clamp((t - vs[i].t) / 0.06);
    mouth = t < vs[0].t ? VISEMES.X : blendMouth(prev, cur, k);
    // gesto de cabeza al hablar
    pose.headTilt += noise(t * 3.2, 7) * 3.5;
    pose.headUp += noise(t * 2.4, 9) * 0.08;
    pose.bob += Math.abs(noise(t * 5, 3)) * 3;
  }
  mouth = {
    ...mouth,
    top: mouth.top + face.jaw * 10,
    bot: mouth.bot + face.jaw * 52,
    w: mouth.w + face.mouthWide * 14 - face.jaw * 4,
    teeth: Math.max(mouth.teeth, face.teeth),
  };

  return { x, y, scale: actor.scale, facing, z, pose, face, mouth, hold, talking };
}
