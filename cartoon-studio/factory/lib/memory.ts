/**
 * Memoria narrativa persistente de una serie.
 *
 * Tres fuentes, una vista:
 *   1. DERIVADA (gratis, se recalcula siempre): episodios, cronología por beats de estructura,
 *      presencias (quién habla/aparece, dónde), decisiones y votos, personajes y sets usados.
 *   2. DELTAS del guionista/corrector: series/<s>/memoria/<episodio>.json (lo que el episodio añade:
 *      hechos, estados de personajes, conocimiento, objetos, pistas, misterios, conflictos).
 *   3. MANUAL (personas, director creativo, crítico): series/<s>/memoria/manual.json.
 *
 * Estado de cada hecho:
 *   canon       solo si su episodio está APROBADO o PUBLICADO (o una persona lo marcó canon).
 *   draft       su episodio está en borrador.
 *   hypothesis  propuesta del director/crítico o duda; nunca se vuelve canon sola.
 *   discarded   su episodio fue rechazado. Una idea rechazada NUNCA se convierte en canon.
 * El estado se recalcula al leer a partir del estado del episodio, así que no hay que «migrar» nada.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../pipeline/lib/project';
import type { EpisodeDef, SeriesDef } from '../../src/engine/types';
import { loadScripts, loadVotes } from './continuity';
import type { ScriptDef } from './script';
import { readJson } from './validate';
import { all } from './db';

export type FactStatus = 'canon' | 'draft' | 'hypothesis' | 'discarded';
export type EpisodeStatus = 'draft' | 'approved' | 'published' | 'rejected';
export type Origin = 'derived' | 'writer' | 'corrector' | 'manual' | 'critic' | 'director';

export interface Base {
  id: string;
  /** Episodio que introduce el hecho (sin valor: regla general de la serie). */
  episode?: string;
  origin: Origin;
  status: FactStatus;
  note?: string;
}
export interface MemEvent extends Base { order: number; text: string }
export interface CharacterState extends Base { character: string; name?: string; physical?: string; psychological?: string; location?: string; alive?: boolean }
export interface Relationship extends Base { a: string; b: string; kind: string }
export interface Knowledge extends Base { /** id de personaje o «espectador». */ who: string; knows: string; knowsNot?: boolean }
export interface ViewerUnknown extends Base { text: string; revealPlannedIn?: string }
export interface ObjectState extends Base { name: string; location: string; holder?: string }
export interface Rule extends Base { text: string }
export interface Clue extends Base { text: string; mystery?: string }
export interface Mystery extends Base { question: string; state: 'open' | 'resolved' | 'abandoned'; clues?: string[]; plannedRevealIn?: string; resolvedIn?: string; resolution?: string }
export interface Conflict extends Base { text: string; state: 'open' | 'resolved'; resolvedIn?: string }
export interface Presence { episode: string; scene: string; who: string; name: string; kind: 'visible' | 'voz'; where: string; line?: string }
export interface DecisionRecord {
  episode: string;
  question: string;
  options: { key: string; label: string }[];
  /** null = sin votos registrados. Nunca se inventa un resultado. */
  outcome: null | { winner: string; source: 'publico' | 'editorial'; tally?: string; by: string; at: string; note?: string };
  consequence?: string;
  /** Consecuencia declarada de cada opción (ScriptDef.decisionConsequences). */
  optionConsequences?: Record<string, string>;
  state: 'sin_votos' | 'decidida';
}
export interface MemoryIssue { id: string; episode?: string; severity: 'blocking' | 'major' | 'minor'; text: string; origin: Origin; state: 'open' | 'fixed' | 'accepted' }
export interface EpisodeEntry { id: string; number: number; title: string; status: EpisodeStatus; script?: string; production?: string; logline: string }

export interface MemoryFacts {
  rules?: Rule[];
  timeline?: MemEvent[];
  characters?: CharacterState[];
  relationships?: Relationship[];
  knowledge?: Knowledge[];
  viewerUnknowns?: ViewerUnknown[];
  objects?: ObjectState[];
  clues?: Clue[];
  mysteries?: Mystery[];
  conflicts?: Conflict[];
  issues?: MemoryIssue[];
  /** Motivos que la serie repite a propósito (no cuentan como repetición): «3:17», «A o B»… */
  signatureMotifs?: string[];
}
export const FACT_KEYS = ['rules', 'timeline', 'characters', 'relationships', 'knowledge', 'viewerUnknowns', 'objects', 'clues', 'mysteries', 'conflicts', 'issues'] as const;
export type FactKey = (typeof FACT_KEYS)[number];

