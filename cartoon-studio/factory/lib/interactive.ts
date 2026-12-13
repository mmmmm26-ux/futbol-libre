/**
 * Series interactivas: la audiencia decide antes del próximo capítulo.
 *
 * Reglas (se comprueban en código, antes de cualquier llamada de pago):
 * 1. Un capítulo a la vez: el N solo se escribe si del 1 al N-1 están PUBLICADOS (URL registrada) y
 *    cada decisión tiene el resultado REAL de la encuesta (recuento por plataforma, cerrada, con ganador claro).
 * 2. Empate o sin votos: todo queda detenido. Una decisión editorial no sustituye al público.
 * 3. Cada guion lleva la huella (audienceBasis) del resultado que lo originó; si el resultado cambia o el
 *    borrador es anterior al voto, queda invalidado para producción hasta reconstruirlo.
 * 4. A y B deben ser acciones distintas con consecuencias distintas.
 *
 * Basado en el parche propuesto por el usuario (sesión 13), adaptado: modalidad configurable por serie,
 * recuento por plataforma, empates y estado para el panel.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../pipeline/lib/project';
import { buildContinuity, loadScripts, loadVotes, recordVote, type EpisodeMemory, type PollCount, type Vote } from './continuity';
import { buildMemory, type EpisodeEntry, type NarrativeMemory } from './memory';
import { narrativeModeOf } from './narrative-mode';

export const isInteractiveSeries = (series: string): boolean => narrativeModeOf(series) === 'interactiva';

// ---------------------------------------------------------------------------
// Encuestas: recuento real por plataforma (series/<serie>/encuestas.json)

export const POLL_PLATFORMS = ['instagram', 'facebook', 'tiktok', 'youtube'] as const;
export type PollPlatform = (typeof POLL_PLATFORMS)[number];
export interface PollRecord {
  episode: string;
  counts: PollCount[];
  closed?: { by: string; at: string; result: 'ganador' | 'empate' | 'sin_votos'; winner?: string };
  reopened?: { by: string; at: string; reason: string }[];
}
const pollFile = (series: string) => path.join(ROOT, 'series', series, 'encuestas.json');
export function loadPolls(series: string): PollRecord[] {
  const f = pollFile(series);
  return fs.existsSync(f) ? (JSON.parse(fs.readFileSync(f, 'utf8')) as PollRecord[]) : [];
}
const savePolls = (series: string, polls: PollRecord[]) => fs.writeFileSync(pollFile(series), JSON.stringify(polls, null, 2) + '\n');
export const pollFor = (series: string, episode: string) => loadPolls(series).find((p) => p.episode === episode) ?? null;

export function pollTotals(counts: PollCount[]): { A: number; B: number; total: number; winner: 'A' | 'B' | null; tie: boolean } {
  const A = counts.reduce((n, c) => n + c.A, 0);
  const B = counts.reduce((n, c) => n + c.B, 0);
  return { A, B, total: A + B, winner: A > B ? 'A' : B > A ? 'B' : null, tie: A + B > 0 && A === B };
}
export const tallyText = (counts: PollCount[]) => counts.map((c) => `${c.platform}: A ${c.A} / B ${c.B} (${c.source})`).join(' · ');

const episodeOf = (series: string, episode: string) => buildContinuity(series, { write: false }).episodes.find((e) => e.id === episode);
const isPublished = (series: string, episode: string) => buildMemory(series).episodes.some((e) => e.id === episode && e.status === 'published');

/** Registra (o corrige) el recuento real de UNA plataforma. No decide nada hasta cerrar la encuesta. */
export function recordPollCount(series: string, episode: string, input: { platform: string; A: unknown; B: unknown; source: string; by: string }): PollRecord {
  const platform = String(input.platform).toLowerCase() as PollPlatform;
  if (!POLL_PLATFORMS.includes(platform)) throw new Error(`Plataforma desconocida «${input.platform}». Usa ${POLL_PLATFORMS.join(', ')}.`);
  const num = (v: unknown, k: string) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > 1e9) throw new Error(`El recuento de ${k} debe ser un número entero mayor o igual que 0.`);
    return n;
  };
  const A = num(input.A, 'A');
  const B = num(input.B, 'B');
  const source = String(input.source ?? '').trim();
  if (source.length < 4) throw new Error('Indica la fuente del recuento: la URL de la publicación o de la encuesta, o dónde se contó (p. ej. «encuesta de la historia de Instagram, captura del 14/12»).');
  const by = String(input.by ?? '').trim();
  if (by.length < 2) throw new Error('Indica quién registra el recuento.');
  const ep = episodeOf(series, episode);
  if (!ep) throw new Error(`No hay episodio ${episode} en la serie ${series}.`);
  if (!ep.decision?.options.some((o) => o.key === 'A') || !ep.decision.options.some((o) => o.key === 'B')) throw new Error(`El episodio ${episode} no plantea una decisión A/B.`);
  if (isInteractiveSeries(series) && !isPublished(series, episode)) throw new Error(`ESPERA_PUBLICACION: registra antes la URL real de ${episode} (factory published o el panel). Solo se cuentan votos de un capítulo publicado.`);
  const polls = loadPolls(series);
  let p = polls.find((x) => x.episode === episode);
  if (p?.closed) throw new Error(`La encuesta de ${episode} ya está cerrada (${p.closed.result}). Para corregirla, reábrela indicando el motivo.`);
  if (!p) {
    p = { episode, counts: [] };
    polls.push(p);
  }
  p.counts = p.counts.filter((c) => c.platform !== platform);
  p.counts.push({ platform, A, B, source: source.slice(0, 300), by: by.slice(0, 60), at: new Date().toISOString() });
  savePolls(series, polls);
  return p;
}

