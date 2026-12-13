/**
 * Memoria de continuidad de una serie.
 *
 * - series/<serie>/votos.json: fuente de verdad de los resultados de votación (los registra una persona).
 * - series/<serie>/continuidad.json: DERIVADO de los guiones + votos (`factory continuity <serie>`):
 *   resumen de cada episodio, decisión planteada, opción ganadora, personajes y sets usados.
 * El guionista automático lo recibe para continuar la historia sin contradicciones.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../pipeline/lib/project';
import type { ScriptDef } from './script';

export interface Vote {
  episode: string;
  winner: string;
  /** Recuento o fuente (p. ej. «TikTok 120 A / 80 B; YouTube 30 A / 41 B»). */
  tally?: string;
  note?: string;
  by: string;
  at: string;
}

export interface EpisodeMemory {
  id: string;
  number: number;
  title: string;
  logline: string;
  hook: string;
  reveal: string;
  resolution: string;
  continuation?: string;
  decision?: { question: string; options: { key: string; label: string }[] };
  vote?: Pick<Vote, 'winner' | 'tally' | 'note'>;
  characters: string[];
  sets: string[];
  speakers: string[];
}

export interface SeriesMemory {
  series: string;
  updatedAt: string;
  episodes: EpisodeMemory[];
  /** Qué debe resolver el próximo episodio (deducido del último). */
  next: { number: number; mustContinue: string | null };
}

const seriesDir = (s: string) => path.join(ROOT, 'series', s);
const flat = (t: string) => t.replace(/\s*\n\s*/g, ' ').trim();

export function loadVotes(series: string): Vote[] {
  const f = path.join(seriesDir(series), 'votos.json');
  return fs.existsSync(f) ? (JSON.parse(fs.readFileSync(f, 'utf8')) as Vote[]) : [];
}

export function recordVote(series: string, v: Omit<Vote, 'at'>): Vote {
  if (!/^[A-Z]$/.test(v.winner)) throw new Error('La opción ganadora es una letra (A, B…).');
  const scripts = loadScripts(series);
  const ep = scripts.find((s) => s.id === v.episode);
  if (!ep) throw new Error(`No hay guion ${v.episode} en la serie ${series}.`);
  if (!ep.decision?.options.some((o) => o.key === v.winner)) throw new Error(`El episodio ${v.episode} no tiene la opción ${v.winner}.`);
  const votes = loadVotes(series).filter((x) => x.episode !== v.episode);
  const rec: Vote = { ...v, at: new Date().toISOString() };
  votes.push(rec);
  fs.writeFileSync(path.join(seriesDir(series), 'votos.json'), JSON.stringify(votes, null, 2) + '\n');
  buildContinuity(series);
  return rec;
}

export function loadScripts(series: string): ScriptDef[] {
  const dir = path.join(seriesDir(series), 'scripts');
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.script.json'))
    .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as ScriptDef)
    .sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
}

export function buildContinuity(series: string, opts: { write?: boolean } = {}): SeriesMemory {
  const votes = new Map(loadVotes(series).map((v) => [v.episode, v]));
  const episodes: EpisodeMemory[] = loadScripts(series).map((s) => {
    const v = votes.get(s.id);
    return {
      id: s.id,
      number: s.number ?? 0,
      title: s.workingTitle,
      logline: s.logline,
      hook: s.structure.hook,
      reveal: s.structure.reveal,
      resolution: s.structure.resolution,
      continuation: s.structure.continuation,
      decision: s.decision ? { question: flat(s.decision.question), options: s.decision.options.map((o) => ({ key: o.key, label: flat(o.label) })) } : undefined,
      vote: v ? { winner: v.winner, tally: v.tally, note: v.note } : undefined,
      characters: [...new Set(s.actors.map((a) => a.character))],
      sets: [...new Set(s.sets.map((x) => x.type))],
      speakers: [...new Set(s.scenes.flatMap((sc) => sc.lines.map((l) => l.speaker)))],
    };
  });
  const last = episodes[episodes.length - 1];
  let mustContinue: string | null = null;
  if (last?.decision) {
    const opt = last.vote ? last.decision.options.find((o) => o.key === last.vote!.winner) : null;
    mustContinue = opt
      ? `El público eligió ${opt.key} («${opt.label}») al final de «${last.title}». El episodio ${last.number + 1} empieza con las consecuencias directas de esa elección.`
      : `El episodio ${last.number} terminó con una decisión (${last.decision.options.map((o) => `${o.key}: ${o.label}`).join(' / ')}) sin voto registrado todavía.`;
  }
  const mem: SeriesMemory = { series, updatedAt: new Date().toISOString(), episodes, next: { number: (last?.number ?? 0) + 1, mustContinue } };
  if (opts.write !== false && fs.existsSync(seriesDir(series))) fs.writeFileSync(path.join(seriesDir(series), 'continuidad.json'), JSON.stringify(mem, null, 2) + '\n');
  return mem;
}