export interface NarrativeMemory extends Required<MemoryFacts> {
  series: string;
  builtAt: string;
  episodes: EpisodeEntry[];
  presences: Presence[];
  decisions: DecisionRecord[];
}

const sdir = (s: string) => path.join(ROOT, 'series', s);
export const memoryDir = (s: string) => path.join(sdir(s), 'memoria');
const manualFile = (s: string) => path.join(memoryDir(s), 'manual.json');
const deltaFile = (s: string, ep: string) => path.join(memoryDir(s), `${ep}.json`);
const relp = (abs: string) => path.relative(ROOT, abs).split(path.sep).join('/');
const flat = (t: string) => t.replace(/\s*\n\s*/g, ' ').trim();
/** Frases que atribuyen una elección al público (solo válidas si hubo votos reales). */
export const VOTE_CLAIM_RE = /\b(votaron|votasteis|votaste|votación|la mayoría (eligió|decidió|votó)|(ustedes|vosotros|ustedes ya) (eligieron|decidieron|votaron|elegisteis|decidisteis)|el público (eligió|decidió|votó)|ganó la opción|eligieron la opción)\b/i;
/** Palabras de contenido (≥ 5 letras, sin tildes, raíz simple) para comparar consecuencias con el texto. */
export function keyWords(t: string): Set<string> {
  return new Set(
    t
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .split(/[^a-z0-9ñ]+/)
      .filter((w) => w.length >= 5)
      .map((w) => w.replace(/(es|s)$/, '').slice(0, 7)),
  );
}

// ---------------------------------------------------------------------------
// Estado de los episodios (sale de las producciones; nada se inventa)

interface ProdLite { id: string; status: string; brief: { series: string }; files: { script?: string; episode?: string }; approvals?: { publicacion?: unknown; editorial?: unknown }; rejected?: unknown }
function productions(): ProdLite[] {
  const dir = path.join(ROOT, 'productions');
  if (!fs.existsSync(dir)) return [];
  const out: ProdLite[] = [];
  for (const d of fs.readdirSync(dir)) {
    const f = path.join(dir, d, 'state.json');
    if (!fs.existsSync(f)) continue;
    try {
      out.push(JSON.parse(fs.readFileSync(f, 'utf8')) as ProdLite);
    } catch {
      /* estado ilegible: se ignora */
    }
  }
  return out;
}
function publishedProductions(): Set<string> {
  try {
    // Publicado = tiene URL registrada por una persona (no basta con el kit de exportación).
    return new Set(all<{ production: string }>("SELECT DISTINCT production FROM publications WHERE status = 'published' AND url IS NOT NULL").map((r) => r.production));
  } catch {
    return new Set();
  }
}

function episodeStatus(epId: string, scriptRel: string | undefined, prods: ProdLite[], published: Set<string>): { status: EpisodeStatus; production?: string } {
  const mine = prods.filter((p) => p.id === epId || (scriptRel && p.files.script === scriptRel) || p.files.episode?.includes(`/${epId}.json`));
  if (!mine.length) return { status: 'draft' };
  const rank = (p: ProdLite): number => (published.has(p.id) ? 3 : p.approvals?.publicacion || p.approvals?.editorial ? 2 : p.rejected || p.status === 'archived' ? -1 : 1);
  const best = mine.sort((a, b) => rank(b) - rank(a))[0];
  const r = rank(best);
  // Si TODAS las producciones del guion están rechazadas, el episodio está rechazado.
  return { status: r === 3 ? 'published' : r === 2 ? 'approved' : r === -1 ? 'rejected' : 'draft', production: best.id };
}

const statusFor = (ep: EpisodeStatus): FactStatus => (ep === 'approved' || ep === 'published' ? 'canon' : ep === 'rejected' ? 'discarded' : 'draft');

// ---------------------------------------------------------------------------
// Lectura y escritura de deltas y hechos manuales