/** Cierra la encuesta. Solo con un ganador claro se registra el voto del público; empate o cero votos: detenido. */
export function closePoll(series: string, episode: string, by: string): { poll: PollRecord; vote: Vote | null; result: 'ganador' | 'empate' | 'sin_votos' } {
  if (!by || by.trim().length < 2) throw new Error('Indica quién cierra la encuesta.');
  const polls = loadPolls(series);
  const p = polls.find((x) => x.episode === episode);
  if (!p || !p.counts.length) throw new Error(`No hay recuentos registrados para ${episode}. Registra los votos reales de cada plataforma antes de cerrar.`);
  if (p.closed) throw new Error(`La encuesta de ${episode} ya está cerrada (${p.closed.result}).`);
  const t = pollTotals(p.counts);
  const result = t.total === 0 ? 'sin_votos' : t.winner ? 'ganador' : 'empate';
  let vote: Vote | null = null;
  if (t.winner) {
    vote = recordVote(series, { episode, winner: t.winner, tally: tallyText(p.counts), counts: p.counts, by: by.trim().slice(0, 60), source: 'publico' });
  }
  p.closed = { by: by.trim().slice(0, 60), at: new Date().toISOString(), result, ...(t.winner ? { winner: t.winner } : {}) };
  savePolls(series, polls);
  return { poll: p, vote, result };
}

/** Reabre una encuesta cerrada (corrección de un recuento). Anula el voto derivado: los borradores basados en él quedan invalidados. */
export function reopenPoll(series: string, episode: string, by: string, reason: string): PollRecord {
  if (!by || by.trim().length < 2) throw new Error('Indica quién reabre la encuesta.');
  if (!reason || reason.trim().length < 4) throw new Error('Indica el motivo para reabrir la encuesta.');
  const polls = loadPolls(series);
  const p = polls.find((x) => x.episode === episode);
  if (!p?.closed) throw new Error(`La encuesta de ${episode} no está cerrada.`);
  if (buildMemory(series).episodes.some((e) => e.status === 'published' && e.number > (episodeOf(series, episode)?.number ?? 1e9)))
    throw new Error('Ya se publicó un capítulo posterior basado en este resultado: no se puede reabrir la encuesta.');
  p.reopened = [...(p.reopened ?? []), { by: by.trim().slice(0, 60), at: new Date().toISOString(), reason: reason.trim().slice(0, 300) }];
  delete p.closed;
  savePolls(series, polls);
  const votesFile = path.join(ROOT, 'series', series, 'votos.json');
  const votes = loadVotes(series).filter((v) => v.episode !== episode);
  fs.writeFileSync(votesFile, JSON.stringify(votes, null, 2) + '\n');
  buildContinuity(series);
  return p;
}

// ---------------------------------------------------------------------------
// Compuerta: ¿se puede escribir el capítulo N?

