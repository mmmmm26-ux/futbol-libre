/** Subtítulos sincronizados palabra por palabra con las marcas de tiempo de ElevenLabs. */
import React, { useMemo } from 'react';
import { clamp, ease, noise } from './anim';
import { BODY_FONT, ff } from './fonts';
import type { ResolvedLine, SeriesStyle, Word } from './types';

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

const norm = (w: string) =>
  w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ]/g, '');

export const Subtitles: React.FC<{
  t: number;
  lines: ResolvedLine[];
  position: 'bottom' | 'top' | 'center' | 'none';
  style?: SeriesStyle;
}> = ({ t, lines, position, style = {} }) => {
  const chunks = useMemo(() => buildChunks(lines), [lines]);
  if (position === 'none') return null;
  const c = chunks.find((ch) => t >= ch.start && t < ch.end);
  if (!c) return null;
  const k = ease('back', clamp((t - c.start) / 0.16));
  const eerie = c.line.style === 'eerie';
  const noir = style.look === 'noir1920';
  const font = style.subtitleFont ?? BODY_FONT;
  const size = style.subtitleSize ?? 82;
  const emph = style.emphasisColor ?? '#FF4D4D';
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
        alignItems: 'baseline',
        transform: `scale(${0.7 + 0.3 * k})`,
        opacity: clamp(k * 1.5),
      }}
    >
      {c.words.map((w, i) => {
        const active = t >= w.start - 0.03 && t < w.end + 0.05;
        const said = t >= w.start;
        const isEmph = c.line.emphasis.includes(norm(w.text));
        const jx = eerie ? noise(t * 18, i) * 3 : 0;
        const jy = eerie ? noise(t * 18, i + 9) * 3 : 0;
        // palabra clave: aparece con golpe de escala y queda en color de énfasis
        const pop = isEmph && said ? 1 + 0.25 * Math.exp(-(t - w.start) * 10) : 1;
        const color = isEmph && said ? emph : active ? c.line.color : said ? '#FFFFFF' : noir ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.92)';
        return (
          <span
            key={i}
            style={{
              fontFamily: ff(font),
              fontWeight: noir ? 700 : 800,
              fontSize: isEmph ? size * 1.22 : size,
              lineHeight: 1.08,
              letterSpacing: noir ? 1 : 0,
              color,
              WebkitTextStroke: noir ? '10px #000' : '14px #1a120e',
              paintOrder: 'stroke fill',
              textShadow: eerie
                ? `0 0 28px ${c.line.color}, 6px 7px 0 #000`
                : isEmph && said
                  ? `0 0 30px ${emph}88, 5px 6px 0 #000`
                  : '6px 7px 0 #000',
              display: 'inline-block',
              margin: noir ? (isEmph ? '0 30px 4px' : '0 18px 4px') : '0 20px 6px',
              transformOrigin: '50% 80%',
              transform: `translate(${jx}px,${jy}px) scale(${(active ? 1.07 : 1) * pop}) rotate(${active && !noir ? -2 : 0}deg)`,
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
