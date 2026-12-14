/**
 * Orquestador de producciones: una máquina de etapas reanudable.
 *
 * Cada producción vive en productions/<id>/ (brief.json, state.json, log.jsonl, qc, paquetes).
 * Cada etapa es idempotente y guarda lo que produjo; si algo falla, `run` continúa desde la
 * primera etapa no terminada sin repetir lo hecho ni volver a pagar (el audio además tiene
 * caché por hash). Las etapas que requieren a una persona se detienen en `waiting_input`
 * (falta material creativo) o `waiting_approval` (gasto o publicación).
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, loadProject, loadManifest } from '../../pipeline/lib/project';
import { readLedger } from '../../pipeline/lib/ledger';
import { CHARACTER_META, SETS } from '../../src/engine/registry';
import type { Timeline } from '../../src/engine/types';
import { checkProposal, type Proposal } from './proposal';
import { checkScriptEditorial, type ScriptDef } from './script';
import { formatReport, readJson, validateEpisode } from './validate';
import { loadChannel, loadChannels, PLATFORMS, type Platform } from './channels';
import { isPaused } from './control';
import { isSeriesArchived, requireActiveSeries } from '../../pipeline/lib/series-archive';
import { isInteractiveSeries, nextInteractiveNumber, requireAudienceGate, requireAudienceBasis } from './interactive';

export const PRODUCTIONS = path.join(ROOT, 'productions');

export const STAGES = [
  'research', 'selection', 'rights', 'script', 'review', 'storyboard', 'cast', 'sets', 'estimate', 'approval_budget',
  'audio', 'animation', 'render', 'qc', 'cover', 'packages', 'approval_publish', 'distribution',
  'metrics', 'analysis', 'learnings',
] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_LABELS: Record<Stage, string> = {
  research: 'Investigación', selection: 'Selección de historia', rights: 'Fuentes y derechos', script: 'Guion', review: 'Revisión narrativa',
  storyboard: 'Storyboard', cast: 'Personajes', sets: 'Escenarios', estimate: 'Estimación de costos',
  approval_budget: 'Aprobación de presupuesto', audio: 'Audio', animation: 'Animación (timeline)', render: 'Render',
  qc: 'Control de calidad', cover: 'Portada', packages: 'Paquetes de publicación', approval_publish: 'Aprobación final',
  distribution: 'Distribución', metrics: 'Estadísticas', analysis: 'Análisis', learnings: 'Optimización',
};

export type StageStatus = 'pending' | 'running' | 'done' | 'skipped' | 'waiting_input' | 'waiting_approval' | 'waiting_data' | 'failed';

export interface StageState {
  status: StageStatus;
  attempts: number;
  startedAt?: string;
  finishedAt?: string;
  note?: string;
  error?: string;
  progress?: number;
  outputs?: Record<string, unknown>;
}

export interface Brief {
  id: string;
  channel: string;
  series: string;
  idea?: string;
  topic?: string;
  source?: string;
  style?: string;
  durationTarget: number;
  platforms: Platform[];
  /** Presupuesto en créditos que una PERSONA aprobó al crear el brief (0 = pedir aprobación). */
  maxCredits: number;
  budgetApprovedBy?: string;
  proposal?: string;
  script?: string;
  episode?: string;
  /** Segundo del video para la portada (opcional). */
  coverAt?: number;
  coverText?: string;
  createdBy?: string;
  /** Si es true y no hay guion, la etapa «script» lo escribe con el guionista automático a partir de `idea`. */
  autoWrite?: boolean;
  /** Notas iniciales para el guionista (tono, personajes, restricciones). */
  writerNotes?: string;
  /** Id de la idea de la cola (productions/ideas.json) que originó la producción. */
  ideaId?: string;
  /** Una persona autorizó escribir una idea parecida a otra ya contada. */
  allowRepeat?: boolean;
}

export interface Approval {
  by: string;
  at: string;
  credits?: number;
  note?: string;
}

export interface ProductionState {
  id: string;
  brief: Brief;
  createdAt: string;
  updatedAt: string;
  status: 'active' | 'waiting' | 'failed' | 'ready' | 'published' | 'archived';
  currentStage: Stage | null;
  stages: Record<Stage, StageState>;
  approvals: { budget?: Approval; publicacion?: Approval; /** Aprobación editorial del guion (revisión narrativa). */ editorial?: Approval };
  /** Rechazo de una persona: la producción queda archivada y no se vuelve a ejecutar. */
  rejected?: Approval & { reason: string };
  /** Historial de correcciones pedidas (notas al guionista). */
  revisions?: { by: string; at: string; notes: string; ok: boolean; usd: number }[];
  files: { proposal?: string; script?: string; episode?: string; master?: string; cover?: string; qc?: string };
}

// ---------------------------------------------------------------------------
// Persistencia
// ---------------------------------------------------------------------------

export const prodDir = (id: string) => {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new Error(`Id de producción inválido: ${id}`);
  return path.join(PRODUCTIONS, id);
};
const rel = (abs: string) => path.relative(ROOT, abs).split(path.sep).join('/');
const absOf = (r: string) => path.resolve(ROOT, r);

export function loadState(id: string): ProductionState {
  const f = path.join(prodDir(id), 'state.json');
  if (!fs.existsSync(f)) throw new Error(`No existe la producción ${id}`);
  return migrateState(JSON.parse(fs.readFileSync(f, 'utf8')) as ProductionState);
}

/**
 * Producciones creadas antes de una etapa nueva: se añade la etapa sin tocar lo demás.
 * «review» (revisión narrativa): si el audio ya se generó, queda «skipped» (no se reescribe la
 * historia de algo ya producido); si no, queda pendiente y se ejecuta antes de gastar en audio.
 */
export function migrateState(st: ProductionState): ProductionState {
  for (const stage of STAGES) {
    if (st.stages[stage]) continue;
    if (stage === 'review') {
      const audio = st.stages.audio?.status;
      st.stages.review = audio === 'done' || audio === 'skipped' || !st.files.script
        ? { status: 'skipped', attempts: 0, note: !st.files.script ? 'Episodio sin guion estructurado.' : 'Producción anterior a la revisión narrativa: el audio ya estaba generado.' }
        : { status: 'pending', attempts: 0 };
    } else st.stages[stage] = { status: 'pending', attempts: 0 };
  }
  return st;
}