export function loadManual(series: string): MemoryFacts {
  return fs.existsSync(manualFile(series)) ? readJson<MemoryFacts>(manualFile(series)) : {};
}
function writeJsonAtomic(f: string, v: unknown) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f + '.tmp', JSON.stringify(v, null, 2) + '\n');
  fs.renameSync(f + '.tmp', f);
}
export function loadDelta(series: string, ep: string): MemoryFacts | null {
  return fs.existsSync(deltaFile(series, ep)) ? readJson<MemoryFacts>(deltaFile(series, ep)) : null;
}

/** Normaliza un delta escrito por un agente: ids estables, episodio y origen fijados por la fábrica. */
export function normalizeDelta(raw: unknown, episode: string, origin: Origin): MemoryFacts {
  const d = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: MemoryFacts = {};
  for (const k of FACT_KEYS) {
    const arr = d[k];
    if (!Array.isArray(arr)) continue;
    (out as Record<string, unknown[]>)[k] = arr
      .filter((x) => x && typeof x === 'object')
      .slice(0, 60)
      .map((x, i) => {
        const o = x as Record<string, unknown>;
        // Un agente no puede declarar canon: el estado lo decide la aprobación del episodio.
        const status: FactStatus = o.status === 'hypothesis' ? 'hypothesis' : 'draft';
        return { ...o, id: `${episode}:${k}:${typeof o.id === 'string' && /^[a-z0-9_-]{1,40}$/i.test(o.id) ? o.id : i + 1}`, episode, origin, status };
      });
  }
  if (Array.isArray(d.signatureMotifs)) out.signatureMotifs = (d.signatureMotifs as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, 20);
  return out;
}

/** Guarda lo que un episodio aporta a la memoria (lo escribe el guionista o el corrector). */
export function saveDelta(series: string, ep: string, facts: MemoryFacts) {
  writeJsonAtomic(deltaFile(series, ep), facts);
}

/** Añade o reemplaza (por id) un hecho manual. Las personas sí pueden declarar canon. */
export function upsertManual(series: string, key: FactKey, fact: Record<string, unknown> & { id?: string }, origin: Origin = 'manual'): MemoryFacts {
  if (!FACT_KEYS.includes(key)) throw new Error(`Tipo de hecho desconocido: ${key}`);
  const m = loadManual(series);
  const list = ((m[key] ?? []) as unknown as Record<string, unknown>[]).slice();
  const id = fact.id && /^[a-z0-9:_-]{1,80}$/i.test(fact.id) ? fact.id : `${origin}:${key}:${Date.now().toString(36)}`;
  const status: FactStatus = (['canon', 'draft', 'hypothesis', 'discarded'] as const).includes(fact.status as FactStatus) ? (fact.status as FactStatus) : origin === 'manual' ? 'canon' : 'hypothesis';
  // Director y crítico proponen hipótesis; no fijan canon.
  const finalStatus: FactStatus = origin !== 'manual' && status === 'canon' ? 'hypothesis' : status;
  const rec = { ...fact, id, origin, status: finalStatus };
  const i = list.findIndex((x) => x.id === id);
  if (i >= 0) list[i] = rec;
  else list.push(rec);
  (m as Record<string, unknown>)[key] = list;
  writeJsonAtomic(manualFile(series), m);
  return m;
}

// ---------------------------------------------------------------------------
// Construcción de la vista completa

const STRUCT_BEATS: (keyof ScriptDef['structure'])[] = ['hook', 'conflict', 'development', 'escalation', 'climax', 'reveal', 'resolution'];

/** Dónde suena una voz según su efecto (convención de las series del estudio). */
export function placeOfFx(fx: string | undefined): string {
  switch (fx) {
    case 'through_door': return 'detrás de una puerta';
    case 'whisper_close': return 'muy cerca, en susurro';
    case 'phone': return 'por teléfono';
    case 'intimate_narrator': case 'narrator': return 'narración';
    default: return 'en escena';
  }
}

