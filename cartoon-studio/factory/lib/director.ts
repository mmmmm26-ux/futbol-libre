/**
 * Director creativo: planificación narrativa por temporadas.
 *
 * - Plan de temporada (`series/<s>/temporadas/t<N>.json`): conflicto central y secundarios, arcos de
 *   personajes, reglas del universo, misterios con sus pistas y su revelación, y qué aporta cada episodio.
 * - Validación gratuita del plan (revelaciones sin pistas, episodios sin información nueva, repetición
 *   planificada, choques con lo canon, decisiones sin votos).
 * - Detector de ideas repetidas ANTES de llamar al guionista (gratis).
 * - Directrices por episodio para el guionista y el crítico (gratis, desde el plan aprobado y la memoria).
 * - Métricas reales de audiencia como contexto, sin inventar ni atribuir causalidad.
 * - Borrador de plan con la API (agente «director»): solo si una persona lo activó y hay presupuesto.
 *   Un borrador NUNCA se aprueba solo.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../pipeline/lib/project';
import { callClaude, canSpend, estimateTokens, loadAgentsConfig, loadPrices, parseJsonObject, usdFor } from './agents';
import { loadChannels } from './channels';
import { loadScripts } from './continuity';
import { audienceGate, isInteractiveSeries, interactiveInstructions, nextInteractiveNumber } from './interactive';
import { modeForPrompt, narrativeModeOf } from './narrative-mode';
import { all } from './db';
import { genreForPrompt } from './genres';
import { buildMemory, memoryForPrompt } from './memory';
import { contentWords } from './repetition';
import type { ScriptDef } from './script';
import { requireActiveSeries } from '../../pipeline/lib/series-archive';

export interface PlannedEpisode {
  number: number;
  title: string;
  /** Qué hace este episodio en la temporada. */
  purpose: string;
  /** Información NUEVA que recibe el espectador (al menos una). */
  newInformation: string[];
  clues: string[];
  /** Ids de misterios que se revelan aquí. */
  reveals: string[];
  consequences: string[];
  status?: 'planned' | 'written' | 'produced';
}
export interface PlannedMystery { id: string; question: string; clueEpisodes: number[]; revealIn: number | null }
export interface SeasonPlan {
  series: string;
  season: number;
  title: string;
  logline: string;
  centralConflict: string;
  secondaryConflicts: string[];
  characterArcs: { character: string; from: string; to: string; steps?: string[] }[];
  rules: string[];
  /** Verdades ocultas del universo (lo que de verdad pasa). No se revelan sin pistas previas. */
  hiddenTruths?: string[];
  mysteries: PlannedMystery[];
  episodes: PlannedEpisode[];
  /** Cómo se adapta al canal (público, tono). */
  channelFit?: string;
  status: 'draft' | 'approved' | 'discarded';
  origin: 'director' | 'manual';
  createdAt: string;
  createdBy?: string;
  approvedBy?: string;
  approvedAt?: string;
  usd?: number;
}
export interface PlanFinding { severity: 'blocking' | 'major' | 'minor'; code: string; text: string; episodes?: number[] }

const plansDir = (series: string) => path.join(ROOT, 'series', series, 'temporadas');
const planFile = (series: string, season: number) => path.join(plansDir(series), `t${season}.json`);
// Lectura directa de la cola de ideas (sin importar batch.ts, que depende de production.ts: evita ciclos).
const loadIdeas = (): { id: string; series: string; idea: string; status: string }[] => {
  const f = path.join(ROOT, 'productions', 'ideas.json');
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : [];
};
const relp = (abs: string) => path.relative(ROOT, abs).split(path.sep).join('/');