export function saveState(s: ProductionState) {
  s.updatedAt = new Date().toISOString();
  const f = path.join(prodDir(s.id), 'state.json');
  fs.writeFileSync(f + '.tmp', JSON.stringify(s, null, 2));
  fs.renameSync(f + '.tmp', f); // escritura atómica: un corte no deja el estado a medias
}

export function listProductions(): ProductionState[] {
  if (!fs.existsSync(PRODUCTIONS)) return [];
  return fs
    .readdirSync(PRODUCTIONS)
    .filter((d) => fs.existsSync(path.join(PRODUCTIONS, d, 'state.json')))
    .map((d) => loadState(d))
    .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
}

export function log(id: string, stage: Stage | null, level: 'info' | 'warn' | 'error', msg: string) {
  fs.appendFileSync(path.join(prodDir(id), 'log.jsonl'), JSON.stringify({ at: new Date().toISOString(), stage, level, msg }) + '\n');
}

export function readLog(id: string, limit = 500): { at: string; stage: string | null; level: string; msg: string }[] {
  const f = path.join(prodDir(id), 'log.jsonl');
  if (!fs.existsSync(f)) return [];
  return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).slice(-limit).map((l) => JSON.parse(l));
}

export function checkBrief(b: Brief): string[] {
  const e: string[] = [];
  if (!b.id || !/^[a-z0-9][a-z0-9-]*$/.test(b.id)) e.push('id: minúsculas, números y guiones');
  if (!b.channel) e.push('falta channel');
  if (!b.series) e.push('falta series');
  if (!(b.durationTarget >= 10 && b.durationTarget <= 600)) e.push('durationTarget entre 10 y 600 s');
  if (!Array.isArray(b.platforms) || !b.platforms.length || b.platforms.some((p) => !PLATFORMS.includes(p))) e.push(`platforms: ${PLATFORMS.join(', ')}`);
  if (typeof b.maxCredits !== 'number' || b.maxCredits < 0) e.push('maxCredits ≥ 0');
  if (b.maxCredits > 0 && !b.budgetApprovedBy) e.push('maxCredits > 0 exige budgetApprovedBy (quién aprobó ese gasto)');
  if (b.autoWrite && !b.idea?.trim()) e.push('autoWrite exige una idea');
  if (b.autoWrite && (b.script || b.episode)) e.push('autoWrite no se combina con script/episode ya escritos');
  for (const k of ['proposal', 'script', 'episode'] as const) if (b[k] && !fs.existsSync(absOf(b[k]!))) e.push(`${k}: no existe ${b[k]}`);
  return e;
}

export function createProduction(brief: Brief): ProductionState {
  const errs = checkBrief(brief);
  if (errs.length) throw new Error('Brief inválido:\n  - ' + errs.join('\n  - '));
  requireActiveSeries(brief.series, 'crear producciones');
  const ch = loadChannel(brief.channel);
  if (ch.status !== 'active') throw new Error(`El canal "${ch.name}" es una plantilla (${ch.status}); actívalo antes de producir.`);
  if (!ch.series.includes(brief.series)) throw new Error(`La serie ${brief.series} no pertenece al canal ${ch.id}.`);
  const dir = prodDir(brief.id);
  if (fs.existsSync(path.join(dir, 'state.json'))) throw new Error(`La producción ${brief.id} ya existe; usa "run ${brief.id}".`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'brief.json'), JSON.stringify(brief, null, 2));
  const now = new Date().toISOString();
  const stages = Object.fromEntries(STAGES.map((s) => [s, { status: 'pending', attempts: 0 } as StageState])) as Record<Stage, StageState>;
  const st: ProductionState = { id: brief.id, brief, createdAt: now, updatedAt: now, status: 'active', currentStage: 'research', stages, approvals: {}, files: {} };
  if (brief.proposal) st.files.proposal = brief.proposal;
  if (brief.script) st.files.script = brief.script;
  if (brief.episode) st.files.episode = brief.episode;
  saveState(st);
  log(brief.id, null, 'info', `Producción creada para el canal ${ch.name}, serie ${brief.series}.`);
  return st;
}

// ---------------------------------------------------------------------------
// Etapas
// ---------------------------------------------------------------------------

type Result = { status: StageStatus; note?: string; outputs?: Record<string, unknown> };
type Ctx = { st: ProductionState; dir: string; say: (msg: string, level?: 'info' | 'warn' | 'error') => void; progress: (pct: number) => void };

const proposalFile = (c: Ctx) => c.st.files.proposal ?? (fs.existsSync(path.join(c.dir, 'proposal.json')) ? rel(path.join(c.dir, 'proposal.json')) : undefined);
const episodeFile = (c: Ctx) => {
  if (!c.st.files.episode) throw new Error('No hay episodio todavía (etapa script).');
  return c.st.files.episode;
};
const masterFile = (c: Ctx) => path.join(c.dir, 'work', 'master.mp4');

