/**
 * Dibujo de los objetos narrativos (cartoon 2D: contorno negro grueso, colores planos,
 * sombra simple). Cada tipo es paramétrico: el aspecto viene de los datos (ObjectDef.look)
 * combinado con el estado actual. Animación determinista en función de t.
 */
import React from 'react';
import { noise, rand } from '../engine/anim';
import { BODY_FONT, HANDWRITING, OSWALD, TITLE_FONT, TYPEWRITER, ff } from '../engine/fonts';
import type { ObjectDef, ObjectLook, ObjectText } from './types';

const INK = '#1a120e';
const SW = 6;

const fill = (text: string, vars: Record<string, string>) => text.replace(/\{([a-z0-9_]+)\}/g, (m, k) => vars[k] ?? m);

/** Variables de texto que usa un objeto ({clave} en sus textos, firma o sello). */
export function objectVars(def: ObjectDef): string[] {
  const all = [def.look, ...Object.values(def.states ?? {})].flatMap((l) => [
    ...(l.texts ?? []).map((x) => x.text),
    ...(l.under?.texts ?? []).map((x) => x.text),
    l.signature?.text ?? '',
    l.stamp?.text ?? '',
  ]);
  return [...new Set(all.flatMap((x) => [...x.matchAll(/\{([a-z0-9_]+)\}/g)].map((m) => m[1])))];
}

/** Aspecto efectivo: base + estado (las claves del estado sustituyen a las de la base) con las variables aplicadas. */
export function lookFor(def: ObjectDef, state?: string | null, vars?: Record<string, string>): ObjectLook {
  const st = state ?? def.defaultState;
  const over = st ? def.states?.[st] : undefined;
  const L: ObjectLook = { ...def.look, ...(over ?? {}) };
  const v = { ...(def.vars ?? {}), ...(vars ?? {}) };
  const tx = (list?: ObjectText[]) => list?.map((x) => ({ ...x, text: fill(x.text, v) }));
  return {
    ...L,
    ...(L.texts ? { texts: tx(L.texts) } : {}),
    ...(L.under ? { under: { ...L.under, texts: tx(L.under.texts) ?? [] } } : {}),
    ...(L.signature ? { signature: { ...L.signature, text: fill(L.signature.text, v) } } : {}),
    ...(L.stamp ? { stamp: { ...L.stamp, text: fill(L.stamp.text, v) } } : {}),
  };
}

/** Caja que ocupa el objeto respecto de su origen (para encuadrarlo). */
export function objectBox(def: ObjectDef, look: ObjectLook = def.look): { x0: number; y0: number; x1: number; y1: number } {
  const { w, h } = def.size;
  if (def.kind === 'sign') {
    const post = look.postHeight ?? 0;
    return { x0: -w / 2 - 10, y0: -(post + h) - 10, x1: w / 2 + 10, y1: 6 };
  }
  if (def.kind === 'phone') {
    if (look.part === 'receiver') return { x0: -w * 0.6, y0: -40, x1: w * 0.6, y1: 40 };
    const y0 = (def.anchor ?? 'center') === 'bottom' ? -h : -h / 2;
    return { x0: -w * 0.62, y0: y0 - 72, x1: w * 0.62, y1: y0 + h };
  }
  if ((def.anchor ?? 'center') === 'bottom') return { x0: -w / 2, y0: -h, x1: w / 2, y1: 0 };
  return { x0: -w / 2, y0: -h / 2, x1: w / 2, y1: h / 2 };
}

const FONT: Record<NonNullable<ObjectText['font']>, string> = {
  typewriter: ff(TYPEWRITER),
  hand: ff(HANDWRITING),
  block: ff(OSWALD),
  title: ff(TITLE_FONT),
};