export function listPlans(series: string): SeasonPlan[] {
  const d = plansDir(series);
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).filter((f) => /^t\d+\.json$/.test(f)).map((f) => JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')) as SeasonPlan).sort((a, b) => a.season - b.season);
}
export const loadPlan = (series: string, season: number): SeasonPlan | null => (fs.existsSync(planFile(series, season)) ? (JSON.parse(fs.readFileSync(planFile(series, season), 'utf8')) as SeasonPlan) : null);
// Serie interactiva: ningún plan dicta los acontecimientos de un episodio (dependen de los votos).
export const approvedPlanFor = (series: string, number: number) => (isInteractiveSeries(series) ? null : (listPlans(series).find((p) => p.status === 'approved' && p.episodes.some((e) => e.number === number)) ?? null));
/** Último plan aprobado: en una serie interactiva solo aporta el universo (reglas, verdades ocultas, misterios). */
export const approvedUniverseFor = (series: string) => listPlans(series).filter((p) => p.status === 'approved').at(-1) ?? null;

/** Guarda un plan; la versión anterior se archiva en temporadas/historial/ (nunca se pisa). */
export function savePlan(p: SeasonPlan): string {
  const f = planFile(p.series, p.season);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  if (fs.existsSync(f)) {
    const h = path.join(plansDir(p.series), 'historial');
    fs.mkdirSync(h, { recursive: true });
    let n = 1;
    while (fs.existsSync(path.join(h, `t${p.season}.v${n}.json`))) n++;
    fs.copyFileSync(f, path.join(h, `t${p.season}.v${n}.json`));
  }
  fs.writeFileSync(f + '.tmp', JSON.stringify(p, null, 2) + '\n');
  fs.renameSync(f + '.tmp', f);
  return relp(f);
}

/** Normaliza lo que llega del modelo o del panel a un plan válido en forma (no en contenido). */
export function normalizePlan(raw: Record<string, unknown>, series: string, season: number, origin: SeasonPlan['origin']): SeasonPlan {
  const str = (v: unknown, max = 600) => (typeof v === 'string' ? v.slice(0, max) : '');
  const arr = (v: unknown, max = 300) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').map((x) => (x as string).slice(0, max)) : []);
  const eps = (Array.isArray(raw.episodes) ? raw.episodes : []) as Record<string, unknown>[];
  const mys = (Array.isArray(raw.mysteries) ? raw.mysteries : []) as Record<string, unknown>[];
  const arcs = (Array.isArray(raw.characterArcs) ? raw.characterArcs : []) as Record<string, unknown>[];
  return {
    series,
    season,
    title: str(raw.title, 120),
    logline: str(raw.logline),
    centralConflict: str(raw.centralConflict),
    secondaryConflicts: arr(raw.secondaryConflicts),
    characterArcs: arcs.map((a) => ({ character: str(a.character, 60), from: str(a.from, 300), to: str(a.to, 300), steps: arr(a.steps) })),
    rules: arr(raw.rules),
    hiddenTruths: arr(raw.hiddenTruths),
    mysteries: mys.map((m, i) => ({ id: str(m.id, 60).replace(/[^a-z0-9_-]/gi, '') || `m${i + 1}`, question: str(m.question, 300), clueEpisodes: (Array.isArray(m.clueEpisodes) ? m.clueEpisodes : []).map(Number).filter((n) => Number.isInteger(n) && n > 0), revealIn: m.revealIn === null || m.revealIn === undefined ? null : Number(m.revealIn) || null })),
    episodes: eps.map((e) => ({ number: Number(e.number), title: str(e.title, 120), purpose: str(e.purpose, 400), newInformation: arr(e.newInformation), clues: arr(e.clues), reveals: arr(e.reveals, 60), consequences: arr(e.consequences), status: (['planned', 'written', 'produced'] as const).includes(e.status as 'planned') ? (e.status as 'planned') : 'planned' })).filter((e) => Number.isInteger(e.number) && e.number > 0).sort((a, b) => a.number - b.number),
    channelFit: str(raw.channelFit),
    status: 'draft',
    origin,
    createdAt: new Date().toISOString(),
  };
}

const overlap = (a: string, b: string, ignore: string[] = []) => {
  const wa = contentWords(a, ignore);
  const wb = contentWords(b, ignore);
  if (!wa.size || !wb.size) return 0;
  let n = 0;
  for (const k of wa.keys()) if (wb.has(k)) n++;
  return n / Math.min(wa.size, wb.size);
};