const RUNNERS: Record<Stage, (c: Ctx) => Promise<Result> | Result> = {
  research: (c) => {
    const f = proposalFile(c);
    if (f) {
      const chk = checkProposal(readJson<Proposal>(absOf(f)));
      if (!chk.ok) return { status: 'failed', note: 'Propuesta inválida: ' + chk.errors.join('; ') };
      c.st.files.proposal = f;
      return { status: 'done', outputs: { proposal: f, warnings: chk.warnings } };
    }
    if (c.st.files.script || c.st.files.episode) return { status: 'skipped', note: 'El brief trae guion o episodio; no hace falta investigación.' };
    if (c.st.brief.autoWrite) return { status: 'skipped', note: 'Idea aportada en el brief: el guionista automático la desarrolla en la etapa de guion (ficción original).' };
    return { status: 'waiting_input', note: `Falta ${rel(path.join(c.dir, 'proposal.json'))}. Genérala con las skills viral-research / episode-creator y valida con "factory proposal check".` };
  },
  selection: (c) => {
    const f = proposalFile(c);
    if (!f) return { status: 'skipped', note: 'Sin propuesta (material aportado en el brief).' };
    const p = readJson<Proposal>(absOf(f));
    if (p.status === 'selected' || p.status === 'produced') return { status: 'done', outputs: { title: p.title } };
    if (p.status === 'rejected') return { status: 'failed', note: 'La propuesta fue rechazada.' };
    return { status: 'waiting_input', note: 'Marca la propuesta como "selected" (panel o JSON) para continuar.' };
  },
  rights: (c) => {
    const notes: string[] = [];
    let declared = true;
    const f = proposalFile(c);
    const script = c.st.files.script ? readJson<ScriptDef>(absOf(c.st.files.script)) : null;
    const type = script?.contentType ?? (f ? readJson<Proposal>(absOf(f)).contentType : 'ficcion_original');
    const sources = [...(script?.sources ?? []), ...(f ? readJson<Proposal>(absOf(f)).sources : [])];
    if (type !== 'ficcion_original' && !sources.length) {
      declared = false;
      notes.push(`Contenido "${type}" sin fuentes declaradas.`);
    }
    for (const s of sources) if (!s.rights) (declared = false), notes.push(`Fuente sin derechos: ${s.title}`);
    notes.push(`Tipo de contenido: ${type}. Fuentes: ${sources.map((s) => `${s.title} (${s.rights})`).join('; ') || 'ninguna (ficción original)'}.`);
    notes.push('Voces, efectos y música: ElevenLabs. El uso comercial exige un plan de pago activo (docs/research/plataformas-y-apis.md §ElevenLabs); el plan de la cuenta no se puede leer con la clave actual.');
    return declared
      ? { status: 'done', outputs: { declared, detail: notes.join('\n') } }
      : { status: 'waiting_input', note: notes.join(' '), outputs: { declared, detail: notes.join('\n') } };
  },
  script: async (c) => {
    if (c.st.files.script) {
      const { compileScriptFile } = await import('../commands');
      const r = compileScriptFile(c.st.files.script);
      for (const w of r.warnings) c.say(`compilador: ${w}`, 'warn');
      for (const e of r.editorial) c.say(`guion: ${e}`, 'error');
      c.say(formatReport(r.report));
      if (!r.report.ok || r.editorial.length) return { status: 'failed', note: 'El guion no compila o le faltan campos editoriales (ver log).' };
      c.st.files.episode = rel(r.out);
      return { status: 'done', outputs: { episode: rel(r.out), stats: r.report.stats } };
    }
    if (c.st.files.episode) {
      const p = loadProject(c.st.files.episode);
      const r = validateEpisode(p.series, p.episode, null);
      c.say(formatReport(r));
      return r.ok ? { status: 'done', outputs: { episode: c.st.files.episode } } : { status: 'failed', note: 'El episodio no pasa la validación.' };
    }
    if (c.st.brief.autoWrite && c.st.brief.idea) {
      // Director creativo (gratis): no se paga al guionista por una idea ya contada.
      const { ideaSimilarity } = await import('./director');
      const sim = ideaSimilarity(c.st.brief.series, c.st.brief.idea, { excludeIdeaId: c.st.brief.ideaId });
      if (sim.level === 'repetida' && !c.st.brief.allowRepeat)
        return { status: 'waiting_input', note: `Idea repetida: se parece en un ${Math.round(sim.best!.score * 100)} % a ${sim.best!.kind} ${sim.best!.against} («${sim.best!.text.slice(0, 120)}»). Cambia la idea, rechaza la producción o, si es una variación deliberada, autorízala con "factory allow-repeat ${c.st.id} --by <nombre>".`, outputs: { similar: sim.matches } };
      const { writeEpisode } = await import('./writer');
      const w = await writeEpisode({ series: c.st.brief.series, idea: c.st.brief.idea, durationTarget: c.st.brief.durationTarget, notes: c.st.brief.writerNotes, production: c.st.id, ideaId: c.st.brief.ideaId, allowRepeat: true }, (m) => c.say(m));
      for (const x of w.warnings.slice(0, 20)) c.say(`guionista: ${x}`, 'warn');
      if (!w.ok) {
        for (const e of w.errors) c.say(`guionista: ${e}`, 'error');
        // La estructura narrativa no se aprobó: se detiene ANTES de escribir el guion audiovisual y pide a una persona.
        if (w.structure && !w.structure.approved)
          return { status: 'waiting_input', note: `Estructura narrativa sin aprobar${w.structure.critique ? ` (${w.structure.critique.total}/100, ${w.structure.critique.verdict})` : ''}: no se escribió el guion audiovisual. Revísala en el panel o apruébala con "factory structure approve ${w.structure.file} --by <nombre>"; al continuar se reutiliza sin volver a pagarla. ${w.errors[0] ?? ''}`, outputs: { writerUsd: w.usd, attempts: w.attempts, structure: w.structure } };
        return { status: 'failed', note: `El guionista no logró un guion válido en ${w.attempts} intento(s) (${w.usd.toFixed(3)} USD). Borrador: ${w.draftFile ?? '—'}.`, outputs: { writerUsd: w.usd, attempts: w.attempts } };
      }
      c.st.files.script = w.scriptFile;
      c.st.files.episode = w.episodeFile;
      return { status: 'done', note: `Guion escrito automáticamente (${w.attempts} intento(s), ${w.usd.toFixed(3)} USD)${w.structure ? `; estructura ${w.structure.critique ? `${w.structure.critique.total}/100` : 'sin crítico'}${w.structure.by ? ` aprobada por ${w.structure.by}` : ''}` : ''}.`, outputs: { episode: w.episodeFile, script: w.scriptFile, writerUsd: w.usd, attempts: w.attempts, usage: w.usage, ...(w.structure ? { structure: w.structure } : {}) } };
    }
    return { status: 'waiting_input', note: `Falta el guion: escribe series/${c.st.brief.series}/scripts/<id>.script.json (skill scriptwriter) y añádelo con "factory attach ${c.st.id} script <archivo>".` };
  },
  review: async (c) => {
    if (!c.st.files.script) return { status: 'skipped', note: 'Episodio sin guion estructurado: la revisión narrativa es manual.' };
    const { reviewAndCorrect } = await import('./review');
    const before = fs.readFileSync(absOf(c.st.files.script), 'utf8');
    const run = await reviewAndCorrect(c.st.files.script, { production: c.st.id, log: (m) => c.say(m) });
    if (fs.readFileSync(absOf(c.st.files.script), 'utf8') !== before) {
      // El corrector cambió el guion: lo que venía después (storyboard, estimación…) se rehace.
      for (const s of STAGES.slice(STAGES.indexOf('review') + 1)) if (c.st.stages[s].status !== 'pending') c.st.stages[s] = { status: 'pending', attempts: c.st.stages[s].attempts };
      delete c.st.approvals.budget;
      delete c.st.approvals.editorial;
      c.say('El guion cambió tras la corrección: se reabren las etapas siguientes y se anula la aprobación de presupuesto previa.', 'warn');
    }
    const last = run.cycles[run.cycles.length - 1]?.critique;
    const outputs = { outcome: run.outcome, total: last?.total ?? null, verdict: last?.verdict ?? null, cycles: run.cycles.length, corrections: run.cycles.filter((x) => x.correction).length, findings: run.deterministic.length };
    if (run.outcome === 'aprobado') return { status: 'done', note: run.note, outputs };
    const ed = c.st.approvals.editorial;
    // Una persona revisó el guion: basta su aprobación si no hubo crítico; para anular un bloqueo o una
    // intervención pedida tuvo que escribir el motivo («ANULA REVISIÓN: …»), que queda registrado.
    if (ed && (run.outcome === 'sin_critico' || ed.note?.startsWith('ANULA REVISIÓN')))
      return { status: 'done', note: `Aprobación editorial de ${ed.by}${ed.note ? ` («${ed.note}»)` : ''}. Revisión automática: ${run.outcome}.`, outputs: { ...outputs, editorial: ed } };
    if (run.outcome === 'sin_critico') return { status: 'waiting_approval', note: `${run.note} Revisa el guion y apruébalo en el panel (Aprobación editorial).`, outputs };
    return { status: 'waiting_input', note: `Intervención humana: ${run.note}`, outputs };
  },
  storyboard: async (c) => {
    const { buildStoryboard } = await import('../commands');
    const r = await buildStoryboard(episodeFile(c));
    const outputs: Record<string, unknown> = { html: rel(r.html), sheet: rel(r.sheet), frames: r.frames, estimatedDuration: Math.round(r.timeline.duration * 10) / 10 };
    // Director audiovisual (gratis): revisa el guion antes de gastar en audio y de renderizar.
    if (c.st.files.script && fs.existsSync(absOf(c.st.files.script))) {
      const { avReviewFile, saveAvReport } = await import('./av-director');
      const av = avReviewFile(c.st.files.script);
      const count = (sev: string) => av.findings.filter((f) => f.severity === sev).length;
      outputs.av = { report: saveAvReport(av, c.st.id), blocking: count('blocking'), major: count('major'), minor: count('minor'), missing: av.missing };
      const blocking = av.findings.filter((f) => f.severity === 'blocking');
      if (blocking.length) return { status: 'waiting_input', note: `Dirección audiovisual: ${blocking.map((f) => f.text).join(' ')} Corrige el guion (o crea el recurso) y reanuda.`, outputs };
      if (count('major')) c.say(`Dirección audiovisual: ${count('major')} aviso(s) grave(s) — ver productions/${c.st.id}/direccion-audiovisual.json.`, 'warn');
    }
    return { status: 'done', outputs };
  },
  cast: (c) => {
    const p = loadProject(episodeFile(c));
    const missing: string[] = [];
    for (const s of p.episode.sets) for (const a of s.actors ?? []) if (!CHARACTER_META[a.character]) missing.push(`personaje ${a.character}`);
    for (const l of Object.values(p.episode.lines)) if (!p.series.cast[l.speaker]) missing.push(`voz ${l.speaker}`);
    if (missing.length) return { status: 'waiting_input', note: `Faltan: ${[...new Set(missing)].join(', ')} (skills character-designer / voice-director).` };
    const chars = [...new Set(p.episode.sets.flatMap((s) => (s.actors ?? []).map((a) => a.character)))];
    return { status: 'done', outputs: { characters: chars, speakers: [...new Set(Object.values(p.episode.lines).map((l) => l.speaker))] } };
  },
  sets: (c) => {
    const p = loadProject(episodeFile(c));
    const missing = p.episode.sets.filter((s) => !SETS[s.type]).map((s) => s.type);
    if (missing.length) return { status: 'waiting_input', note: `Faltan escenarios: ${missing.join(', ')} (skill environment-designer).` };
    return { status: 'done', outputs: { sets: p.episode.sets.map((s) => s.type) } };
  },
  estimate: async (c) => {
    const { estimateEpisode } = await import('../commands');
    const e = estimateEpisode(episodeFile(c));
    c.say(`Créditos por gastar: ~${e.pendingCredits} (sin caché serían ~${e.totalCreditsIfUncached}).`);
    return { status: 'done', outputs: { pendingCredits: e.pendingCredits, totalIfUncached: e.totalCreditsIfUncached, pendingUsd: e.pendingUsd, items: e.items.length } };
  },
  approval_budget: (c) => {
    const need = Number(c.st.stages.estimate.outputs?.pendingCredits ?? NaN);
    if (!Number.isFinite(need)) return { status: 'failed', note: 'Falta la estimación.' };
    if (need === 0) return { status: 'done', note: 'No hay gasto: todo el audio está en caché o se reutiliza.', outputs: { approvedCredits: 0 } };
    const a = c.st.approvals.budget;
    if (a && (a.credits ?? 0) >= need) return { status: 'done', note: `Aprobado por ${a.by}.`, outputs: { approvedCredits: a.credits } };
    const b = c.st.brief;
    if (b.maxCredits >= need && b.budgetApprovedBy) {
      c.st.approvals.budget = { by: b.budgetApprovedBy, at: new Date().toISOString(), credits: b.maxCredits, note: 'Presupuesto aprobado en el brief' };
      return { status: 'done', note: `Dentro del presupuesto del brief (${b.maxCredits}).`, outputs: { approvedCredits: b.maxCredits } };
    }
    return { status: 'waiting_approval', note: `Se necesitan ~${need} créditos de ElevenLabs. Aprueba con "factory approve ${c.st.id} presupuesto --credits ${Math.ceil(need * 1.1)}" o desde el panel.` };
  },
  audio: async (c) => {
    const rv = c.st.stages.review;
    if (rv && rv.status !== 'done' && rv.status !== 'skipped') return { status: 'failed', note: 'La revisión narrativa no está superada: no se genera audio de pago con errores narrativos pendientes.' };
    const approved = Number(c.st.stages.approval_budget.outputs?.approvedCredits ?? 0);
    process.env.FACTORY_MAX_CREDITS = String(approved);
    process.env.FACTORY_PRODUCTION = c.st.id;
    const before = readLedger().length;
    const { generateAudio } = await import('../../pipeline/audio');
    await generateAudio(episodeFile(c));
    const spent = readLedger().slice(before).filter((e) => e.action === 'generate').reduce((a, e) => a + (e.estimatedCredits ?? 0), 0);
    return { status: 'done', outputs: { generatedEstimatedCredits: Math.round(spent) } };
  },
  animation: async (c) => {
    const { writeTimeline } = await import('../../pipeline/timeline');
    const { p, tl } = writeTimeline(episodeFile(c));
    const r = validateEpisode(p.series, p.episode, loadManifest(p));
    c.say(formatReport(r));
    if (!r.ok) return { status: 'failed', note: 'El timeline con audio real tiene errores (ver log).' };
    return { status: 'done', outputs: { duration: Math.round(tl.duration * 100) / 100, shots: tl.shots.length, warnings: r.warnings } };
  },
  render: async (c) => {
    const { renderEpisode } = await import('../../pipeline/render');
    const out = masterFile(c);
    await renderEpisode(episodeFile(c), { outFile: out, onProgress: c.progress });
    c.st.files.master = rel(out);
    return { status: 'done', outputs: { master: rel(out), bytes: fs.statSync(out).size } };
  },
  qc: async (c) => {
    const { runQc, qcMarkdown } = await import('./qc');
    const p = loadProject(episodeFile(c));
    const timeline = JSON.parse(fs.readFileSync(path.join(p.genAbs, 'timeline.json'), 'utf8')) as Timeline;
    const spent = readLedger().filter((e) => e.production === c.st.id && e.action === 'generate').reduce((a, e) => a + (e.estimatedCredits ?? 0), 0);
    const rights = c.st.stages.rights.outputs as { declared: boolean; detail: string } | undefined;
    const r = runQc({ project: p, videoFile: masterFile(c), timeline, budget: { approved: Number(c.st.approvals.budget?.credits ?? 0), spent: Math.round(spent) }, rights });
    fs.writeFileSync(path.join(c.dir, 'qc.json'), JSON.stringify(r, null, 2));
    fs.writeFileSync(path.join(c.dir, 'qc.md'), qcMarkdown(r));
    c.st.files.qc = rel(path.join(c.dir, 'qc.md'));
    const failed = r.items.filter((i) => i.blocking && i.status === 'fail').map((i) => i.label);
    if (failed.length) return { status: 'failed', note: 'QC bloqueante: ' + failed.join('; '), outputs: { ok: false } };
    return { status: 'done', note: `${r.warnings} aviso(s), ${r.manual} punto(s) de revisión humana.`, outputs: { ok: true, warnings: r.warnings, manual: r.manual } };
  },
  cover: async (c) => {
    const { renderCover } = await import('./publish');
    const out = await renderCover(c.st, episodeFile(c));
    c.st.files.cover = rel(out.file);
    return { status: 'done', outputs: { cover: rel(out.file), at: out.at } };
  },
  packages: async (c) => {
    const { buildPackages } = await import('./publish');
    const r = await buildPackages(c.st, episodeFile(c));
    for (const w of r.warnings) c.say(w, 'warn');
    if (r.errors.length) {
      for (const e of r.errors) c.say(e, 'error');
      return { status: 'failed', note: 'Paquetes con errores (ver log).' };
    }
    return { status: 'done', outputs: { platforms: r.platforms, dir: rel(path.join(c.dir, 'publish')) } };
  },
  approval_publish: (c) => {
    const a = c.st.approvals.publicacion;
    if (a) return { status: 'done', note: `Aprobado por ${a.by} el ${a.at}.` };
    return { status: 'waiting_approval', note: `Revisa el video, qc.md y los paquetes; aprueba con "factory approve ${c.st.id} publicacion".` };
  },
  distribution: async (c) => {
    const { distribute } = await import('./publish');
    const r = await distribute(c.st);
    for (const l of r.log) c.say(l);
    return { status: 'done', note: r.summary, outputs: r.outputs };
  },
  metrics: async (c) => {
    const { all } = await import('./db');
    const n = all<{ n: number }>('SELECT COUNT(*) AS n FROM metrics m JOIN publications p ON p.id = m.publication WHERE p.production = ?', c.st.id)[0]?.n ?? 0;
    if (!n) return { status: 'waiting_data', note: 'Sin métricas todavía: impórtalas con "factory metrics import" (24 h, 72 h, 7 d, 30 d tras publicar).' };
    return { status: 'done', outputs: { rows: n } };
  },
  analysis: async (c) => {
    const { analyzeProduction } = await import('./analytics');
    const r = analyzeProduction(c.st.id);
    return r ? { status: 'done', outputs: r } : { status: 'waiting_data', note: 'Datos insuficientes para analizar.' };
  },
  learnings: async () => ({ status: 'waiting_data', note: 'Se actualiza con "factory analyze" cuando haya suficientes publicaciones del canal.' }),
};