const Texts: React.FC<{ texts?: ObjectText[]; ink: string }> = ({ texts, ink }) => (
  <>
    {(texts ?? []).map((tx, i) => (
      <text
        key={i}
        x={tx.x}
        y={tx.y}
        fontFamily={FONT[tx.font ?? 'hand']}
        fontWeight={tx.font === 'block' || tx.font === 'title' ? 700 : 400}
        fontSize={tx.size ?? 28}
        fill={tx.color ?? ink}
        opacity={tx.opacity ?? 1}
        textAnchor={tx.align ?? 'start'}
        transform={tx.rot ? `rotate(${tx.rot},${tx.x},${tx.y})` : undefined}
        style={{ fontStyle: tx.font === 'hand' ? 'italic' : 'normal' }}
      >
        {tx.text}
      </text>
    ))}
  </>
);

/** Mezcla un color hex hacia otro (para envejecer papel). */
function mix(a: string, b: string, k: number): string {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * k).toString(16).padStart(2, '0')).join('');
}

/** Rúbrica determinista a partir del texto de la firma. */
function signaturePath(text: string, size: number): string {
  let d = `M 0,0`;
  let x = 0;
  const seed = [...text].reduce((a, c) => a + c.charCodeAt(0), 0);
  for (let i = 0; i < Math.max(4, text.length); i++) {
    const up = (rand(i, seed) - 0.5) * size * 1.2;
    x += size * (0.35 + rand(i + 9, seed) * 0.3);
    d += ` Q ${(x - size * 0.2).toFixed(1)},${(up - size * 0.6).toFixed(1)} ${x.toFixed(1)},${(up * 0.3).toFixed(1)}`;
  }
  d += ` L ${(x + size * 0.6).toFixed(1)},${(-size * 0.15).toFixed(1)} M ${(-size * 0.2).toFixed(1)},${(size * 0.35).toFixed(1)} L ${(x * 0.9).toFixed(1)},${(size * 0.2).toFixed(1)}`;
  return d;
}

// ---------------------------------------------------------------------------
// Tipos
// ---------------------------------------------------------------------------