/** Validación gratuita de un plan de temporada. */
export function checkSeasonPlan(p: SeasonPlan): PlanFinding[] {
  const out: PlanFinding[] = [];
  const mode = narrativeModeOf(p.series);
  const interactive = mode === 'interactiva';
  if (mode === 'independiente') out.push({ severity: 'blocking', code: 'plan_en_video_independiente', text: 'Los videos independientes no tienen temporadas: cada pieza es autónoma.' });
  if (interactive) {
    // El director fija el universo (reglas, verdades ocultas, misterios), no acontecimientos que dependan de votos futuros.
    const next = nextInteractiveNumber(p.series);
    const ready = audienceGate(p.series, next).ready;
    for (const e of p.episodes) {
      if (e.number > next) out.push({ severity: 'blocking', code: 'evento_dependiente_de_voto', text: `Ep ${e.number}: depende de votaciones que aún no ocurrieron (el próximo capítulo que se puede escribir es el ${next}). En una serie interactiva solo se planifica el universo y, como mucho, el capítulo ${next}.`, episodes: [e.number] });
      else if (e.number === next && !ready) out.push({ severity: 'blocking', code: 'decision_pendiente', text: `Ep ${e.number}: la votación del capítulo anterior no tiene resultado real registrado; no se puede planificar todavía.`, episodes: [e.number] });
    }
    for (const m of p.mysteries) if (m.revealIn !== null) out.push({ severity: 'blocking', code: 'revelacion_predeterminada', text: `«${m.question}» tiene fijado el episodio de su revelación (${m.revealIn}); en una serie interactiva eso depende de las decisiones del público. Deja la verdad oculta fijada y el momento de revelarla abierto (revealIn: null).` });
    for (const a of p.characterArcs) if (a.steps?.length) out.push({ severity: 'major', code: 'arco_predeterminado', text: `El arco de «${a.character}» fija pasos concretos; en una serie interactiva es una dirección posible, no una secuencia decidida.` });
  }
  const nums = p.episodes.map((e) => e.number);
  if (!p.episodes.length && !interactive) out.push({ severity: 'blocking', code: 'sin_episodios', text: 'El plan no tiene episodios.' });
  if (!p.centralConflict.trim()) out.push({ severity: 'blocking', code: 'sin_conflicto', text: 'Falta el conflicto central de la temporada.' });
  if (new Set(nums).size !== nums.length) out.push({ severity: 'blocking', code: 'episodio_duplicado', text: 'Hay números de episodio repetidos.' });
  for (const e of p.episodes) {
    if (!e.purpose.trim()) out.push({ severity: 'major', code: 'sin_funcion', text: `Ep ${e.number}: falta su función en la temporada.`, episodes: [e.number] });
    if (!e.newInformation.length) out.push({ severity: 'major', code: 'sin_informacion_nueva', text: `Ep ${e.number} no aporta información nueva al espectador.`, episodes: [e.number] });
    for (const r of e.reveals) if (!p.mysteries.some((m) => m.id === r)) out.push({ severity: 'minor', code: 'revelacion_sin_misterio', text: `Ep ${e.number} revela «${r}», que no está entre los misterios del plan.`, episodes: [e.number] });
  }
  for (let i = 0; i < p.episodes.length; i++)
    for (let j = i + 1; j < p.episodes.length; j++) {
      const a = p.episodes[i];
      const b = p.episodes[j];
      const o = overlap(`${a.purpose} ${a.newInformation.join(' ')}`, `${b.purpose} ${b.newInformation.join(' ')}`);
      if (o >= 0.6) out.push({ severity: 'major', code: 'repeticion_planificada', text: `Ep ${a.number} y ep ${b.number} tienen función e información casi iguales (${Math.round(o * 100)} % de palabras en común).`, episodes: [a.number, b.number] });
    }
  for (const m of p.mysteries) {
    if (m.revealIn !== null) {
      const before = m.clueEpisodes.filter((n) => n < m.revealIn!);
      if (!before.length) out.push({ severity: 'blocking', code: 'revelacion_sin_pistas', text: `El misterio «${m.question}» se revela en el ep ${m.revealIn} sin pistas en episodios anteriores.`, episodes: [m.revealIn] });
      if (!nums.includes(m.revealIn)) out.push({ severity: 'major', code: 'revelacion_fuera_del_plan', text: `«${m.question}» se revela en el ep ${m.revealIn}, que no está en el plan.` });
    }
    for (const n of m.clueEpisodes) if (!nums.includes(n)) out.push({ severity: 'minor', code: 'pista_fuera_del_plan', text: `Pista de «${m.question}» en el ep ${n}, que no está en el plan.` });
  }
  if (!interactive && p.mysteries.length && p.mysteries.every((m) => m.revealIn === null)) out.push({ severity: 'minor', code: 'sin_resoluciones', text: 'Ningún misterio se resuelve en la temporada: el espectador necesita alguna recompensa.' });

  // Choques con lo canon y decisiones pendientes.
  const mem = buildMemory(p.series);
  const canonEps = new Map(mem.episodes.filter((e) => e.status === 'approved' || e.status === 'published').map((e) => [e.number, e]));
  for (const e of p.episodes) {
    const c = canonEps.get(e.number);
    if (c && e.title && overlap(e.title + ' ' + e.purpose, c.title + ' ' + c.logline) < 0.2)
      out.push({ severity: 'major', code: 'contradice_canon', text: `Ep ${e.number} ya existe y está ${c.status === 'published' ? 'publicado' : 'aprobado'} («${c.title}»): el plan no puede reescribirlo. Planifica desde el ep ${Math.max(...canonEps.keys()) + 1}.`, episodes: [e.number] });
  }
  for (const d of mem.decisions.filter((x) => !x.outcome))
    out.push({ severity: 'minor', code: 'decision_sin_votos', text: interactive ? `La decisión de ${d.episode} no tiene el resultado real de la encuesta: el plan no puede dar por hecho ninguna rama.` : `La decisión de ${d.episode} no tiene votos registrados: el plan no puede dar por hecho su resultado; prevé ambas ramas o una decisión editorial declarada.` });
  const known = new Set([...mem.characters.map((c) => c.character), ...mem.presences.map((x) => x.who), ...mem.presences.map((x) => x.name)]);
  for (const a of p.characterArcs) if (known.size && a.character && !known.has(a.character)) out.push({ severity: 'minor', code: 'personaje_nuevo', text: `Arco de «${a.character}», que aún no aparece en la serie (personaje nuevo: hay que crearlo).` });
  return out;
}