export function scriptPresences(s: ScriptDef, series: SeriesDef | null): Presence[] {
  const out: Presence[] = [];
  const actorChar = new Map(s.actors.map((a) => [a.id, a]));
  for (const sc of s.scenes) {
    for (const l of sc.lines) {
      const cast = series?.cast[l.speaker] as { name?: string; fx?: string } | undefined;
      const fx = l.fx ?? cast?.fx;
      if (fx === 'intimate_narrator' || l.speaker === 'narrador') continue;
      out.push({ episode: s.id, scene: sc.id, who: l.speaker, name: cast?.name ?? l.speaker, kind: 'voz', where: placeOfFx(fx), line: l.id });
    }
    const seen = new Set<string>();
    for (const b of sc.beats ?? []) if (b.actor && actorChar.has(b.actor)) seen.add(b.actor);
    for (const sh of sc.shots) if (sh.subject && actorChar.has(sh.subject.split('@')[0])) seen.add(sh.subject.split('@')[0]);
    for (const a of seen) {
      const def = actorChar.get(a)!;
      out.push({ episode: s.id, scene: sc.id, who: a, name: def.character, kind: 'visible', where: `set ${s.sets.find((x) => x.id === (sc.beats?.find((b) => b.actor === a)?.set ?? def.set))?.type ?? def.set}` });
    }
  }
  return out;
}

export function buildMemory(series: string): NarrativeMemory {
  const seriesDef = fs.existsSync(path.join(sdir(series), 'series.json')) ? readJson<SeriesDef>(path.join(sdir(series), 'series.json')) : null;
  const prods = productions().filter((p) => p.brief?.series === series);
  const published = publishedProductions();
  const scripts = loadScripts(series);
  const scriptFiles = new Map<string, string>();
  const scriptsDir = path.join(sdir(series), 'scripts');
  if (fs.existsSync(scriptsDir))
    for (const f of fs.readdirSync(scriptsDir).filter((x) => x.endsWith('.script.json'))) {
      try {
        scriptFiles.set((JSON.parse(fs.readFileSync(path.join(scriptsDir, f), 'utf8')) as ScriptDef).id, relp(path.join(scriptsDir, f)));
      } catch {
        /* ilegible */
      }
    }

  const episodes: EpisodeEntry[] = [];
  const timeline: MemEvent[] = [];
  const presences: Presence[] = [];
  for (const s of scripts) {
    const st = episodeStatus(s.id, scriptFiles.get(s.id), prods, published);
    episodes.push({ id: s.id, number: s.number ?? 0, title: s.workingTitle, status: st.status, script: scriptFiles.get(s.id), production: st.production, logline: s.logline });
    STRUCT_BEATS.forEach((k, i) => {
      const t = s.structure[k];
      if (t) timeline.push({ id: `${s.id}:beat:${k}`, episode: s.id, origin: 'derived', status: statusFor(st.status), order: (s.number ?? 0) * 100 + i, text: `[${k}] ${flat(t)}` });
    });
    presences.push(...scriptPresences(s, seriesDef));
  }
  // Episodios hechos a mano (sin guion estructurado).
  const epDir = path.join(sdir(series), 'episodes');
  if (fs.existsSync(epDir))
    for (const f of fs.readdirSync(epDir).filter((x) => x.endsWith('.json'))) {
      try {
        const e = JSON.parse(fs.readFileSync(path.join(epDir, f), 'utf8')) as EpisodeDef;
        if (episodes.some((x) => x.id === e.id)) continue;
        const st = episodeStatus(e.id, undefined, prods, published);
        episodes.push({ id: e.id, number: e.number, title: e.title, status: st.status, production: st.production, logline: '(episodio sin guion estructurado)' });
      } catch {
        /* ilegible */
      }
    }
  episodes.sort((a, b) => a.number - b.number);
  const epStatus = new Map(episodes.map((e) => [e.id, e.status]));

  // Decisiones: votos del público o decisiones editoriales explícitas. Sin registro = sin votos.
  const votes = new Map(loadVotes(series).map((v) => [v.episode, v]));
  const decisions: DecisionRecord[] = scripts
    .filter((s) => s.decision)
    .map((s) => {
      const v = votes.get(s.id) as (ReturnType<typeof loadVotes>[number] & { source?: 'publico' | 'editorial' }) | undefined;
      return {
        episode: s.id,
        question: flat(s.decision!.question),
        options: s.decision!.options.map((o) => ({ key: o.key, label: flat(o.label) })),
        outcome: v ? { winner: v.winner, source: v.source ?? 'publico', tally: v.tally, by: v.by, at: v.at, note: v.note } : null,
        consequence: s.structure.continuation,
        ...(s.decisionConsequences?.length ? { optionConsequences: Object.fromEntries(s.decisionConsequences.map((c) => [c.key, c.consequence])) } : {}),
        state: v ? 'decidida' : 'sin_votos',
      };
    });

  // La opción elegida y su consecuencia pasan a la cronología (canon si el episodio es canon).
  // La opción que NO se eligió nunca entra en la memoria.
  for (const d of decisions) {
    if (!d.outcome) continue;
    const s = scripts.find((x) => x.id === d.episode)!;
    const label = d.options.find((o) => o.key === d.outcome!.winner)?.label ?? d.outcome.winner;
    const cons = d.optionConsequences?.[d.outcome.winner];
    timeline.push({
      id: `${d.episode}:decision`,
      episode: d.episode,
      origin: 'derived',
      status: statusFor(epStatus.get(d.episode) ?? 'draft'),
      order: (s.number ?? 0) * 100 + 99,
      text: `[decisión ${d.outcome.source === 'editorial' ? 'EDITORIAL' : 'del público'}: ${d.outcome.winner} «${label}»]${cons ? ` Consecuencia: ${cons}` : ''}`,
    });
  }

  const facts: Required<MemoryFacts> = { rules: [], timeline, characters: [], relationships: [], knowledge: [], viewerUnknowns: [], objects: [], clues: [], mysteries: [], conflicts: [], issues: [], signatureMotifs: [] };
  const merge = (src: MemoryFacts, recompute: boolean) => {
    for (const k of FACT_KEYS) {
      for (const raw of (src[k] ?? []) as unknown as Base[]) {
        let status = raw.status;
        if (recompute && raw.status !== 'hypothesis' && raw.episode) status = statusFor(epStatus.get(raw.episode) ?? 'draft');
        // Lo que viene de un episodio rechazado se descarta siempre, también lo manual no canon.
        if (raw.episode && epStatus.get(raw.episode) === 'rejected' && raw.status !== 'canon') status = 'discarded';
        const list = facts[k] as unknown as Base[];
        const i = list.findIndex((x) => x.id === raw.id);
        const rec = { ...raw, status };
        if (i >= 0) list[i] = rec;
        else list.push(rec);
      }
    }
    for (const m of src.signatureMotifs ?? []) if (!facts.signatureMotifs.includes(m)) facts.signatureMotifs.push(m);
  };
  for (const e of episodes) {
    const d = loadDelta(series, e.id);
    if (d) merge(d, true);
  }
  merge(loadManual(series), false);
  facts.timeline.sort((a, b) => a.order - b.order);
  return { series, builtAt: new Date().toISOString(), episodes, presences, decisions, ...facts };
}

