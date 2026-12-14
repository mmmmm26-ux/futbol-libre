import type { Ease, ResolvedStateKey } from './types';

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => t * t * (3 - 2 * t);

export function ease(name: Ease | undefined, t: number): number {
  t = clamp(t);
  switch (name) {
    case 'linear':
      return t;
    case 'in':
      return t * t * t;
    case 'out':
      return 1 - Math.pow(1 - t, 3);
    case 'back': {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    }
    case 'elastic': {
      if (t === 0 || t === 1) return t;
      return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
    }
    case 'step':
      return t < 1 ? 0 : 1;
    case 'inOut':
    default:
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }
}

/** Progreso 0..1 de t dentro de [a, b] con easing. */
export function prog(t: number, a: number, b: number, e: Ease = 'inOut') {
  if (b <= a) return t >= a ? 1 : 0;
  return ease(e, (t - a) / (b - a));
}

/** Ruido 1D suave y determinista (value noise). */
function hash(n: number) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
export function noise(x: number, seed = 0): number {
  const i = Math.floor(x);
  const f = x - i;
  const a = hash(i + seed * 57.3);
  const b = hash(i + 1 + seed * 57.3);
  return lerp(a, b, smooth(f)) * 2 - 1;
}
export const rand = (i: number, seed = 0) => hash(i * 13.37 + seed * 7.77);

/** Pulso de rebote amortiguado tras un evento en t0 (para golpes, impactos). */
export function impulse(t: number, t0: number, decay = 6, freq = 14) {
  const d = t - t0;
  if (d < 0) return 0;
  return Math.exp(-d * decay) * Math.cos(d * freq);
}

/** Envolvente de ataque/caída tras un evento. */
export function bump(t: number, t0: number, attack = 0.05, release = 0.4) {
  const d = t - t0;
  if (d < 0) return 0;
  if (d < attack) return d / attack;
  return Math.exp(-(d - attack) / release);
}

/** Muestrea keyframes numéricos genéricos {t, ...valores}. */
export function sampleKeys<K extends { t: number; ease?: Ease }>(
  keys: K[],
  t: number,
  fields: (keyof K)[],
): Record<string, number> {
  const out: Record<string, number> = {};
  if (keys.length === 0) return out;
  let i = 0;
  while (i < keys.length - 1 && keys[i + 1].t <= t) i++;
  const a = keys[i];
  const b = keys[i + 1];
  if (!b || t <= a.t) {
    const k = t < keys[0].t ? keys[0] : a;
    for (const f of fields) out[f as string] = k[f] as unknown as number;
    return out;
  }
  const p = ease(b.ease, (t - a.t) / (b.t - a.t));
  for (const f of fields) out[f as string] = lerp(a[f] as unknown as number, b[f] as unknown as number, p);
  return out;
}

/**
 * Estado de un set en t: cada clave toma el último valor definido; los números
 * se interpolan durante `blend` segundos desde el valor anterior.
 */
export function sampleState(keys: ResolvedStateKey[], t: number) {
  const cur: Record<string, number | string | boolean> = {};
  const changedAt: Record<string, number> = {};
  for (const k of keys) {
    if (k.t > t) break;
    for (const [name, v] of Object.entries(k.values)) {
      const prev = cur[name];
      if (typeof v === 'number' && typeof prev === 'number' && k.blend > 0) {
        const p = ease(k.ease, (t - k.t) / k.blend);
        cur[name] = lerp(prev, v, p);
      } else {
        cur[name] = v;
      }
      changedAt[name] = k.t;
    }
  }
  return {
    num: (name: string, def = 0) => {
      const v = cur[name];
      return typeof v === 'number' ? v : typeof v === 'boolean' ? (v ? 1 : 0) : def;
    },
    str: (name: string, def = '') => {
      const v = cur[name];
      return typeof v === 'string' ? v : def;
    },
    /** Tiempo en que la clave cambió por última vez (para animaciones de evento). */
    since: (name: string) => (name in changedAt ? t - changedAt[name] : Infinity),
    /** Todos los instantes en que se activó una clave (para eventos repetidos). */
    events: (name: string) => keys.filter((k) => name in k.values && k.values[name]).map((k) => k.t),
  };
}
export type SetState = ReturnType<typeof sampleState>;