export function approvePlan(series: string, season: number, by: string, note?: string): SeasonPlan {
  if (!by || by.trim().length < 2) throw new Error('Indica quién aprueba el plan.');
  const p = loadPlan(series, season);
  if (!p) throw new Error(`No existe el plan de la temporada ${season}.`);
  const blocking = checkSeasonPlan(p).filter((f) => f.severity === 'blocking');
  if (blocking.length) throw new Error(`El plan tiene problemas bloqueantes: ${blocking.map((f) => f.text).join(' ')}`);
  p.status = 'approved';
  p.approvedBy = by.trim() + (note ? ` — ${note.slice(0, 300)}` : '');
  p.approvedAt = new Date().toISOString();
  savePlan(p);
  return p;
}

// ---------------------------------------------------------------------------
// Ideas repetidas (antes de gastar en el guionista)

export interface IdeaMatch { against: string; kind: 'guion' | 'idea' | 'plan'; score: number; text: string }

export function ideaSimilarity(series: string, idea: string, opts: { excludeIdeaId?: string } = {}): { best: IdeaMatch | null; level: 'repetida' | 'parecida' | 'nueva'; matches: IdeaMatch[] } {
  const corpus: Omit<IdeaMatch, 'score'>[] = [
    // Logline, gancho y premisa: lo que define la idea (no todo el desarrollo, que comparte vocabulario con cualquier continuación).
    ...loadScripts(series).map((s) => ({ against: s.id, kind: 'guion' as const, text: `${s.logline} ${s.structure.hook} ${s.structure.premise}` })),
    ...loadIdeas().filter((i) => i.series === series && i.status !== 'discarded' && i.id !== opts.excludeIdeaId).map((i) => ({ against: i.id, kind: 'idea' as const, text: i.idea })),
    ...listPlans(series).filter((p) => p.status === 'approved').flatMap((p) => p.episodes.filter((e) => e.status !== 'planned').map((e) => ({ against: `t${p.season}e${e.number}`, kind: 'plan' as const, text: `${e.title} ${e.purpose}` }))),
  ];
  // Los nombres del reparto y los motivos fijos de la serie no cuentan: toda idea de la serie los comparte.
  const sf = path.join(ROOT, 'series', series, 'series.json');
  const cast = fs.existsSync(sf) ? Object.entries((JSON.parse(fs.readFileSync(sf, 'utf8')) as { cast: Record<string, { name: string; character?: string }> }).cast).flatMap(([k, v]) => [k, v.name, v.character ?? '']) : [];
  const ignore = [...cast, ...buildMemory(series).signatureMotifs];
  const matches = corpus.map((c) => ({ ...c, score: Math.round(overlap(idea, c.text, ignore) * 100) / 100 })).filter((m) => m.score >= 0.35).sort((a, b) => b.score - a.score);
  const best = matches[0] ?? null;
  return { best, matches: matches.slice(0, 5), level: !best ? 'nueva' : best.score >= 0.55 ? 'repetida' : 'parecida' };
}