// ---------------------------------------------------------------------------
// Ejecución
// ---------------------------------------------------------------------------

const FINISHED: StageStatus[] = ['done', 'skipped'];

function lockFile(id: string) {
  return path.join(prodDir(id), '.lock');
}

function acquire(id: string) {
  const f = lockFile(id);
  if (fs.existsSync(f)) {
    const pid = Number(fs.readFileSync(f, 'utf8'));
    let alive = false;
    try {
      process.kill(pid, 0);
      alive = true;
    } catch {
      alive = false;
    }
    if (alive && pid !== process.pid) throw new Error(`La producción ${id} ya se está ejecutando (pid ${pid}).`);
  }
  fs.writeFileSync(f, String(process.pid));
}

export interface RunOptions {
  from?: Stage;
  until?: Stage;
  /** Repite etapas aunque estén terminadas a partir de "from". */
  force?: boolean;
}

/**
 * Serie interactiva: antes de ejecutar o aprobar, la producción debe partir del resultado REAL vigente
 * (capítulos anteriores publicados, encuesta cerrada con ganador y guion con esa huella). Si no, se detiene
 * sin gastar: también cubre guiones creados por otro camino (a mano, «Producir video», borradores antiguos).
 */
function checkAudienceProduction(st: ProductionState): void {
  const series = st.brief.series;
  if (!isInteractiveSeries(series)) return;
  const file = st.files.script;
  const script = file && fs.existsSync(absOf(file)) ? readJson<ScriptDef>(absOf(file)) : undefined;
  const episode = !script && st.files.episode && fs.existsSync(absOf(st.files.episode)) ? loadProject(st.files.episode).episode : undefined;
  const number = script?.number ?? episode?.number ?? Number(st.id.match(/-ep(\d+)(?:-p\d+)?$/)?.[1] ?? nextInteractiveNumber(series));
  requireAudienceGate(series, number);
  if (number > 1 && (script || episode)) requireAudienceBasis(series, number, script?.audienceBasis);
}