const Sign: React.FC<{ def: ObjectDef; L: ObjectLook; uid: string }> = ({ def, L, uid }) => {
  const { w, h } = def.size;
  const post = L.postHeight ?? 0;
  const top = -(post + h);
  const shape = L.shape ?? 'rect';
  const tip = Math.min(h * 0.6, w * 0.18);
  const outline =
    shape === 'arrow-left'
      ? `M ${-w / 2},${top + h / 2} L ${-w / 2 + tip},${top} L ${w / 2},${top} L ${w / 2},${top + h} L ${-w / 2 + tip},${top + h} Z`
      : shape === 'arrow-right'
        ? `M ${w / 2},${top + h / 2} L ${w / 2 - tip},${top} L ${-w / 2},${top} L ${-w / 2},${top + h} L ${w / 2 - tip},${top + h} Z`
        : `M ${-w / 2},${top} L ${w / 2},${top} L ${w / 2},${top + h} L ${-w / 2},${top + h} Z`;
  const peel = L.peel ?? 0;
  // Manchas deterministas donde la pintura nueva se cayó y se ve la antigua.
  const patches = Array.from({ length: 9 }, (_, i) => ({
    cx: -w / 2 + rand(i, 3) * w,
    cy: top + rand(i, 7) * h,
    r: (0.12 + rand(i, 11) * 0.22) * h * peel * 1.6,
  })).filter((p) => p.r > 2);
  const ink = L.ink ?? INK;
  const pc = L.postColor ?? '#7A5233';
  return (
    <g>
      <ellipse cx={0} cy={4} rx={w * 0.22} ry={10} fill="#000" opacity={0.28} />
      {post > 0 && (
        <g>
          <rect x={-16} y={-post - 4} width={32} height={post + 4} fill={pc} stroke={INK} strokeWidth={SW} />
          <rect x={4} y={-post} width={8} height={post - 4} fill={mix(pc, '#000000', 0.35)} />
        </g>
      )}
      <defs>
        <clipPath id={`board-${uid}`}>
          <path d={outline} />
        </clipPath>
        <mask id={`peel-${uid}`}>
          <rect x={-w} y={top - 10} width={w * 2} height={h + 20} fill="#fff" />
          {patches.map((p, i) => (
            <ellipse key={i} cx={p.cx} cy={p.cy} rx={p.r * 1.4} ry={p.r} fill="#000" />
          ))}
        </mask>
      </defs>
      <g clipPath={`url(#board-${uid})`}>
        {/* pintura antigua */}
        {L.under && (
          <g>
            <rect x={-w / 2} y={top} width={w} height={h} fill={L.under.color} />
            <g transform={`translate(${-w / 2},${top})`}>
              <Texts texts={L.under.texts} ink={ink} />
            </g>
          </g>
        )}
        {/* pintura nueva, descascarada donde indica peel */}
        <g mask={peel > 0 ? `url(#peel-${uid})` : undefined}>
          <rect x={-w / 2} y={top} width={w} height={h} fill={L.color ?? '#E9E4D8'} />
          <rect x={-w / 2} y={top + h * 0.82} width={w} height={h * 0.18} fill={L.shade ?? mix(L.color ?? '#E9E4D8', '#000000', 0.18)} />
          <g transform={`translate(${-w / 2},${top})`}>
            <Texts texts={L.texts} ink={ink} />
          </g>
        </g>
        {/* letras antiguas que se transparentan a través de la pintura nueva */}
        {L.under && (L.bleed ?? 0) > 0 && (
          <g transform={`translate(${-w / 2},${top})`} opacity={L.bleed}>
            <Texts texts={L.under.texts.map((x) => ({ ...x, color: L.under!.color }))} ink={L.under.color} />
          </g>
        )}
        {/* grano de madera y desgaste */}
        {[0.3, 0.62].map((k) => (
          <line key={k} x1={-w / 2} y1={top + h * k} x2={w / 2} y2={top + h * k + 3} stroke={INK} strokeWidth={2} opacity={0.18} />
        ))}
      </g>
      <path d={outline} fill="none" stroke={INK} strokeWidth={SW + 1} strokeLinejoin="round" />
      {/* clavos */}
      {[-1, 1].map((s) => (
        <circle key={s} cx={s * w * 0.32} cy={top + h / 2} r={5} fill="#5d5a55" stroke={INK} strokeWidth={2} />
      ))}
    </g>
  );
};

