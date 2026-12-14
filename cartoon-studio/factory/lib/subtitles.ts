/**
 * Exporta los subtítulos del timeline real (tiempos por palabra de ElevenLabs) a SRT y WebVTT.
 * No llama a ninguna API: lee timeline.json. Sirve para subir subtítulos cerrados (YouTube,
 * Facebook) y como respaldo de accesibilidad; el video ya lleva los subtítulos quemados.
 */
import type { Timeline } from '../../src/engine/types';

export interface Cue {
  start: number;
  end: number;
  text: string;
  speaker: string;
}

const MAX_CHARS = 42; // una línea legible en vertical
const MAX_SECONDS = 3.2;

type W = { text: string; start: number; end: number };
const joined = (ws: W[]) => ws.map((w) => w.text).join(' ');
const fits = (ws: W[]) => joined(ws).length <= MAX_CHARS && ws[ws.length - 1].end - ws[0].start <= MAX_SECONDS;

/** Parte una frase demasiado larga en trozos de longitud parecida (sin dejar palabras huérfanas). */
function balance(ws: W[]): W[][] {
  if (fits(ws)) return [ws];
  const n = Math.max(2, Math.ceil(joined(ws).length / MAX_CHARS), Math.ceil((ws[ws.length - 1].end - ws[0].start) / MAX_SECONDS));
  const target = joined(ws).length / n;
  const out: W[][] = [];
  let cur: W[] = [];
  for (const w of ws) {
    if (cur.length && joined([...cur, w]).length > target + 4 && out.length < n - 1) {
      out.push(cur);
      cur = [];
    }
    cur.push(w);
  }
  out.push(cur);
  return out;
}

/** Agrupa las palabras de cada línea en bloques cortos: corta en la puntuación y equilibra lo largo. */
export function buildCues(tl: Pick<Timeline, 'lines'>): Cue[] {
  const cues: Cue[] = [];
  for (const line of tl.lines) {
    const words: W[] = line.words?.length ? line.words : [{ text: line.text, start: line.start, end: line.end }];
    // 1) frases terminadas en puntuación
    const phrases: W[][] = [];
    let cur: W[] = [];
    for (const w of words) {
      cur.push(w);
      if (/([.!?…,]|\.\.\.)$/.test(w.text)) {
        phrases.push(cur);
        cur = [];
      }
    }
    if (cur.length) phrases.push(cur);
    // 2) unir frases cortas consecutivas mientras quepan
    const merged: W[][] = [];
    for (const ph of phrases) {
      const last = merged[merged.length - 1];
      if (last && fits([...last, ...ph]) && (joined(last).length < 18 || joined(ph).length < 12)) merged[merged.length - 1] = [...last, ...ph];
      else merged.push(ph);
    }
    // 3) equilibrar las que sigan siendo largas
    for (const ph of merged) for (const part of balance(ph)) cues.push({ start: part[0].start, end: part[part.length - 1].end, text: joined(part), speaker: line.speaker });
  }
  // Duración mínima legible sin pisar el bloque siguiente.
  for (let i = 0; i < cues.length; i++) {
    const nextStart = cues[i + 1]?.start ?? Infinity;
    cues[i].end = Math.min(Math.max(cues[i].end, cues[i].start + 0.8), nextStart - 0.01);
  }
  return cues;
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');
function stamp(t: number, sep: ',' | '.') {
  const ms = Math.max(0, Math.round(t * 1000));
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}${sep}${pad(ms % 1000, 3)}`;
}

export function toSrt(cues: Cue[]): string {
  return cues.map((c, i) => `${i + 1}\n${stamp(c.start, ',')} --> ${stamp(c.end, ',')}\n${c.text}\n`).join('\n');
}

export function toVtt(cues: Cue[], names: Record<string, string> = {}): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return 'WEBVTT\n\n' + cues.map((c) => `${stamp(c.start, '.')} --> ${stamp(c.end, '.')}\n<v ${esc(names[c.speaker] ?? c.speaker)}>${esc(c.text)}\n`).join('\n');
}
