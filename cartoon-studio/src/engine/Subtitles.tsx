/** Subtítulos sincronizados palabra por palabra con las marcas de tiempo de ElevenLabs. */
import React, { useMemo } from 'react';
import { clamp, ease, noise } from './anim';
import { BODY_FONT } from './fonts';
import type { ResolvedLine, Word } from './types';

interface Chunk {
  words: Word[];
  start: number;
  end: number;
  line: ResolvedLine;
}

export function buildChunks(lines: ResolvedLine[]): Chunk[] {
  const chunks: Chunk[] = [];
  for (const line of lines) {
    if (!line.subtitle) continue;
    let cur: Word[] = [];
    const flush = () => {
      if (!cur.length) return;
      chunks.push({ words: cur, start: cur[0].start - 0.08, end: cur[cur.length - 1].end + 0.25, line });
      cur = [];
    };
    for (const w of line.words) {
      cur.push(w);
      const len = cur.map((x) => x.text).join(' ').length;
      if (/[.,;:?!…]$/.test(w.text) || cur.length >= 4 || len > 20) flush();
    }
    flush();
  }
  // un bloque termina cuando empieza el siguiente
  for (let i = 0; i < chunks.length - 1; i++) {
    if (chunks[i + 1].start < chunks[i].end) chunks[i].end = chunks[i + 1].start;
  }
  return chunks;
}

export const Subtitles: React.FC<{ t: number; lines: ResolvedLine[]; position: 'bottom' | 'top' | 'center' | 'none' }> = ({
  t,
  lines,
  position,
}) => {
  const chunks = useMemo(() => buildChunks(lines), [lines]);
  if (position === 'none') return null;
  const c = chunks.find((ch) => t >= ch.start && t < ch.end);
  if (!c) return null;
  const k = ease('back', clamp((t - c.start) / 0.16));
  const eerie = c.line.style === 'eerie';
  const top = position === 'top' ? 230 : position === 'center' ? 880 : 1430;
  return (
    <div
      style={{
        position: 'absolute',
        left: 50,
        right: 50,
        top,
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'center',
        
        transform: `scale(${0.7 + 0.3 * k})`,
        opacity: clamp(k * 1.5),
      }}
    >
      {c.words.map((w, i) => {
        const active = t >= w.start - 0.03 && t < w.end + 0.05;
        const said = t >= w.start;
        const jx = eerie ? noise(t * 18, i) * 3 : 0;
        const jy = eerie ? noise(t * 18, i + 9) * 3 : 0;
        return (
          <span
            key={i}
            style={{
              fontFamily: BODY_FONT,
              fontWeight: 800,
              fontSize: 82,
              lineHeight: 1.05,
              color: active ? c.line.color : said ? '#FFFFFF' : 'rgba(255,255,255,0.92)',
              WebkitTextStroke: '14px #1a120e',
              paintOrder: 'stroke fill',
              textShadow: eerie
                ? `0 0 28px ${c.line.color}, 6px 7px 0 #000`
                : '6px 7px 0 #000',
              display: 'inline-block',
              margin: '0 20px 6px',
              transform: `translate(${jx}px,${jy}px) scale(${active ? 1.07 : 1}) rotate(${active ? -2 : 0}deg)`,
              textTransform: 'uppercase',
            }}
          >
            {w.text}
          </span>
        );
      })}
    </div>
  );
};
