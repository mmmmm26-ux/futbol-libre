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
import type { EpisodeDef } from '../../src/engine/types';
import type { ScriptDef } from './script';
import { narrativeModeOf } from './narrative-mode';

/** Recuento real de una plataforma (lo registra una persona; ver factory/lib/interactive.ts). */
export interface PollCount { platform: string; A: number; B: number; source: string; by: string; at: string }

export interface Vote {
  episode: string;
  winner: string;
  /** Recuento o fuente (p. ej. «TikTok 120 A / 80 B; YouTube 30 A / 41 B»). */
  tally?: string;
  note?: string;
  by: string;
  at: string;
  /** «publico» (por defecto): recuento real de la audiencia. «editorial»: decisión de una persona SIN votos del público. */
  source?: 'publico' | 'editorial';
  /** Recuento por plataforma (encuesta cerrada). Obligatorio en las series interactivas. */
  counts?: PollCount[];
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
  /** Diálogo resumido (solo episodios sin guion estructurado). */
  lines?: string;
  decision?: { question: string; options: { key: string; label: string }[] };
  vote?: Pick<Vote, 'winner' | 'tally' | 'note' | 'source' | 'counts'>;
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
  if (v.source === 'editorial' && !v.note?.trim()) throw new Error('Una decisión editorial (sin votos del público) exige escribir el motivo.');
  if (narrativeModeOf(series) === 'interactiva') {
    if (v.source === 'editorial') throw new Error('Serie interactiva: una decisión editorial no sustituye a los votos del público. Registra el recuento real de la encuesta o, si la serie ya no depende del público, cambia antes su modalidad.');
    if (!v.counts?.length) throw new Error('Serie interactiva: el voto se registra con el recuento por plataforma (factory poll add … y factory poll close …, o el panel), no a mano.');
  }
  if (v.source !== 'editorial' && !v.tally?.trim()) throw new Error('Un voto del público exige el recuento o la fuente (--tally «TikTok 120 A / 80 B…»). Sin votos reales, usa una decisión editorial.');
  const ep = buildContinuity(series, { write: false }).episodes.find((e) => e.id === v.episode);
  if (!ep) throw new Error(`No hay episodio ${v.episode} en la serie ${series}.`);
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
      vote: v ? { winner: v.winner, tally: v.tally, note: v.note, source: v.source ?? 'publico', ...(v.counts ? { counts: v.counts } : {}) } : undefined,
      characters: [...new Set(s.actors.map((a) => a.character))],
      sets: [...new Set(s.sets.map((x) => x.type))],
      speakers: [...new Set(s.scenes.flatMap((sc) => sc.lines.map((l) => l.speaker)))],
    };
  });
  // Episodios hechos a mano (sin guion estructurado): cuentan para la numeración y la decisión pendiente.
  const epDir = path.join(seriesDir(series), 'episodes');
  if (fs.existsSync(epDir))
    for (const f of fs.readdirSync(epDir).filter((x) => x.endsWith('.json'))) {
      const e = JSON.parse(fs.readFileSync(path.join(epDir, f), 'utf8')) as EpisodeDef;
      if (episodes.some((x) => x.id === e.id)) continue;
      const v = votes.get(e.id);
      episodes.push({
        id: e.id,
        number: e.number,
        title: e.title,
        logline: '(episodio sin guion estructurado: ver sus líneas en ' + `series/${series}/episodes/${f})`,
        hook: '',
        reveal: '',
        resolution: '',
        lines: Object.values(e.lines).map((l) => `${l.speaker}: ${l.text}`).join(' / ').slice(0, 1500),
        decision: e.decision ? { question: flat(e.decision.question), options: e.decision.options.map((o) => ({ key: o.key, label: flat(o.label) })) } : undefined,
        vote: v ? { winner: v.winner, tally: v.tally, note: v.note, source: v.source ?? 'publico', ...(v.counts ? { counts: v.counts } : {}) } : undefined,
        characters: [...new Set(e.sets.flatMap((x) => (x.actors ?? []).map((a) => a.character)))],
        sets: [...new Set(e.sets.map((x) => x.type))],
        speakers: [...new Set(Object.values(e.lines).map((l) => l.speaker))],
      });
    }
  episodes.sort((a, b) => a.number - b.number);
  const last = episodes[episodes.length - 1];
  let mustContinue: string | null = null;
  if (last?.decision) {
    const opt = last.vote ? last.decision.options.find((o) => o.key === last.vote!.winner) : null;
    mustContinue = opt
      ? last.vote!.source === 'editorial'
        ? `DECISIÓN EDITORIAL (sin votos del público): ${opt.key} («${opt.label}») al final de «${last.title}». El episodio ${last.number + 1} parte de esa elección; no la presentes como voto del público.`
        : `El público eligió ${opt.key} («${opt.label}») al final de «${last.title}». El episodio ${last.number + 1} empieza con las consecuencias directas de esa elección.`
      : `El episodio ${last.number} terminó con una decisión (${last.decision.options.map((o) => `${o.key}: ${o.label}`).join(' / ')}) sin voto registrado todavía.`;
  }
  const mem: SeriesMemory = { series, updatedAt: new Date().toISOString(), episodes, next: { number: (last?.number ?? 0) + 1, mustContinue } };
  if (opts.write !== false && fs.existsSync(seriesDir(series))) fs.writeFileSync(path.join(seriesDir(series), 'continuidad.json'), JSON.stringify(mem, null, 2) + '\n');
  return mem;
}