const Paper: React.FC<{ def: ObjectDef; L: ObjectLook; uid: string }> = ({ def, L }) => {
  const { w, h } = def.size;
  const aged = L.aged ?? 0;
  const base = mix(L.color ?? '#F4F0E4', '#D9B96A', aged * 0.75);
  const edge = mix(base, '#8A6A30', 0.35 + aged * 0.3);
  const x0 = -w / 2;
  const y0 = (def.anchor ?? 'center') === 'bottom' ? -h : -h / 2;
  const ink = L.ink ?? '#2A2440';
  // borde superior rasgado (talonario) si torn
  const topEdge = L.torn
    ? Array.from({ length: 13 }, (_, i) => `L ${(x0 + (w / 12) * i).toFixed(1)},${(y0 + (i % 2 ? 6 : 0) + rand(i, 5) * 4).toFixed(1)}`).join(' ')
    : `L ${x0 + w},${y0}`;
  const outline = `M ${x0},${y0} ${topEdge} L ${x0 + w},${y0} L ${x0 + w},${y0 + h} L ${x0},${y0 + h} Z`;
  return (
    <g>
      <path d={outline} transform="translate(8,10)" fill="#000" opacity={0.25} />
      <path d={outline} fill={base} stroke={INK} strokeWidth={SW - 1} strokeLinejoin="round" />
      <rect x={x0 + 4} y={y0 + 4} width={w - 8} height={h - 8} fill="none" stroke={edge} strokeWidth={6 + aged * 8} opacity={0.5} />
      {L.ruled &&
        Array.from({ length: Math.floor((h - 40) / 34) }, (_, i) => (
          <line key={i} x1={x0 + 16} x2={x0 + w - 16} y1={y0 + 56 + i * 34} y2={y0 + 56 + i * 34} stroke="#7FA3C9" strokeWidth={2} opacity={0.55 - aged * 0.25} />
        ))}
      {L.fold && <line x1={x0} x2={x0 + w} y1={y0 + h / 2} y2={y0 + h / 2 + 2} stroke={edge} strokeWidth={3} opacity={0.7} />}
      {aged > 0.3 && (
        <g opacity={0.35 * aged}>
          <circle cx={x0 + w * 0.74} cy={y0 + h * 0.72} r={w * 0.13} fill="none" stroke="#8A5A22" strokeWidth={7} />
          <ellipse cx={x0 + w * 0.2} cy={y0 + h * 0.15} rx={w * 0.1} ry={h * 0.04} fill="#A8823F" />
        </g>
      )}
      <g transform={`translate(${x0},${y0})`}>
        <Texts texts={L.texts} ink={ink} />
        {L.stamp && (
          <g transform={`rotate(-12,${L.stamp.x},${L.stamp.y})`} opacity={0.75}>
            <rect x={L.stamp.x - 70} y={L.stamp.y - 30} width={140} height={46} rx={6} fill="none" stroke={L.stamp.color ?? '#B23A3A'} strokeWidth={5} />
            <text x={L.stamp.x} y={L.stamp.y + 2} textAnchor="middle" fontFamily={FONT.block} fontWeight={700} fontSize={26} fill={L.stamp.color ?? '#B23A3A'}>
              {L.stamp.text}
            </text>
          </g>
        )}
        {L.signature && (
          <g transform={`translate(${L.signature.x},${L.signature.y})`}>
            <path d={signaturePath(L.signature.text, L.signature.size ?? 30)} fill="none" stroke={ink} strokeWidth={3.5} strokeLinecap="round" />
          </g>
        )}
      </g>
    </g>
  );
};