// ---------------------------------------------------------------------------
// Audiencia (solo datos reales importados; sin causalidad)

export interface AudienceInsight {
  publications: number;
  enough: boolean;
  byPlatform: { platform: string; n: number; views: number | null; completion: number | null; avgWatchPct: number | null; sharesPer1k: number | null }[];
  drops: { production: string; platform: string; t_s: number; drop: number }[];
  note: string;
}

export function audienceInsights(series: string): AudienceInsight {
  let rows: { production: string; platform: string; views: number | null; completion_rate: number | null; avg_watch_s: number | null; shares: number | null; duration_s: number | null; publication: string }[] = [];
  try {
    rows = all(
      `SELECT pub.production, pub.platform, pub.id AS publication, m.views, m.completion_rate, m.avg_watch_s, m.shares, p.duration_s
       FROM publications pub JOIN productions p ON p.id = pub.production
       JOIN metrics m ON m.publication = pub.id
       JOIN (SELECT publication, MAX(CASE window WHEN '30d' THEN 4 WHEN '7d' THEN 3 WHEN '72h' THEN 2 ELSE 1 END) AS w FROM metrics GROUP BY publication) last
         ON last.publication = m.publication AND (CASE m.window WHEN '30d' THEN 4 WHEN '7d' THEN 3 WHEN '72h' THEN 2 ELSE 1 END) = last.w
       WHERE p.series = ?`,
      series,
    );
  } catch {
    rows = [];
  }
  const avg = (xs: (number | null)[]) => {
    const v = xs.filter((x): x is number => typeof x === 'number');
    return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 1000) / 1000 : null;
  };
  const platforms = [...new Set(rows.map((r) => r.platform))];
  const byPlatform = platforms.map((pl) => {
    const r = rows.filter((x) => x.platform === pl);
    return {
      platform: pl,
      n: r.length,
      views: avg(r.map((x) => x.views)),
      completion: avg(r.map((x) => x.completion_rate)),
      avgWatchPct: avg(r.map((x) => (x.avg_watch_s && x.duration_s ? x.avg_watch_s / x.duration_s : null))),
      sharesPer1k: avg(r.map((x) => (x.shares !== null && x.views ? (x.shares / x.views) * 1000 : null))),
    };
  });
  const drops: AudienceInsight['drops'] = [];
  for (const r of rows) {
    let curve: { t_s: number; pct: number }[] = [];
    try {
      curve = all('SELECT t_s, pct FROM retention WHERE publication = ? ORDER BY t_s', r.publication);
    } catch {
      curve = [];
    }
    let worst = { t_s: 0, drop: 0 };
    for (let i = 1; i < curve.length; i++) {
      const d = curve[i - 1].pct - curve[i].pct;
      if (d > worst.drop) worst = { t_s: curve[i].t_s, drop: Math.round(d * 1000) / 1000 };
    }
    if (worst.drop > 0) drops.push({ production: r.production, platform: r.platform, ...worst });
  }
  const enough = rows.length >= 5;
  return {
    publications: rows.length,
    enough,
    byPlatform,
    drops,
    note: !rows.length
      ? 'Sin datos: no hay métricas importadas de esta serie. No se infiere nada de la audiencia.'
      : enough
        ? 'Datos reales importados. Son correlaciones dentro de cada plataforma: no prueban qué causó el resultado; para eso, un experimento de una sola variable.'
        : `Muestra insuficiente (${rows.length} publicación(es) con métricas; mínimo 5): solo informativo, no se sacan conclusiones.`,
  };
}