export type GateCode = 'ESPERA_PUBLICACION' | 'ESPERA_VOTOS' | 'EMPATE' | 'SIN_VOTOS' | 'VOTO_EDITORIAL' | 'NUMERO_INVALIDO' | 'PUBLICACION_DUPLICADA';
export interface AudienceGate {
  ready: boolean;
  code?: GateCode;
  /** Episodio del que se espera algo. */
  waitingOn?: string;
  reason?: string;
  /** Huella de todos los resultados reales anteriores (se guarda en el guion). */
  basis: string;
  instruction: string;
  decision?: { episode: string; winner: string; label: string; tally: string; A: number; B: number };
}

/** Función pura: publicación real registrada y recuento público cerrado para cada episodio anterior. */
export function evaluateAudienceGate(number: number, episodes: EpisodeEntry[], continuity: EpisodeMemory[]): AudienceGate {
  const blocked = (code: GateCode, reason: string, waitingOn?: string): AudienceGate => ({ ready: false, code, reason: `${code}: ${reason}`, waitingOn, basis: '', instruction: '' });
  if (!Number.isInteger(number) || number < 1) return blocked('NUMERO_INVALIDO', 'Número de episodio inválido.');
  const decisions: NonNullable<AudienceGate['decision']>[] = [];
  for (let n = 1; n < number; n++) {
    const published = episodes.filter((ep) => ep.number === n && ep.status === 'published');
    if (!published.length) {
      const any = episodes.find((ep) => ep.number === n && ep.status !== 'rejected');
      return blocked('ESPERA_PUBLICACION', `registra la URL real del episodio ${n}${any ? ` (${any.id})` : ''} antes de generar el ${number}.`, any?.id);
    }
    if (published.length > 1) return blocked('PUBLICACION_DUPLICADA', `hay ${published.length} episodios publicados con el número ${n}; revisa cuál es el canon.`);
    const ep = continuity.find((e) => e.id === published[0].id);
    if (!ep?.decision) continue; // capítulo sin decisión: nada que votar
    const vote = ep.vote;
    if (!vote) return blocked('ESPERA_VOTOS', `registra y cierra el recuento real de la encuesta de ${ep.id} (Instagram, Facebook…).`, ep.id);
    if (vote.source === 'editorial') return blocked('VOTO_EDITORIAL', `${ep.id} tiene una decisión editorial: en una serie interactiva no sustituye al público. Registra la encuesta real o cambia la modalidad de la serie.`, ep.id);
    const counts = vote.counts ?? [];
    const t = pollTotals(counts);
    if (!counts.length) return blocked('ESPERA_VOTOS', `el voto de ${ep.id} no tiene recuento por plataforma; regístralo con la encuesta (plataforma, votos A y B, fuente).`, ep.id);
    if (t.total === 0) return blocked('SIN_VOTOS', `la encuesta de ${ep.id} no recibió votos: la producción sigue detenida.`, ep.id);
    if (!t.winner) return blocked('EMPATE', `la encuesta de ${ep.id} terminó en empate (${t.A}–${t.B}): la producción sigue detenida.`, ep.id);
    const option = ep.decision.options.find((o) => o.key === vote.winner);
    if (vote.winner !== t.winner || !option) return blocked('ESPERA_VOTOS', `el ganador registrado de ${ep.id} no coincide con el recuento; reabre y corrige la encuesta.`, ep.id);
    decisions.push({ episode: ep.id, winner: vote.winner, label: option.label, tally: tallyText(counts), A: t.A, B: t.B });
  }
  const basis = crypto.createHash('sha256').update(JSON.stringify(decisions)).digest('hex');
  const last = decisions.at(-1);
  return {
    ready: true,
    basis,
    decision: last,
    instruction: last
      ? `RESULTADO REAL CERRADO: ${last.episode}: ganó ${last.winner} («${last.label}») ${last.A}–${last.B}; recuento: ${last.tally}. El episodio ${number} comienza con las consecuencias de esa opción. La otra opción NO ocurrió: no la narres como si hubiera sucedido.`
      : number === 1
        ? 'Primer episodio: todavía no hay ninguna decisión anterior.'
        : 'Los episodios anteriores no plantean decisiones pendientes.',
  };
}

export function audienceGate(series: string, number: number): AudienceGate {
  if (!isInteractiveSeries(series)) return { ready: true, basis: '', instruction: '' };
  return evaluateAudienceGate(number, buildMemory(series).episodes, buildContinuity(series, { write: false }).episodes);
}

export function requireAudienceGate(series: string, number: number): AudienceGate {
  const g = audienceGate(series, number);
  if (!g.ready) throw new Error(g.reason);
  return g;
}