export async function runProduction(id: string, opts: RunOptions = {}): Promise<ProductionState> {
  const pre = loadState(id);
  requireActiveSeries(pre.brief.series, 'producir');
  if (pre.rejected) throw new Error(`La producción ${id} fue rechazada por ${pre.rejected.by}: ${pre.rejected.reason}. Usa "factory revise" para corregirla.`);
  if (pre.stages.distribution.status !== 'done' || opts.force) checkAudienceProduction(pre);
  acquire(id);
  const st = loadState(id);
  const dir = prodDir(id);
  fs.mkdirSync(path.join(dir, 'work'), { recursive: true });
  const fromIdx = opts.from ? STAGES.indexOf(opts.from) : 0;
  const untilIdx = opts.until ? STAGES.indexOf(opts.until) : STAGES.length - 1;
  if (fromIdx < 0 || untilIdx < 0) throw new Error('Etapa desconocida.');
  if (opts.from && opts.force) for (const s of STAGES.slice(fromIdx)) st.stages[s] = { status: 'pending', attempts: st.stages[s].attempts };
  try {
    for (const stage of STAGES.slice(0, untilIdx + 1)) {
      const ss = st.stages[stage];
      if (FINISHED.includes(ss.status)) continue;
      if (isSeriesArchived(st.brief.series)) {
        if (ss.status === 'running') ss.status = 'pending';
        st.currentStage = stage;
        log(id, stage, 'warn', `🗄 La serie ${st.brief.series} se archivó: la producción se detiene antes de «${STAGE_LABELS[stage]}». Restaura la serie para continuar.`);
        break;
      }
      if (isPaused()) {
        if (ss.status === 'running') ss.status = 'pending';
        st.currentStage = stage;
        log(id, stage, 'warn', `⏸ Fábrica en pausa: la producción se detiene antes de «${STAGE_LABELS[stage]}». Reanúdala desde el panel o con "factory resume".`);
        break;
      }
      if (STAGES.indexOf(stage) < fromIdx && !FINISHED.includes(ss.status)) {
        // no se salta una etapa anterior sin terminar
        throw new Error(`La etapa previa "${stage}" no está terminada (${ss.status}).`);
      }
      st.currentStage = stage;
      ss.status = 'running';
      ss.attempts += 1;
      ss.startedAt = new Date().toISOString();
      delete ss.error;
      saveState(st);
      const say = (msg: string, level: 'info' | 'warn' | 'error' = 'info') => log(id, stage, level, msg);
      const NOISE = /Detected differing memory amounts|Memory reported by|--memory flag of `docker run`|lower amount of memory for calculation/;
      const restore = captureConsole((m, lvl) => (NOISE.test(m) ? undefined : say(m, lvl)));
      let lastPct = -1;
      const progress = (pct: number) => {
        if (pct === lastPct) return;
        lastPct = pct;
        ss.progress = pct;
        saveState(st);
      };
      say(`▶ ${STAGE_LABELS[stage]}`);
      let r: Result;
      try {
        r = await RUNNERS[stage]({ st, dir, say, progress });
      } catch (e) {
        r = { status: 'failed', note: (e as Error).message };
        ss.error = (e as Error).stack?.split('\n').slice(0, 6).join('\n');
      } finally {
        restore();
      }
      Object.assign(ss, { status: r.status, note: r.note, outputs: r.outputs ?? ss.outputs, finishedAt: new Date().toISOString() });
      say(`${r.status === 'done' || r.status === 'skipped' ? '✔' : r.status === 'failed' ? '✖' : '⏸'} ${STAGE_LABELS[stage]}: ${r.status}${r.note ? ' — ' + r.note : ''}`, r.status === 'failed' ? 'error' : 'info');
      saveState(st);
      await syncDb(st);
      if (!FINISHED.includes(r.status)) break;
    }
  } finally {
    st.currentStage = STAGES.find((s) => !FINISHED.includes(st.stages[s].status)) ?? null;
    st.status = overallStatus(st);
    saveState(st);
    await syncDb(st);
    fs.rmSync(lockFile(id), { force: true });
  }
  return st;
}