export function audienceForPrompt(series: string): string {
  const a = audienceInsights(series);
  return [
    '### AUDIENCIA (métricas reales importadas; no inventes otras)',
    a.note,
    ...a.byPlatform.map((p) => `- ${p.platform}: ${p.n} publicación(es); vistas medias ${p.views ?? 'sin datos'}; finalización ${p.completion ?? 'sin datos'}; % visto ${p.avgWatchPct ?? 'sin datos'}; compartidos/1000 ${p.sharesPer1k ?? 'sin datos'}`),
    ...a.drops.slice(0, 5).map((d) => `- Mayor caída de retención de ${d.production} (${d.platform}) hacia el segundo ${d.t_s} (−${Math.round(d.drop * 100)} pts)`),
  ].join('\n');
}

// ---------------------------------------------------------------------------
// Directrices por episodio (gratis): lo que el guionista y el crítico deben respetar

export function episodeDirectives(series: string, number: number): { text: string; plan: SeasonPlan | null; episode: PlannedEpisode | null } {
  const mode = narrativeModeOf(series);
  const ch0 = loadChannels().find((c) => c.series.includes(series));
  const channelLine = ch0 ? `Canal «${ch0.name}»: público ${String(ch0.audience).replace(/\.+$/, '')}. Temas: ${ch0.topics.join(', ')}.` : '';
  if (mode === 'interactiva') {
    const u = approvedUniverseFor(series);
    const lines = [`## DIRECCIÓN CREATIVA — episodio ${number} (serie interactiva)`];
    if (u) {
      lines.push(`Universo aprobado (plan ${u.season} «${u.title}», ${u.approvedBy}). Conflicto central: ${u.centralConflict}`);
      lines.push(...u.rules.map((r) => `Regla del universo: ${r}`));
      lines.push(...(u.hiddenTruths ?? []).map((t) => `Verdad oculta (fija; NO la reveles sin pistas previas): ${t}`));
      lines.push(...u.mysteries.map((m) => `Misterio del universo: «${m.question}» (cuándo se revela depende de las decisiones del público).`));
    } else lines.push('Sin universo aprobado por el director: usa la biblia para las reglas y los misterios.');
    lines.push(interactiveInstructions(series, number), channelLine);
    return { text: lines.filter(Boolean).join('\n'), plan: null, episode: null };
  }
  if (mode === 'independiente') return { text: [`## DIRECCIÓN CREATIVA — video independiente`, 'Pieza autónoma: completa en sí misma, sin continuidad con otros videos ni promesas de continuación.', channelLine].filter(Boolean).join('\n'), plan: null, episode: null };
  const plan = approvedPlanFor(series, number);
  const ep = plan?.episodes.find((e) => e.number === number) ?? null;
  const mem = buildMemory(series);
  const lines: string[] = [`## DIRECCIÓN CREATIVA — episodio ${number}`];
  if (plan && ep) {
    lines.push(
      `Plan de temporada ${plan.season} «${plan.title}» (aprobado por ${plan.approvedBy}). Conflicto central: ${plan.centralConflict}`,
      `Función de este episodio: ${ep.purpose}`,
      `Información NUEVA que debe recibir el espectador: ${ep.newInformation.join(' · ') || '—'}`,
      ep.clues.length ? `Pistas a sembrar: ${ep.clues.join(' · ')}` : '',
      ep.reveals.length ? `Se revela aquí: ${ep.reveals.map((r) => plan.mysteries.find((m) => m.id === r)?.question ?? r).join(' · ')}` : 'No se resuelve ningún misterio en este episodio.',
      ep.consequences.length ? `Consecuencias que deben verse: ${ep.consequences.join(' · ')}` : '',
      ...plan.mysteries.filter((m) => m.revealIn !== null && m.revealIn > number).map((m) => `NO reveles todavía: «${m.question}» (se revela en el ep ${m.revealIn}).`),
      ...plan.characterArcs.map((a) => `Arco de ${a.character}: de «${a.from}» a «${a.to}»${a.steps?.length ? ` (pasos: ${a.steps.join(' → ')})` : ''}.`),
      ...plan.rules.map((r) => `Regla del universo: ${r}`),
    );
  } else lines.push('Sin plan de temporada aprobado para este episodio: aporta al menos una información nueva y no resuelvas los misterios abiertos sin pistas previas.');
  if (mode === 'antologia') {
    lines.push('Antología: historia independiente; comparte identidad audiovisual con la serie, no acontecimientos ni reglas de otros episodios.');
    if (channelLine) lines.push(channelLine);
    return { text: lines.filter(Boolean).join('\n'), plan, episode: ep };
  }
  const open = mem.mysteries.filter((m) => m.state === 'open' && m.status !== 'discarded');
  if (open.length) lines.push(`Misterios abiertos en la memoria: ${open.map((m) => `«${m.question}»`).join(', ')}.`);
  for (const d of mem.decisions) if (!d.outcome) lines.push(`La decisión de ${d.episode} NO tiene votos: no inventes el resultado; si el episodio la continúa, necesita votos reales o una decisión editorial registrada.`);
  const ch = loadChannels().find((c) => c.series.includes(series));
  if (ch) lines.push(`Canal «${ch.name}»: público ${String(ch.audience).replace(/\.+$/, "")}. Temas: ${ch.topics.join(', ')}.`);
  return { text: lines.filter(Boolean).join('\n'), plan, episode: ep };
}