/** Primer número sin publicar: el único capítulo que se puede escribir. */
export function nextInteractiveNumber(series: string): number {
  const eps = buildMemory(series).episodes;
  let n = 1;
  while (eps.some((ep) => ep.number === n && ep.status === 'published')) n++;
  return n;
}

const EMPTY_FACTS = { rules: [], timeline: [], characters: [], relationships: [], knowledge: [], viewerUnknowns: [], objects: [], clues: [], mysteries: [], conflicts: [], issues: [] };

/**
 * Memoria que recibe un agente según la modalidad:
 * - interactiva: solo episodios PUBLICADOS anteriores y hechos canon (nunca borradores futuros ni ramas no elegidas);
 * - antología / independiente: ningún hecho de otros episodios (solo los motivos de identidad de la serie);
 * - lineal: la memoria completa de siempre.
 */
export function memoryForEpisode(series: string, number: number): NarrativeMemory {
  const mem = buildMemory(series);
  const mode = narrativeModeOf(series);
  if (mode === 'antologia' || mode === 'independiente') return { ...mem, ...EMPTY_FACTS, episodes: [], decisions: [], presences: [] };
  if (mode !== 'interactiva') return mem;
  const episodes = mem.episodes.filter((e) => e.number < number && e.status === 'published');
  const ids = new Set(episodes.map((e) => e.id));
  const keep = (b: { episode?: string; status: string }) => b.status === 'canon' && (!b.episode || ids.has(b.episode));
  return {
    ...mem,
    episodes,
    decisions: mem.decisions.filter((d) => ids.has(d.episode)),
    presences: mem.presences.filter((d) => ids.has(d.episode)),
    rules: mem.rules.filter(keep),
    timeline: mem.timeline.filter(keep),
    characters: mem.characters.filter(keep),
    relationships: mem.relationships.filter(keep),
    knowledge: mem.knowledge.filter(keep),
    viewerUnknowns: mem.viewerUnknowns.filter(keep),
    objects: mem.objects.filter(keep),
    clues: mem.clues.filter(keep),
    mysteries: mem.mysteries.filter(keep),
    conflicts: mem.conflicts.filter(keep),
    issues: mem.issues.filter((d) => !d.episode || ids.has(d.episode)),
  };
}
/** Nombre del parche original. */
export const audienceMemory = memoryForEpisode;

export function interactiveInstructions(series: string, number: number): string {
  if (!isInteractiveSeries(series)) return '';
  const g = audienceGate(series, number);
  const mem = memoryForEpisode(series, number);
  const last = mem.decisions.at(-1);
  const consequence = last?.outcome ? last.optionConsequences?.[last.outcome.winner] : undefined;
  return [
    'MODO INTERACTIVO REAL. Escribe exclusivamente el episodio actual, no una temporada cerrada.',
    g.ready ? g.instruction : g.reason,
    consequence ? `Consecuencia prometida de la opción ganadora (obligatoria): ${consequence}` : '',
    'Las reglas y la verdad oculta del misterio pueden estar fijadas, pero los actos futuros no. No uses borradores futuros como canon ni impongas revelaciones de un plan lineal.',
    'Termina antes de ejecutar la nueva elección; ofrece A y B, distintas y realizables, con consecuencias persistentes diferentes. No supongas el próximo resultado ni vuelvas a unir las ramas por conveniencia.',
  ].filter(Boolean).join('\n');
}

/** Un guion de una serie interactiva solo vale si se escribió desde el resultado real vigente. */
export function audienceBasisProblem(series: string, number: number, basis?: string): string | null {
  if (!isInteractiveSeries(series)) return null;
  const g = audienceGate(series, number);
  if (!g.ready) return g.reason ?? 'Compuerta de audiencia cerrada.';
  if (number > 1 && basis !== g.basis) return 'BORRADOR_ANTERIOR_AL_VOTO: este guion no se escribió desde la decisión pública registrada (o el resultado cambió). Queda invalidado para producción: reconstrúyelo (Rehacer / factory revise) desde el resultado real.';
  return null;
}
export function requireAudienceBasis(series: string, number: number, basis?: string): void {
  const p = audienceBasisProblem(series, number, basis);
  if (p) throw new Error(p);
}