// ---------------------------------------------------------------------------
// Comprobaciones deterministas (gratis) de un guion contra la memoria

export interface MemoryFinding { severity: 'blocking' | 'major' | 'minor'; code: string; text: string; scenes?: string[] }

export function checkScriptAgainstMemory(s: ScriptDef, mem: NarrativeMemory, series: SeriesDef | null): MemoryFinding[] {
  const out: MemoryFinding[] = [];
  const prev = mem.episodes.filter((e) => e.number < (s.number ?? 1e9) && e.id !== s.id && e.status !== 'rejected');

  // 1) Decisión pendiente del episodio anterior.
  const last = prev[prev.length - 1];
  const dec = last && mem.decisions.find((d) => d.episode === last.id);
  if (dec && !dec.outcome)
    out.push({
      severity: 'major',
      code: 'decision_sin_votos',
      text: `La decisión de ${dec.episode} («${dec.question}»: ${dec.options.map((o) => `${o.key} ${o.label}`).join(' / ')}) NO tiene votos registrados. Este episodio no puede presentar como elegida ninguna opción. Caminos válidos: esperar votos, registrar una decisión EDITORIAL explícita (queda marcada como editorial, no como voto del público) o escribir un episodio que no la resuelva.`,
    });
  if (dec?.outcome)
    out.push({ severity: 'minor', code: 'decision_registrada', text: `La decisión de ${dec.episode} está registrada ${dec.outcome.source === 'editorial' ? `: decisión EDITORIAL de una persona, sin votos del público, opción ${dec.outcome.winner}` : `: votos reales del público, ganó ${dec.outcome.winner}`}. El episodio debe partir de sus consecuencias.` });

  // 1 bis) Votos inventados: el texto no puede atribuir la elección al público si no hubo votos reales.
  const spoken = s.scenes.flatMap((sc) => [...sc.lines.map((l) => ({ scene: sc.id, text: l.text })), ...sc.shots.flatMap((sh) => (sh.overlays ?? []).map((o) => ({ scene: sc.id, text: String((o as { text?: string }).text ?? '') })))]);
  const voteClaims = spoken.filter((x) => VOTE_CLAIM_RE.test(x.text));
  if (voteClaims.length && dec && dec.outcome?.source !== 'publico')
    out.push({
      severity: 'blocking',
      code: 'voto_inventado',
      text: `El guion atribuye la decisión al público («${voteClaims[0].text.slice(0, 90)}»), pero ${dec.outcome ? 'fue una decisión EDITORIAL sin votos del público' : 'no hay votos registrados'}. No se inventan votos: quita esa atribución.`,
      scenes: [...new Set(voteClaims.map((x) => x.scene))],
    });

  // 1 ter) La opción registrada debe tener consecuencias visibles en este episodio.
  const winCons = dec?.outcome ? dec.optionConsequences?.[dec.outcome.winner] : undefined;
  if (winCons) {
    const text = keyWords([s.logline, ...Object.values(s.structure), ...spoken.map((x) => x.text)].join(' '));
    const want = keyWords(winCons);
    const hit = [...want].filter((w) => text.has(w));
    if (want.size >= 2 && hit.length === 0)
      out.push({ severity: 'major', code: 'consecuencia_ignorada', text: `La opción ${dec!.outcome!.winner} de ${dec!.episode} tenía como consecuencia «${winCons}», pero este episodio no la refleja (ninguna palabra clave en común). La decisión debe pesar en la historia.` });
  }

  // 2) Identidades ambiguas: un mismo hablante en dos lugares de la misma escena o del episodio.
  const pres = scriptPresences(s, series);
  const bySpeaker = new Map<string, Set<string>>();
  for (const p of pres.filter((x) => x.kind === 'voz')) bySpeaker.set(p.who, (bySpeaker.get(p.who) ?? new Set()).add(p.where));
  for (const [who, places] of bySpeaker)
    if (places.size > 1)
      out.push({
        severity: 'major',
        code: 'identidad_ambigua',
        text: `El hablante «${who}» suena en ${places.size} lugares distintos (${[...places].join('; ')}). Si son entidades diferentes, necesitan identidades distintas; si es la misma, la historia debe justificar cómo está en ambos sitios.`,
        scenes: [...new Set(pres.filter((p) => p.who === who).map((p) => p.scene))],
      });

  // 3) Personajes muertos o fuera de la historia que reaparecen.
  const canonDead = mem.characters.filter((c) => c.status === 'canon' && c.alive === false).map((c) => c.character);
  for (const a of s.actors) if (canonDead.includes(a.character)) out.push({ severity: 'blocking', code: 'personaje_muerto', text: `«${a.character}» está muerto según el canon y aparece como actor.` });

  // 4) Misterios que el delta del episodio resuelve sin pistas previas.
  const delta = loadDelta(s.series, s.id);
  for (const m of delta?.mysteries ?? []) {
    if (m.state !== 'resolved') continue;
    const known = mem.mysteries.find((x) => x.id === m.id || x.question === m.question);
    const clues = mem.clues.filter((c) => c.status !== 'discarded' && (c.mystery === m.id || c.mystery === known?.id || (m.clues ?? []).includes(c.id)));
    if (!clues.length) out.push({ severity: 'major', code: 'revelacion_sin_pistas', text: `Se resuelve «${m.question}» sin ninguna pista registrada antes de la revelación.` });
  }

  // 5) Revelaciones del propio guion sin pistas en la memoria (revisión de la estructura).
  if (!delta && s.structure.reveal && !mem.clues.some((c) => c.episode === s.id))
    out.push({ severity: 'minor', code: 'pistas_no_registradas', text: 'El episodio no registra pistas en la memoria narrativa: el crítico debe comprobar que la revelación está preparada dentro del propio episodio.' });
  return out;
}