// ---------------------------------------------------------------------------
// Borrador de plan con la API (agente «director»)

const SYSTEM = `Eres el director creativo de un estudio de cortos animados verticales de ~60 s en español.
Diseñas temporadas con lógica: cada misterio tiene pistas ANTES de su revelación, cada episodio aporta información nueva,
las consecuencias se acumulan y los personajes cambian. Respetas lo canon (episodios aprobados o publicados) y nunca das por
resuelta una decisión del público sin votos registrados. No inventes estadísticas, tendencias ni resultados de audiencia:
usa solo los datos que se te dan. Evita repetir mecanismos de episodios anteriores.
Devuelve SOLO un objeto JSON:
{"title","logline","centralConflict","secondaryConflicts":[],"characterArcs":[{"character","from","to","steps":[]}],
 "rules":[],"hiddenTruths":[],"mysteries":[{"id","question","clueEpisodes":[números],"revealIn":número|null}],
 "episodes":[{"number","title","purpose","newInformation":[],"clues":[],"reveals":[ids de misterios],"consequences":[]}],
 "channelFit":"cómo se adapta al público y tono del canal"}`;

export async function draftSeasonPlan(series: string, opts: { season: number; episodes: number; idea?: string; by: string; log?: (m: string) => void }): Promise<{ plan: SeasonPlan; findings: PlanFinding[]; file: string; usd: number }> {
  requireActiveSeries(series, 'planificar temporadas');
  const mode = narrativeModeOf(series);
  if (mode === 'independiente') throw new Error('Video independiente: no hay temporadas que planificar. Cambia la modalidad de la serie si quieres continuidad.');
  const interactive = mode === 'interactiva';
  const nextI = interactive ? nextInteractiveNumber(series) : 0;
  // Serie interactiva: solo se puede pedir el universo y, como mucho, el próximo capítulo si su voto previo está cerrado.
  const epsWanted = interactive ? (audienceGate(series, nextI).ready ? Math.min(opts.episodes, 1) : 0) : opts.episodes;
  const log = opts.log ?? (() => {});
  const cfg = loadAgentsConfig();
  const a = cfg.agents.director;
  const fixture = !!process.env.FACTORY_DIRECTOR_FIXTURE;
  const existing = loadPlan(series, opts.season);
  if (existing?.status === 'approved') throw new Error(`La temporada ${opts.season} ya tiene un plan aprobado: crea otra temporada o descártalo primero.`);
  const dir = path.join(ROOT, 'series', series);
  const bible = fs.existsSync(path.join(dir, 'biblia.md')) ? fs.readFileSync(path.join(dir, 'biblia.md'), 'utf8') : '(sin biblia)';
  const ch = loadChannels().find((c) => c.series.includes(series));
  const scripts: ScriptDef[] = loadScripts(series);
  const mem = buildMemory(series);
  const canonMax = Math.max(0, ...mem.episodes.filter((e) => e.status === 'approved' || e.status === 'published').map((e) => e.number));
  const user = [
    `## SERIE ${series}\n### Biblia\n${bible}`,
    genreForPrompt(series),
    ch ? `## CANAL «${ch.name}»\nPúblico: ${ch.audience}\nTemas: ${ch.topics.join(', ')}\n${ch.description}` : '',
    memoryForPrompt(mem, { includeDraft: true }),
    `## EPISODIOS ESCRITOS (${scripts.length})\n${scripts.map((s) => `- ${s.id} «${s.workingTitle}»: ${s.logline}\n  revelación: ${s.structure.reveal}\n  continuación: ${s.structure.continuation ?? '—'}`).join('\n') || '(ninguno)'}`,
    audienceForPrompt(series),
    modeForPrompt(series),
    interactive
      ? `## PETICIÓN (serie interactiva)\nPlan del UNIVERSO de la temporada ${opts.season}: conflicto central, reglas, verdades ocultas ("hiddenTruths": lo que de verdad pasa, fijo) y misterios con "revealIn": null (cuándo se revelan depende del público). NO planifiques acontecimientos de capítulos futuros: dependen de votaciones que aún no ocurrieron. ${epsWanted ? `"episodes" puede incluir SOLO el capítulo ${nextI} (el siguiente a la decisión ya votada).` : '"episodes" debe ir vacío: la votación pendiente aún no tiene resultado real.'}${opts.idea ? `\nIdea de la persona responsable: ${opts.idea}` : ''}`
      : `## PETICIÓN\nPlan de la temporada ${opts.season} con ${opts.episodes} episodios, numerados desde el ${canonMax + 1}${canonMax ? ` (del 1 al ${canonMax} ya son canon)` : ''}.${mode === 'antologia' ? ' Antología: cada episodio es una historia independiente con la misma identidad audiovisual; sin acontecimientos ni reglas compartidas entre episodios.' : ''}${opts.idea ? `\nIdea de la persona responsable: ${opts.idea}` : ''}`,
  ].filter(Boolean).join('\n\n');
  if (!fixture) {
    const why = canSpend('director', cfg);
    if (why) throw new Error(why);
    const est = usdFor(a.model, { input: estimateTokens(SYSTEM + user), output: Math.min(a.maxTokens, 8000), cacheRead: 0, cacheWrite: 0 }, loadPrices());
    if (est > a.maxUsdPerCall) throw new Error(`El plan costaría ~${est.toFixed(3)} USD, más que el tope por llamada del director (${a.maxUsdPerCall}).`);
  }
  log(`Director creativo: borrador de la temporada ${opts.season} (${fixture ? 'fixture' : a.model})…`);
  const r = await callClaude({ agent: 'director', model: a.model, effort: a.effort, maxTokens: a.maxTokens, system: SYSTEM, messages: [{ role: 'user', content: user }], episode: `${series}-t${opts.season}`, series, kind: 'plan', item: `plan#t${opts.season}` });
  const plan = normalizePlan(parseJsonObject<Record<string, unknown>>(r.text), series, opts.season, 'director');
  plan.createdBy = opts.by;
  plan.usd = Math.round(r.usd * 10000) / 10000;
  const findings = checkSeasonPlan(plan);
  const file = savePlan(plan);
  log(`Borrador guardado en ${file} (${findings.length} observación(es)). Una persona debe revisarlo y aprobarlo.`);
  return { plan, findings, file, usd: r.usd };
}