const Cloth: React.FC<{ def: ObjectDef; L: ObjectLook; uid: string; t: number }> = ({ def, L, uid, t }) => {
  const { w, h } = def.size;
  const c = L.color ?? '#C8332E';
  const accent = L.accent ?? '#F1E7D2';
  const pose = L.pose ?? 'flat';
  const wind = noise(t * 1.6, 4) * 14;
  const pattern = (
    <g clipPath={`url(#cloth-${uid})`}>
      {L.pattern === 'stripes' &&
        Array.from({ length: 10 }, (_, i) => <rect key={i} x={-w + i * (w / 4)} y={-h * 2} width={w / 12} height={h * 4} fill={accent} opacity={0.85} transform="rotate(35)" />)}
      {L.pattern === 'dots' &&
        Array.from({ length: 30 }, (_, i) => <circle key={i} cx={-w / 2 + ((i % 6) + 0.5) * (w / 6)} cy={-h / 2 + (Math.floor(i / 6) + 0.5) * (h / 5)} r={Math.min(w, h) * 0.035} fill={accent} />)}
      {L.pattern === 'checks' &&
        Array.from({ length: 6 }, (_, i) => (
          <g key={i}>
            <rect x={-w / 2 + i * (w / 6)} y={-h} width={w / 14} height={h * 2} fill={accent} opacity={0.6} />
            <rect x={-w} y={-h / 2 + i * (h / 6)} width={w * 2} height={h / 14} fill={accent} opacity={0.6} />
          </g>
        ))}
    </g>
  );
  let shape: string;
  if (pose === 'folded') shape = `M ${-w * 0.25},${-h * 0.18} L ${w * 0.25},${-h * 0.2} L ${w * 0.27},${h * 0.18} L ${-w * 0.26},${h * 0.2} Z`;
  else if (pose === 'hanging') shape = `M ${-w * 0.2},${-h * 0.1} L ${w * 0.2},${-h * 0.1} Q ${w * 0.36 + wind * 0.4},${h * 0.3} ${w * 0.08 + wind},${h * 0.62} L ${-w * 0.1 + wind * 0.6},${h * 0.5} Q ${-w * 0.34},${h * 0.25} ${-w * 0.2},${-h * 0.1} Z`;
  else if (pose === 'tied') shape = `M ${-w * 0.18},${-h * 0.12} L ${w * 0.18},${-h * 0.12} L ${w * 0.18},${h * 0.12} L ${-w * 0.18},${h * 0.12} Z`;
  else shape = `M ${-w / 2},${-h / 2} Q 0,${-h / 2 - 8} ${w / 2},${-h / 2} L ${w / 2},${h / 2} Q 0,${h / 2 + 8} ${-w / 2},${h / 2} Z`;
  return (
    <g>
      <defs>
        <clipPath id={`cloth-${uid}`}>
          <path d={shape} />
        </clipPath>
      </defs>
      {pose === 'tied' && (
        <g>
          {/* dos puntas que ondean con el viento */}
          {[-1, 1].map((s) => {
            const sw = wind * (s === 1 ? 1 : 0.7);
            const d = `M ${s * w * 0.14},${h * 0.02} Q ${s * w * 0.5 + sw},${h * 0.2} ${s * w * 0.42 + sw * 1.6},${h * 0.62} L ${s * w * 0.24 + sw},${h * 0.5} Q ${s * w * 0.22},${h * 0.2} ${s * w * 0.04},${h * 0.08} Z`;
            return <path key={s} d={d} fill={c} stroke={INK} strokeWidth={SW - 1} strokeLinejoin="round" />;
          })}
          {/* banda alrededor del poste */}
          <rect x={-w * 0.3} y={-h * 0.08} width={w * 0.6} height={h * 0.16} rx={6} fill={c} stroke={INK} strokeWidth={SW - 1} />
        </g>
      )}
      <path d={shape} fill={c} stroke={INK} strokeWidth={SW - 1} strokeLinejoin="round" />
      {pattern}
      <path d={shape} fill="none" stroke={INK} strokeWidth={SW - 1} strokeLinejoin="round" />
      {pose === 'folded' && <line x1={-w * 0.25} y1={0} x2={w * 0.26} y2={-2} stroke={INK} strokeWidth={3} opacity={0.5} />}
      <g transform={`translate(${-w / 2},${-h / 2})`}>
        <Texts texts={L.texts} ink={L.ink ?? INK} />
      </g>
    </g>
  );
};