function overallStatus(st: ProductionState): ProductionState['status'] {
  if (st.rejected) return 'archived';
  const s = st.currentStage ? st.stages[st.currentStage].status : 'done';
  if (s === 'failed') return 'failed';
  if (st.stages.distribution.status === 'done') return 'published';
  if (st.currentStage === 'approval_publish' && s === 'waiting_approval') return 'ready';
  if (s === 'waiting_input' || s === 'waiting_approval') return 'waiting';
  return 'active';
}

/** Copia la salida de consola de la etapa (incluido el pipeline existente) al log de la producción. */
function captureConsole(sink: (msg: string, level: 'info' | 'warn' | 'error') => void) {
  const orig = { log: console.log, warn: console.warn, error: console.error };
  console.log = (...a: unknown[]) => (orig.log(...a), sink(a.map(String).join(' '), 'info'));
  console.warn = (...a: unknown[]) => (orig.warn(...a), sink(a.map(String).join(' '), 'warn'));
  console.error = (...a: unknown[]) => (orig.error(...a), sink(a.map(String).join(' '), 'error'));
  return () => Object.assign(console, orig);
}

export function approve(id: string, what: 'presupuesto' | 'publicacion' | 'editorial', by: string, credits?: number, note?: string): ProductionState {
  const st = loadState(id);
  requireActiveSeries(st.brief.series, 'aprobar');
  checkAudienceProduction(st);
  const at = new Date().toISOString();
  if (what === 'editorial') {
    if (!st.files.script) throw new Error('Esta producción no tiene guion estructurado.');
    const rv = st.stages.review;
    const lastOutcome = (rv?.outputs as { outcome?: string } | undefined)?.outcome;
    if ((lastOutcome === 'intervencion_humana' || lastOutcome === 'bloqueado_determinista') && !note?.trim()) throw new Error('El guion tiene problemas pendientes: escribe el motivo por el que lo apruebas igualmente (queda registrado).');
    st.approvals.editorial = { by, at, note: note?.trim() ? `${lastOutcome === 'intervencion_humana' || lastOutcome === 'bloqueado_determinista' ? 'ANULA REVISIÓN: ' : ''}${note.trim()}` : undefined };
    if (rv && rv.status !== 'done') st.stages.review = { status: 'pending', attempts: rv.attempts };
  } else if (what === 'presupuesto') {
    const need = Number(st.stages.estimate.outputs?.pendingCredits ?? NaN);
    if (!Number.isFinite(need)) throw new Error('Primero ejecuta la estimación de costos.');
    const c = credits ?? Math.ceil(need);
    if (c < need) throw new Error(`El presupuesto (${c}) es menor que la estimación (${need}).`);
    st.approvals.budget = { by, at, credits: c, note };
    if (st.stages.approval_budget.status === 'waiting_approval') st.stages.approval_budget.status = 'pending';
  } else {
    if (st.stages.qc.status !== 'done') throw new Error('No se puede aprobar la publicación: el control de calidad no está superado.');
    if (st.stages.packages.status !== 'done') throw new Error('Faltan los paquetes de publicación.');
    st.approvals.publicacion = { by, at, note };
    if (st.stages.approval_publish.status === 'waiting_approval') st.stages.approval_publish.status = 'pending';
  }
  saveState(st);
  log(id, what === 'presupuesto' ? 'approval_budget' : what === 'editorial' ? 'review' : 'approval_publish', 'info', `Aprobación ${what === 'editorial' ? 'editorial' : `de ${what}`} registrada por ${by}${credits ? ` (${credits} créditos)` : ''}${note ? `: ${note}` : ''}.`);
  return st;
}