const norm = (v: string) => v.trim().toLocaleLowerCase('es').replace(/\s+/g, ' ');
export function interactiveChoiceProblems(options: { key: string; label: string; consequence?: string }[]): string[] {
  const errors: string[] = [];
  if (options.length !== 2 || !options.some((o) => o.key === 'A') || !options.some((o) => o.key === 'B')) errors.push('Se requieren exactamente las opciones A y B.');
  if (options.some((o) => !o.label?.trim() || !o.consequence?.trim())) errors.push('Cada opción necesita una acción y una consecuencia concreta.');
  const [a, b] = options;
  if (options.length === 2 && ((a.label?.trim() && norm(a.label) === norm(b.label ?? '')) || (a.consequence?.trim() && b.consequence?.trim() && norm(a.consequence) === norm(b.consequence))))
    errors.push('A y B no pueden tener la misma acción ni la misma consecuencia.');
  return errors;
}

// ---------------------------------------------------------------------------
// Estado para el panel

export type InteractiveState = 'listo' | 'en_produccion' | 'esperando_publicacion' | 'esperando_votos' | 'empate' | 'borrador_invalidado';
export interface InteractiveStatus {
  state: InteractiveState;
  label: string;
  detail: string;
  nextNumber: number;
  waitingOn?: string;
  decision?: AudienceGate['decision'];
  poll?: { episode: string; A: number; B: number; total: number; closed: boolean; platforms: string[] } | null;
}

export function interactiveStatus(series: string): InteractiveStatus | null {
  if (!isInteractiveSeries(series)) return null;
  const next = nextInteractiveNumber(series);
  const g = audienceGate(series, next);
  const pollOf = (ep?: string) => {
    const p = ep ? pollFor(series, ep) : null;
    if (!p) return null;
    const t = pollTotals(p.counts);
    return { episode: p.episode, A: t.A, B: t.B, total: t.total, closed: !!p.closed, platforms: p.counts.map((c) => c.platform) };
  };
  if (!g.ready) {
    const poll = pollOf(g.waitingOn);
    const closedAs = g.waitingOn ? pollFor(series, g.waitingOn)?.closed?.result : undefined;
    const tie = g.code === 'EMPATE' || closedAs === 'empate';
    const label = g.code === 'ESPERA_PUBLICACION' ? 'Esperando publicación' : tie ? 'Empate: producción detenida' : closedAs === 'sin_votos' ? 'Sin votos: producción detenida' : 'Esperando votos';
    return {
      state: g.code === 'ESPERA_PUBLICACION' ? 'esperando_publicacion' : tie ? 'empate' : 'esperando_votos',
      label,
      detail: `${g.reason}${poll && !poll.closed ? ` Recuento parcial: A ${poll.A} / B ${poll.B} (${poll.platforms.join(', ')}).` : ''}`,
      nextNumber: next,
      waitingOn: g.waitingOn,
      poll,
    };
  }
  const mine = buildMemory(series).episodes.filter((e) => e.number === next && e.status !== 'rejected');
  const decided = g.decision ? `Decisión registrada: en ${g.decision.episode} ganó ${g.decision.winner} («${g.decision.label}») ${g.decision.A}–${g.decision.B}. ` : '';
  if (mine.length) {
    const ep = mine[0];
    const script = loadScripts(series).find((s) => s.id === ep.id);
    const stale = next > 1 && script && script.audienceBasis !== g.basis;
    if (stale)
      return { state: 'borrador_invalidado', label: 'Borrador anterior al voto', detail: `${decided}${ep.id} se escribió antes del resultado real (o el resultado cambió): no se puede producir. Reconstrúyelo con «Rehacer» desde la decisión registrada.`, nextNumber: next, waitingOn: ep.id, decision: g.decision };
    if (ep.status === 'approved')
      return { state: 'esperando_publicacion', label: 'Esperando publicación', detail: `${decided}${ep.id} está aprobado: publícalo y registra su URL; después se abre la encuesta.`, nextNumber: next, waitingOn: ep.id, decision: g.decision, poll: pollOf(ep.id) };
    return { state: 'en_produccion', label: `Capítulo ${next} en producción`, detail: `${decided}${ep.id} está en producción o revisión. No se escribe otro capítulo hasta publicarlo y cerrar su encuesta.`, nextNumber: next, waitingOn: ep.id, decision: g.decision };
  }
  return { state: 'listo', label: `Listo para generar el capítulo ${next}`, detail: decided || (next === 1 ? 'Primer capítulo de la serie.' : 'Sin decisiones pendientes.'), nextNumber: next, decision: g.decision };
}