const Photo: React.FC<{ def: ObjectDef; L: ObjectLook }> = ({ def, L }) => {
  const { w, h } = def.size;
  const x0 = -w / 2;
  const y0 = (def.anchor ?? 'center') === 'bottom' ? -h : -h / 2;
  const sep = L.sepia ?? 0.7;
  const bg = mix('#B8B2A2', '#C69C5E', sep);
  const fg = mix('#3E3A34', '#4A2E14', sep);
  const m = w * 0.08;
  const iw = w - m * 2;
  const ih = h - m * 2 - h * 0.12;
  const pic = L.picture ?? 'portrait';
  const person = (cx: number, s: number) => (
    <g key={cx} transform={`translate(${cx},${y0 + m + ih}) scale(${s})`}>
      <path d="M -70,0 Q -70,-90 0,-95 Q 70,-90 70,0 Z" fill={fg} />
      <circle cx={0} cy={-135} r={42} fill={fg} />
    </g>
  );
  return (
    <g>
      <rect x={x0 + 8} y={y0 + 10} width={w} height={h} fill="#000" opacity={0.25} />
      <rect x={x0} y={y0} width={w} height={h} fill={mix(L.color ?? '#F2EEE3', '#D8C08A', L.aged ?? 0.3)} stroke={INK} strokeWidth={SW - 1} />
      <rect x={x0 + m} y={y0 + m} width={iw} height={ih} fill={bg} stroke={INK} strokeWidth={3} />
      <g clipPath="none">
        {pic === 'portrait' && person(0, iw / 200)}
        {pic === 'couple' && [person(-iw * 0.2, iw / 260), person(iw * 0.2, iw / 240)]}
        {pic === 'group' && [-0.3, 0, 0.3].map((k, i) => person(iw * k, iw / (300 + i * 20)))}
        {pic === 'house' && (
          <g transform={`translate(0,${y0 + m + ih})`}>
            <rect x={-iw * 0.3} y={-ih * 0.45} width={iw * 0.6} height={ih * 0.45} fill={fg} />
            <path d={`M ${-iw * 0.36},${-ih * 0.45} L 0,${-ih * 0.75} L ${iw * 0.36},${-ih * 0.45} Z`} fill={fg} />
            <rect x={-iw * 0.06} y={-ih * 0.22} width={iw * 0.12} height={ih * 0.22} fill={bg} />
          </g>
        )}
      </g>
      <g transform={`translate(${x0},${y0})`}>
        <Texts texts={L.texts} ink={L.ink ?? '#3A2A1A'} />
      </g>
    </g>
  );
};

const Phone: React.FC<{ def: ObjectDef; L: ObjectLook; t: number; since?: number }> = ({ def, L, t, since }) => {
  const { w, h } = def.size;
  // Recién colgado: el auricular baja a la horquilla, rebota y suelta un golpe visible.
  const landing = (L.receiver ?? 'on') === 'on' && since !== undefined && since < 0.35 ? since : null;
  const drop = landing === null ? 0 : landing < 0.12 ? -46 * (1 - landing / 0.12) : -8 * Math.sin(((landing - 0.12) / 0.23) * Math.PI) * (1 - (landing - 0.12) / 0.23);
  const c = L.color ?? '#2B2926';
  const shake = L.ringing ? Math.sin(t * 60) * 3 : 0;
  const y0 = (def.anchor ?? 'center') === 'bottom' ? -h : -h / 2;
  const handsetPath = `M ${-w * 0.55},0 C ${-w * 0.58},-28 ${-w * 0.36},-32 ${-w * 0.32},-14 L ${w * 0.32},-14 C ${w * 0.36},-32 ${w * 0.58},-28 ${w * 0.55},0 L ${w * 0.5},20 C ${w * 0.46},34 ${w * 0.3},34 ${w * 0.28},20 L ${-w * 0.28},20 C ${-w * 0.3},34 ${-w * 0.46},34 ${-w * 0.5},20 Z`;
  // Solo el auricular (en la mano): centrado en su origen.
  if (L.part === 'receiver') return <path d={handsetPath} transform="translate(0,-4)" fill={c} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />;
  return (
    <g transform={`translate(${shake},0)`}>
      <rect x={-w / 2 + 8} y={y0 + 10} width={w} height={h} rx={18} fill="#000" opacity={0.25} />
      <rect x={-w / 2} y={y0} width={w} height={h} rx={18} fill={c} stroke={INK} strokeWidth={SW} />
      <circle cx={0} cy={y0 + h * 0.62} r={w * 0.3} fill={L.accent ?? '#D9D2C2'} stroke={INK} strokeWidth={4} />
      {Array.from({ length: 10 }, (_, i) => {
        const a = (i / 10) * Math.PI * 1.6 + Math.PI * 0.7;
        return <circle key={i} cx={Math.cos(a) * w * 0.21} cy={y0 + h * 0.62 + Math.sin(a) * w * 0.21} r={w * 0.045} fill={c} />;
      })}
      {/* horquilla */}
      <rect x={-w * 0.46} y={y0 - 14} width={w * 0.14} height={24} rx={5} fill={c} stroke={INK} strokeWidth={4} />
      <rect x={w * 0.32} y={y0 - 14} width={w * 0.14} height={24} rx={5} fill={c} stroke={INK} strokeWidth={4} />
      {(L.receiver ?? 'on') === 'on' && (
        <g transform={`translate(0,${y0 - 30 + drop})`}>
          <path d={handsetPath} fill={c} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
        </g>
      )}
      {landing !== null && landing >= 0.1 && (
        <g opacity={1 - (landing - 0.1) / 0.25} stroke="#F2E6C8" strokeWidth={5} strokeLinecap="round">
          {[-1, 1].map((sd) => (
            <path key={sd} d={`M ${sd * w * 0.6},${y0 - 30} l ${sd * 26},-14 M ${sd * w * 0.62},${y0 - 8} l ${sd * 30},2`} />
          ))}
        </g>
      )}
      {L.ringing &&
        [1, 2].map((k) => (
          <g key={k} opacity={0.5 + 0.5 * Math.sin(t * 20 + k)}>
            <path d={`M ${-w * (0.62 + k * 0.12)},${y0 - 10} q -14,-20 0,-40`} fill="none" stroke="#F2E6C8" strokeWidth={5} strokeLinecap="round" />
            <path d={`M ${w * (0.62 + k * 0.12)},${y0 - 10} q 14,-20 0,-40`} fill="none" stroke="#F2E6C8" strokeWidth={5} strokeLinecap="round" />
          </g>
        ))}
      <g transform={`translate(${-w / 2},${y0})`}>
        <Texts texts={L.texts} ink={L.ink ?? '#F2EEE3'} />
      </g>
    </g>
  );
};