// ---------------------------------------------------------------------------
// Texto para los agentes (director, guionista, crítico)

export function memoryForPrompt(mem: NarrativeMemory, opts: { includeDraft?: boolean } = {}): string {
  const keep = (b: Base) => b.status === 'canon' || b.status === 'hypothesis' || (opts.includeDraft && b.status === 'draft');
  const tag = (b: Base) => `[${b.status}${b.episode ? ' · ' + b.episode : ''}]`;
  const sec = (title: string, items: string[]) => (items.length ? `### ${title}\n- ${items.join('\n- ')}` : '');
  return [
    `## MEMORIA NARRATIVA de ${mem.series} (canon = episodios aprobados/publicados; draft = borrador; hypothesis = propuesta sin confirmar; lo descartado no se muestra)`,
    sec('Episodios', mem.episodes.map((e) => `${e.id} (${e.status}) «${e.title}»: ${e.logline}`)),
    sec('Reglas del universo', mem.rules.filter(keep).map((r) => `${tag(r)} ${r.text}`)),
    sec('Cronología', mem.timeline.filter(keep).map((e) => `${tag(e)} ${e.text}`)),
    sec('Personajes (estado)', mem.characters.filter(keep).map((c) => `${tag(c)} ${c.character}${c.name ? ` (${c.name})` : ''}: físico ${c.physical ?? '—'}; psicológico ${c.psychological ?? '—'}; ubicación ${c.location ?? '—'}${c.alive === false ? '; MUERTO' : ''}`)),
    sec('Relaciones', mem.relationships.filter(keep).map((r) => `${tag(r)} ${r.a} ↔ ${r.b}: ${r.kind}`)),
    sec('Qué sabe cada uno', mem.knowledge.filter(keep).map((k) => `${tag(k)} ${k.who} ${k.knowsNot ? 'NO sabe' : 'sabe'}: ${k.knows}`)),
    sec('Lo que el espectador todavía no sabe', mem.viewerUnknowns.filter(keep).map((v) => `${tag(v)} ${v.text}${v.revealPlannedIn ? ` (revelación prevista: ${v.revealPlannedIn})` : ''}`)),
    sec('Objetos', mem.objects.filter(keep).map((o) => `${tag(o)} ${o.name}: ${o.location}${o.holder ? `, lo tiene ${o.holder}` : ''}`)),
    sec('Pistas', mem.clues.filter(keep).map((c) => `${tag(c)} ${c.text}${c.mystery ? ` → ${c.mystery}` : ''}`)),
    sec('Misterios', mem.mysteries.filter(keep).map((m) => `${tag(m)} [${m.state}] ${m.question}${m.resolution ? ` — resuelto: ${m.resolution}` : ''}`)),
    sec('Conflictos', mem.conflicts.filter(keep).map((c) => `${tag(c)} [${c.state}] ${c.text}`)),
    sec('Decisiones del público', mem.decisions.map((d) => `${d.episode}: «${d.question}» ${d.options.map((o) => `${o.key}=${o.label}`).join(' / ')} → ${d.outcome ? `${d.outcome.winner} (${d.outcome.source === 'editorial' ? 'DECISIÓN EDITORIAL, sin votos del público' : 'votos del público' + (d.outcome.tally ? ': ' + d.outcome.tally : '')})` : 'SIN VOTOS REGISTRADOS (no inventes un resultado)'}`)),
    sec('Presencias (quién habla o aparece y dónde)', mem.presences.map((p) => `${p.episode}/${p.scene}: ${p.name} (${p.who}) ${p.kind === 'voz' ? 'voz' : 'visible'} — ${p.where}`)),
    sec('Problemas abiertos registrados', mem.issues.filter((i) => i.state === 'open').map((i) => `[${i.severity}${i.episode ? ' · ' + i.episode : ''}] ${i.text}`)),
    mem.signatureMotifs.length ? `### Motivos de firma (se repiten a propósito)\n${mem.signatureMotifs.join(' · ')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}