/** Rechazo humano: archiva la producción (no se borra nada) y libera la idea si venía de la cola. */
export function reject(id: string, by: string, reason: string): ProductionState {
  if (!reason?.trim()) throw new Error('Indica el motivo del rechazo.');
  const st = loadState(id);
  if (st.stages.distribution.status === 'done') throw new Error('Ya está distribuida: regístralo como retirada en cada plataforma, no como rechazo.');
  st.rejected = { by, at: new Date().toISOString(), reason: reason.trim() };
  delete st.approvals.publicacion;
  st.status = 'archived';
  saveState(st);
  log(id, null, 'warn', `Rechazada por ${by}: ${reason.trim()}`);
  return st;
}

/**
 * Corrección con notas: el guionista reescribe el guion aplicando las notas de una persona;
 * se reabren las etapas desde «rights». Solo se regenera el audio que cambió (caché por hash).
 */
export async function revise(id: string, by: string, notes: string): Promise<{ st: ProductionState; ok: boolean; usd: number; errors: string[] }> {
  if (!notes?.trim()) throw new Error('Escribe las notas de corrección.');
  const st = loadState(id);
  if (!st.files.script) throw new Error('Esta producción no tiene guion estructurado: edítalo en el panel (Estudio) o con "factory attach".');
  const script = readJson<ScriptDef>(absOf(st.files.script));
  const { archiveScriptVersion } = await import('./review');
  archiveScriptVersion(st.files.script, `antes de la corrección de ${by}`);
  const { writeEpisode } = await import('./writer');
  const w = await writeEpisode({ series: st.brief.series, idea: st.brief.idea ?? script.logline, revise: st.files.script, notes, number: script.number, durationTarget: st.brief.durationTarget, production: id }, (m) => log(id, 'script', 'info', m));
  const cur = loadState(id);
  cur.revisions = [...(cur.revisions ?? []), { by, at: new Date().toISOString(), notes: notes.trim(), ok: w.ok, usd: Math.round(w.usd * 10000) / 10000 }];
  saveState(cur);
  if (!w.ok) {
    log(id, 'script', 'error', `Corrección fallida: ${w.errors.join(' | ')}`);
    return { st: cur, ok: false, usd: w.usd, errors: w.errors };
  }
  delete cur.rejected;
  delete cur.approvals.publicacion;
  saveState(cur);
  const next = attach(id, 'script', w.scriptFile!);
  log(id, 'script', 'info', `Guion corregido según notas de ${by}.`);
  return { st: next, ok: true, usd: w.usd, errors: [] };
}

/**
 * Recupera una versión archivada del guion de una producción (p. ej. la mejor evaluada cuando una
 * corrección lo empeoró). Solo antes del audio: con audio generado o publicación aprobada, no.
 * Reabre desde «review» (su evaluación sale de la caché del crítico, sin pagar) y anula las
 * aprobaciones de presupuesto y editorial, igual que cuando el corrector cambia el guion.
 */
export async function restoreVersionInProduction(id: string, version: string, by: string): Promise<{ st: ProductionState; restored: string; archivedCurrent: string }> {
  const st = loadState(id);
  if (!st.files.script) throw new Error('Esta producción no tiene guion estructurado.');
  if (st.stages.audio.status === 'done' || st.approvals.publicacion) throw new Error('Este episodio ya tiene audio o publicación aprobada: no se cambia su guion.');
  const { restoreScriptVersion } = await import('./review');
  const r = await restoreScriptVersion(st.files.script, version, by);
  const cur = loadState(id);
  for (const s of STAGES.slice(STAGES.indexOf('review'))) if (cur.stages[s].status !== 'pending') cur.stages[s] = { status: 'pending', attempts: cur.stages[s].attempts };
  delete cur.approvals.budget;
  delete cur.approvals.editorial;
  saveState(cur);
  log(id, 'review', 'warn', `${by.trim()} recuperó ${path.basename(version)}. Se reabren las etapas desde la revisión y se anulan las aprobaciones de presupuesto y editorial.`);
  return { st: cur, ...r };
}