const Generic: React.FC<{ def: ObjectDef; L: ObjectLook }> = ({ def, L }) => {
  const { w, h } = def.size;
  const y0 = (def.anchor ?? 'center') === 'bottom' ? -h : -h / 2;
  return (
    <g transform={`translate(${-w / 2},${y0})`}>
      {(L.shapes ?? []).map((s, i) => {
        const p = { fill: s.fill, stroke: s.stroke ?? INK, strokeWidth: s.sw ?? SW - 1, strokeLinejoin: 'round' as const };
        if (s.type === 'rect') return <rect key={i} x={s.x ?? 0} y={s.y ?? 0} width={s.w ?? w} height={s.h ?? h} rx={s.r ?? 0} {...p} />;
        if (s.type === 'circle') return <circle key={i} cx={s.x ?? w / 2} cy={s.y ?? h / 2} r={s.r ?? Math.min(w, h) / 2} {...p} />;
        if (s.type === 'ellipse') return <ellipse key={i} cx={s.x ?? w / 2} cy={s.y ?? h / 2} rx={s.rx ?? w / 2} ry={s.ry ?? h / 2} {...p} />;
        return <path key={i} d={s.d ?? ''} {...p} />;
      })}
      <Texts texts={L.texts} ink={L.ink ?? INK} />
    </g>
  );
};

/** Dibuja un objeto en su origen (pie o centro según `anchor`). */
export const NarrativeObject: React.FC<{ def: ObjectDef; state?: string | null; t: number; uid: string; vars?: Record<string, string>; since?: number }> = ({ def, state, t, uid, vars, since }) => {
  const L = lookFor(def, state, vars);
  if (L.visible === false) return null;
  switch (def.kind) {
    case 'sign':
      return <Sign def={def} L={L} uid={uid} />;
    case 'paper':
      return <Paper def={def} L={L} uid={uid} />;
    case 'cloth':
      return <Cloth def={def} L={L} uid={uid} t={t} />;
    case 'photo':
      return <Photo def={def} L={L} />;
    case 'phone':
      return <Phone def={def} L={L} t={t} since={since} />;
    default:
      return <Generic def={def} L={L} />;
  }
};
