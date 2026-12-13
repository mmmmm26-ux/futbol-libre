/** Estado de un objeto narrativo en el instante t (posición interpolada, estado y visibilidad por pasos). */
import { ease, lerp } from '../engine/anim';
import type { ResolvedObject } from '../engine/types';

export interface ObjectFrame {
  x: number;
  y: number;
  scale: number;
  rot: number;
  z: number;
  state: string | null;
  visible: boolean;
  /** Segundos desde el último cambio de estado (para animaciones de transición). */
  sinceState: number;
}

export function sampleObject(o: ResolvedObject, t: number): ObjectFrame {
  const f: ObjectFrame = { x: o.x, y: o.y, scale: o.scale, rot: o.rot, z: o.z, state: o.state, visible: o.visible, sinceState: Infinity };
  for (const k of o.track) {
    if (k.t > t) break;
    const d = k.duration ?? 0;
    const p = d > 0 ? ease(k.ease ?? 'inOut', Math.min(1, (t - k.t) / d)) : 1;
    if (k.x !== undefined) f.x = lerp(f.x, k.x, p);
    if (k.y !== undefined) f.y = lerp(f.y, k.y, p);
    if (k.rot !== undefined) f.rot = lerp(f.rot, k.rot, p);
    if (k.scale !== undefined) f.scale = lerp(f.scale, k.scale, p);
    if (k.z !== undefined) f.z = k.z;
    if (k.state !== undefined) {
      f.state = k.state;
      f.sinceState = t - k.t;
    }
    if (k.visible !== undefined) f.visible = k.visible;
  }
  return f;
}