/**
 * «Producir video» a partir de un guion que ya existe: no llama al guionista ni cobra por escribir.
 * Si ya hay una producción viva de ese guion, la devuelve en vez de crear otra.
 */
export function productionForScript(scriptFile: string, by: string): { st: ProductionState; created: boolean } {
  const r = rel(absOf(scriptFile));
  if (!/^series\/[a-z0-9-]+\/scripts\/[^/]+\.script\.json$/.test(r)) throw new Error('Indica un guion de series/<serie>/scripts/*.script.json.');
  if (!fs.existsSync(absOf(r))) throw new Error(`No existe ${r}`);
  const existing = listProductions().find((p) => p.files.script === r && !p.rejected);
  if (existing) return { st: existing, created: false };
  const script = readJson<ScriptDef>(absOf(r));
  const ch = loadChannels().find((c) => c.status === 'active' && c.series.includes(script.series));
  if (!ch) throw new Error(`Ninguna marca activa incluye la serie ${script.series}: actívala en Series.`);
  let id = script.id;
  for (let n = 2; fs.existsSync(path.join(PRODUCTIONS, id, 'state.json')); n++) id = `${script.id}-p${n}`;
  const platforms = (Object.keys(ch.accounts) as Platform[]).filter((p) => PLATFORMS.includes(p));
  const st = createProduction({ id, channel: ch.id, series: script.series, durationTarget: script.targetDuration ?? 60, platforms: platforms.length ? platforms : [...PLATFORMS], maxCredits: 0, script: r, createdBy: by, idea: script.logline });
  log(id, null, 'info', `Producción creada desde el guion existente ${r} por ${by} (sin coste de escritura).`);
  return { st, created: true };
}

/** Una persona autoriza escribir una idea parecida a otra ya contada (variación deliberada). */
export function allowRepeat(id: string, by: string): ProductionState {
  if (!by || by.trim().length < 2) throw new Error('Indica quién lo autoriza (--by nombre).');
  const st = loadState(id);
  st.brief.allowRepeat = true;
  if (st.stages.script.status === 'waiting_input') st.stages.script = { status: 'pending', attempts: st.stages.script.attempts };
  saveState(st);
  log(id, 'script', 'info', `${by} autorizó escribir la idea aunque se parezca a otra ya contada.`);
  return st;
}

/** Asocia material creativo (propuesta, guion o episodio) y reabre la etapa correspondiente. */
export function attach(id: string, kind: 'proposal' | 'script' | 'episode', file: string): ProductionState {
  const st = loadState(id);
  const r = rel(absOf(file));
  if (!fs.existsSync(absOf(r))) throw new Error(`No existe ${r}`);
  st.files[kind] = r;
  const reopen: Stage[] = kind === 'proposal' ? ['research', 'selection', 'rights'] : kind === 'script' ? ['rights', 'script'] : ['script'];
  const first = Math.min(...reopen.map((s) => STAGES.indexOf(s)));
  for (const s of STAGES.slice(first)) if (st.stages[s].status !== 'pending') st.stages[s] = { status: 'pending', attempts: st.stages[s].attempts };
  saveState(st);
  log(id, null, 'info', `Material asociado: ${kind} = ${r}. Etapas reabiertas desde ${STAGES[first]}.`);
  return st;
}

export async function syncDb(st: ProductionState) {
  try {
    const { run } = await import('./db');
    let title: string | null = null;
    let duration: number | null = null;
    let narrator: string | null = null;
    let style: string | null = null;
    let hook: string | null = null;
    let contentType: string | null = null;
    if (st.files.episode && fs.existsSync(absOf(st.files.episode))) {
      const p = loadProject(st.files.episode);
      title = p.episode.title;
      style = p.series.style?.look ?? null;
      narrator = Object.values(p.series.cast).find((c) => !c.character)?.voice.voiceId ?? null;
      duration = Number(st.stages.animation.outputs?.duration ?? null) || null;
    }
    if (st.files.script && fs.existsSync(absOf(st.files.script))) {
      const s = readJson<ScriptDef>(absOf(st.files.script));
      hook = s.hookVariants?.[0]?.technique ?? null;
      contentType = s.contentType;
    }
    run(
      `INSERT INTO productions (id, channel, series, title, episode_file, status, current_stage, created_at, updated_at, duration_s, style, narrator, hook_type, content_type, theme)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(id) DO UPDATE SET title=excluded.title, episode_file=excluded.episode_file, status=excluded.status, current_stage=excluded.current_stage,
         updated_at=excluded.updated_at, duration_s=excluded.duration_s, style=excluded.style, narrator=excluded.narrator, hook_type=excluded.hook_type, content_type=excluded.content_type`,
      st.id, st.brief.channel, st.brief.series, title, st.files.episode ?? null, st.status, st.currentStage, st.createdAt, st.updatedAt,
      duration, style, narrator, hook, contentType, st.brief.topic ?? null,
    );
    for (const s of STAGES) {
      const x = st.stages[s];
      run(
        `INSERT INTO stage_runs (production, stage, status, attempts, started_at, finished_at, error, note) VALUES (?,?,?,?,?,?,?,?)
         ON CONFLICT(production, stage) DO UPDATE SET status=excluded.status, attempts=excluded.attempts, started_at=excluded.started_at, finished_at=excluded.finished_at, error=excluded.error, note=excluded.note`,
        st.id, s, x.status, x.attempts, x.startedAt ?? null, x.finishedAt ?? null, x.error ?? null, x.note ?? null,
      );
    }
  } catch (e) {
    log(st.id, null, 'warn', `No se pudo sincronizar la base de datos: ${(e as Error).message}`);
  }
}

export function checkScriptFile(file: string) {
  return checkScriptEditorial(readJson<ScriptDef>(absOf(file)));
}
