/**
 * Revisión narrativa con corrección automática.
 *
 *   crítico ──aprobado──▶ sigue la producción
 *      │ corregir / bloqueado
 *      ▼
 *   corrector reescribe con las observaciones (máx. review.maxCorrectionCycles, 2 por defecto)
 *      │ sigue deficiente
 *      ▼
 *   se detiene y pide intervención humana (sin audio de pago)
 *
 * Cada versión del guion se archiva antes de reescribirse (series/<s>/scripts/historial/), y cada
 * ciclo queda registrado (productions/<id>/revision-narrativa.json o data/criticas/<s>/<guion>/revision.json).
 * Si el crítico está desactivado o sin presupuesto, solo corren las comprobaciones gratuitas y el
 * guion necesita aprobación editorial de una persona.
 *
 * V1.0:
 *  - Comprobaciones gratuitas SIEMPRE antes de pagar al crítico: con bloqueantes no se le llama.
 *  - Seguimiento individual de hallazgos (`issues`): problema, escenas, corrección aplicada, evidencia
 *    y estado pendiente/resuelto. Los automáticos se resuelven cuando la comprobación ya no los ve;
 *    los del crítico, cuando el crítico lo confirma con evidencia en la evaluación siguiente.
 *  - El corrector trabaja con una guardia gratuita (no puede dejar bloqueantes, crear problemas
 *    nuevos ni reintroducir resueltos) y con cambios mínimos.
 *  - Mejor versión: si una corrección empeora la evaluación, se vuelve a la mejor antes de seguir y al
 *    terminar; `restoreScriptVersion` permite recuperarla a mano.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../pipeline/lib/project';
import { canSpend, loadAgentsConfig } from './agents';
import { critiqueScript, critiqueDir, findingKey, freeChecks, RUBRIC, type Critique, type OpenIssue } from './critic';
import { memoryDir, type MemoryFinding } from './memory';
import type { RepetitionReport } from './repetition';
import type { ScriptDef } from './script';
import { readJson } from './validate';

export type ReviewOutcome = 'aprobado' | 'intervencion_humana' | 'sin_critico' | 'bloqueado_determinista';

/** Hallazgos que piden una corrección compleja (lógica, contradicciones): justifican el modelo de correcciones complejas. */
export const isComplex = (issues: TrackedIssue[]) =>
  issues.some((i) => i.status === 'pendiente' && (i.severity === 'blocking' || /contradic|logica|causa|conocimiento|revelacion|estructura|orden/.test(i.type)));

export interface ReviewCycle {
  cycle: number;
  at: string;
  /** Copia archivada del guion evaluado en este ciclo. */
  version: string;
  critique?: { file?: string; total: number; verdict: Critique['verdict']; blocking: number; major: number; cached?: boolean; usd: number };
  /** Comprobaciones gratuitas de esta versión (antes de cualquier gasto). */
  free?: { blocking: number; major: number };
  skipped?: string;
  correction?: { ok: boolean; usd: number; attempts: number; errors: string[]; attemptErrors?: string[][]; from?: string; rootCauses?: { cause: string; issues?: string[]; level?: string; fix?: string }[]; model?: 'normal' | 'complejo' };
  /** Se volvió a una versión mejor evaluada. */
  restored?: { version: string; total: number; reason: string };
}
export interface ReviewRun { at: string; outcome: ReviewOutcome; note: string; cycles: ReviewCycle[]; deterministic: MemoryFinding[]; repetition: RepetitionReport[] }

/** Un hallazgo con seguimiento individual a lo largo de las versiones del guion. */
export interface TrackedIssue {
  id: string;
  source: 'critico' | 'automatico';
  key?: string;
  severity: 'blocking' | 'major' | 'minor';
  type: string;
  scenes: string[];
  problem: string;
  proposedFix?: string;
  firstSeen: string;
  status: 'pendiente' | 'resuelto';
  /** Lo que el corrector dice que cambió (sin verificar hasta la evaluación siguiente). */
  appliedFix?: string;
  appliedIn?: string;
  /** Evidencia de la última verificación (del crítico o de la comprobación automática). */
  evidence?: string;
  resolvedIn?: string;
  reopened?: number;
  history: { at: string; version: string; status: 'pendiente' | 'resuelto' | 'corregido'; by: 'critico' | 'automatico' | 'corrector' | 'persona'; note: string }[];
}
export interface ReviewRecord { script: string; production?: string; runs: ReviewRun[]; issues?: TrackedIssue[] }

const relp = (abs: string) => path.relative(ROOT, abs).split(path.sep).join('/');

export function reviewFile(scriptFile: string, production?: string): string {
  if (production) return path.join(ROOT, 'productions', production, 'revision-narrativa.json');
  const s = readJson<ScriptDef>(path.resolve(ROOT, scriptFile));
  return path.join(critiqueDir(s.series, s.id), 'revision.json');
}
export function loadReview(scriptFile: string, production?: string): ReviewRecord {
  const f = reviewFile(scriptFile, production);
  return fs.existsSync(f) ? (JSON.parse(fs.readFileSync(f, 'utf8')) as ReviewRecord) : { script: scriptFile, production, runs: [] };
}
function saveReview(r: ReviewRecord, production?: string) {
  const f = reviewFile(r.script, production);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f + '.tmp', JSON.stringify(r, null, 2) + '\n');
  fs.renameSync(f + '.tmp', f);
}

const histDir = (abs: string) => path.join(path.dirname(abs), 'historial');
const metaOf = (versionAbs: string) => versionAbs.replace(/\.script\.json$/, '.meta.json');
const memOf = (versionAbs: string) => versionAbs.replace(/\.script\.json$/, '.memoria.json');

/** Copia la versión actual del guion (y su memoria) a scripts/historial/ (nunca se pisa una versión anterior). */
export function archiveScriptVersion(scriptFile: string, tag: string): string {
  const abs = path.resolve(ROOT, scriptFile);
  const dir = histDir(abs);
  fs.mkdirSync(dir, { recursive: true });
  const base = path.basename(abs, '.script.json');
  let n = 1;
  while (fs.existsSync(path.join(dir, `${base}.v${n}.script.json`))) n++;
  // Si la última versión archivada es idéntica, no se duplica.
  const prev = path.join(dir, `${base}.v${n - 1}.script.json`);
  if (n > 1 && fs.readFileSync(prev, 'utf8') === fs.readFileSync(abs, 'utf8')) return relp(prev);
  const out = path.join(dir, `${base}.v${n}.script.json`);
  fs.copyFileSync(abs, out);
  const s = readJson<ScriptDef>(abs);
  const delta = path.join(memoryDir(s.series), `${s.id}.json`);
  if (fs.existsSync(delta)) fs.copyFileSync(delta, memOf(out));
  fs.writeFileSync(metaOf(out), JSON.stringify({ from: scriptFile, tag, at: new Date().toISOString() }, null, 2) + '\n');
  return relp(out);
}

function annotateVersion(version: string, data: Record<string, unknown>) {
  const f = metaOf(path.join(ROOT, version));
  const cur = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
  fs.writeFileSync(f, JSON.stringify({ ...cur, ...data }, null, 2) + '\n');
}

/** Versiones archivadas con su evaluación (si la hubo). */
export function listVersions(scriptFile: string): { n: number; file: string; tag?: string; at?: string; critique?: { total: number; verdict: string; blocking: number }; restoredBy?: string }[] {
  const abs = path.resolve(ROOT, scriptFile);
  const dir = histDir(abs);
  const base = path.basename(abs, '.script.json');
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .map((f) => f.match(new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.v(\\d+)\\.script\\.json$`)))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => {
      const file = path.join(dir, m[0]);
      const meta = fs.existsSync(metaOf(file)) ? JSON.parse(fs.readFileSync(metaOf(file), 'utf8')) : {};
      return { n: Number(m[1]), file: relp(file), tag: meta.tag, at: meta.at, critique: meta.critique, restoredBy: meta.restoredBy };
    })
    .sort((a, b) => a.n - b.n);
}

/**
 * Vuelve a una versión archivada: archiva la actual, restaura guion y memoria, y recompila el episodio.
 * La evaluación de esa versión sigue en la caché del crítico (mismo contenido = misma evaluación, sin pagar).
 */
export async function restoreScriptVersion(scriptFile: string, version: string, by: string): Promise<{ restored: string; archivedCurrent: string }> {
  if (!by || by.trim().length < 2) throw new Error('Indica quién recupera la versión.');
  const abs = path.resolve(ROOT, scriptFile);
  const vAbs = path.resolve(ROOT, version);
  if (path.dirname(vAbs) !== histDir(abs) || !path.basename(vAbs).startsWith(path.basename(abs, '.script.json') + '.v') || !fs.existsSync(vAbs)) throw new Error('Esa versión no pertenece a este guion.');
  const archivedCurrent = archiveScriptVersion(scriptFile, `antes de recuperar ${path.basename(version)} (${by})`);
  fs.copyFileSync(vAbs, abs);
  const s = readJson<ScriptDef>(abs);
  if (fs.existsSync(memOf(vAbs))) {
    fs.mkdirSync(memoryDir(s.series), { recursive: true });
    fs.copyFileSync(memOf(vAbs), path.join(memoryDir(s.series), `${s.id}.json`));
  }
  annotateVersion(version, { restoredBy: by.trim(), restoredAt: new Date().toISOString() });
  const { compileScriptFile } = await import('../commands');
  compileScriptFile(relp(abs));
  return { restored: version, archivedCurrent };
}

/** Correcciones automáticas ya hechas para este guion/producción (todas las ejecuciones). */
export const correctionsDone = (r: ReviewRecord) => r.runs.flatMap((x) => x.cycles).filter((c) => c.correction).length;

// ---------------------------------------------------------------------------
// Seguimiento de hallazgos

const now = () => new Date().toISOString();
/** Ids por origen: c1, c2… del crítico; a1, a2… de las comprobaciones automáticas. */
const nextId = (issues: TrackedIssue[], p: 'c' | 'a') => `${p}${issues.filter((i) => i.id.startsWith(p)).reduce((m, i) => Math.max(m, Number(i.id.slice(1)) || 0), 0) + 1}`;

/** Hallazgos automáticos de esta versión: crea, mantiene, resuelve o reabre. */
export function trackFree(issues: TrackedIssue[], findings: MemoryFinding[], version: string) {
  const relevant = findings.filter((f) => f.severity !== 'minor');
  const keys = new Map(relevant.map((f) => [findingKey(f), f]));
  for (const i of issues.filter((x) => x.source === 'automatico')) {
    const f = keys.get(i.key!);
    if (f && i.status === 'resuelto') {
      i.status = 'pendiente';
      i.reopened = (i.reopened ?? 0) + 1;
      i.history.push({ at: now(), version, status: 'pendiente', by: 'automatico', note: `Reapareció: ${f.text}` });
    } else if (!f && i.status === 'pendiente') {
      i.status = 'resuelto';
      i.resolvedIn = version;
      i.evidence = `La comprobación automática «${i.type}» ya no lo detecta en ${path.basename(version)}.`;
      i.history.push({ at: now(), version, status: 'resuelto', by: 'automatico', note: i.evidence });
    }
    if (f) keys.delete(i.key!);
  }
  for (const [key, f] of keys)
    issues.push({ id: nextId(issues, 'a'), source: 'automatico', key, severity: f.severity, type: f.code, scenes: f.scenes ?? [], problem: f.text, firstSeen: version, status: 'pendiente', history: [{ at: now(), version, status: 'pendiente', by: 'automatico', note: 'Detectado por las comprobaciones gratuitas.' }] });
}

/** Resultado del crítico: estado de los hallazgos anteriores y hallazgos nuevos. */
export function trackCritique(issues: TrackedIssue[], k: Critique, version: string) {
  for (const u of k.cached ? [] : (k.followUp ?? [])) {
    const i = issues.find((x) => x.id === u.id);
    if (!i) continue;
    i.evidence = u.evidence;
    if (u.status === 'resuelto' && i.status !== 'resuelto') {
      i.status = 'resuelto';
      i.resolvedIn = version;
    } else if (u.status === 'pendiente' && i.status === 'resuelto') {
      i.status = 'pendiente';
      i.reopened = (i.reopened ?? 0) + 1;
    }
    i.history.push({ at: now(), version, status: u.status, by: 'critico', note: u.evidence });
  }
  for (const f of k.findings) {
    const problem = f.evidence + (f.conflictsWith ? ` (choca con: ${f.conflictsWith})` : '');
    if (issues.some((i) => i.source === 'critico' && i.problem === problem)) continue; // misma evaluación (caché): no se duplica
    issues.push({ id: nextId(issues, 'c'), source: 'critico', severity: f.severity, type: f.type, scenes: f.scenes, problem, proposedFix: f.fix, firstSeen: version, status: 'pendiente', history: [{ at: now(), version, status: 'pendiente', by: 'critico', note: `Evaluación ${k.total}/100.` }] });
  }
}

const openOf = (issues: TrackedIssue[]): OpenIssue[] => issues.filter((i) => i.source === 'critico' && i.status === 'pendiente').map((i) => ({ id: i.id, severity: i.severity, scenes: i.scenes, problem: i.problem }));

/** Instrucciones para el corrector: hallazgos abiertos por id, puntuaciones flojas, fortalezas y lo ya resuelto. */
export function correctionBrief(issues: TrackedIssue[], k: Critique | null): string {
  const sev = ['blocking', 'major', 'minor'];
  const open = issues.filter((i) => i.status === 'pendiente').sort((a, b) => sev.indexOf(a.severity) - sev.indexOf(b.severity));
  const resolved = issues.filter((i) => i.status === 'resuelto');
  const weak = k ? RUBRIC.map((r) => ({ r, x: k.scores[r.key] })).filter(({ r, x }) => x && x.score < r.max * 0.8) : [];
  return [
    k ? `Evaluación del crítico: ${k.total}/100 (mínimo ${k.minScore}) → ${k.verdict}. ${k.summary}` : 'Sin evaluación del crítico: corrige los bloqueantes de las comprobaciones automáticas.',
    'MÉTODO: varios hallazgos suelen tener la misma causa (un acontecimiento mal ordenado, una pista que falta, un personaje que sabe demasiado pronto, una motivación débil). Agrúpalos en "rootCauses" y corrige la causa una vez; cambiar frases sueltas no basta. Ignora las preferencias de estilo si chocan con la estructura aprobada.',
    'HALLAZGOS ABIERTOS (resuelve todos los bloqueantes y graves; responde en "fixes" por id):',
    ...open.map((i) => `- ${i.id} [${i.severity} · ${i.source}] ${i.scenes.join(',') || 'general'}: ${i.problem}${i.proposedFix ? ` → propuesta: ${i.proposedFix}` : ''}${i.reopened ? ` (REAPARECIÓ ${i.reopened} vez/veces: la corrección anterior no bastó)` : ''}`),
    ...(weak.length ? ['CRITERIOS DÉBILES (sube estos puntos sin romper el resto):', ...weak.map(({ r, x }) => `- ${r.label}: ${x.score}/${r.max}. ${x.evidence.slice(0, 2).join(' ')}`)] : []),
    ...(k?.strengths.length ? ['CONSERVA lo que funciona:', ...k.strengths.map((x) => `- ${x}`)] : []),
    ...(resolved.length ? ['YA RESUELTOS (no los reintroduzcas):', ...resolved.map((i) => `- ${i.id} ${i.type}: ${i.problem.slice(0, 160)}`)] : []),
    ...(k?.corrections.length ? ['Propuestas del crítico:', ...k.corrections.map((x) => `- ${x.scene}: ${x.problem} → ${x.proposal}`)] : []),
  ].join('\n');
}

const rank = (c: { total: number; blocking: number }) => (c.blocking ? 0 : 1000) + c.total;

/** Al descartar una versión, sus hallazgos propios (del crítico) dejan de estar abiertos, con constancia. */
function discardIssuesOf(issues: TrackedIssue[], discarded: string, kept: string) {
  for (const i of issues.filter((x) => x.source === 'critico' && x.firstSeen === discarded && x.status === 'pendiente')) {
    i.status = 'resuelto';
    i.resolvedIn = kept;
    i.evidence = `Se descartó la versión que lo tenía (${path.basename(discarded)}) y se volvió a ${path.basename(kept)}.`;
    i.history.push({ at: now(), version: kept, status: 'resuelto', by: 'automatico', note: i.evidence });
  }
}

export async function reviewAndCorrect(scriptFile: string, opts: { production?: string; log?: (m: string) => void; allowCorrections?: boolean } = {}): Promise<ReviewRun> {
  const log = opts.log ?? (() => {});
  const cfg = loadAgentsConfig();
  const record = loadReview(scriptFile, opts.production);
  record.issues ??= [];
  const issues = record.issues;
  const run: ReviewRun = { at: new Date().toISOString(), outcome: 'sin_critico', note: '', cycles: [], deterministic: [], repetition: [] };
  let best: { version: string; total: number; blocking: number; critique: Critique } | null = null;
  let current: string | null = null;
  const finish = async (outcome: ReviewOutcome, note: string) => {
    // Si la última corrección empeoró el guion, queda la mejor versión evaluada.
    if (outcome !== 'aprobado' && best && current && best.version !== current && rank(best) > rank(run.cycles[run.cycles.length - 1].critique ?? { total: -1, blocking: 1 })) {
      await restoreScriptVersion(scriptFile, best.version, 'revisión automática');
      discardIssuesOf(issues, current, best.version);
      current = best.version;
      run.cycles[run.cycles.length - 1].restored = { version: best.version, total: best.total, reason: 'La última corrección empeoró la evaluación: se conserva la mejor versión.' };
      note += ` Se recuperó la mejor versión evaluada (${path.basename(best.version)}, ${best.total}/100).`;
    }
    run.outcome = outcome;
    run.note = note;
    record.runs.push(run);
    saveReview(record, opts.production);
    log(`Revisión narrativa: ${outcome} — ${note}`);
    return run;
  };

  for (let cycle = 0; ; cycle++) {
    const version = archiveScriptVersion(scriptFile, cycle === 0 ? 'revisión' : `tras corrección ${cycle}`);
    current = version;
    for (const i of issues.filter((x) => x.appliedFix && !x.appliedIn)) i.appliedIn = version;
    const s = readJson<ScriptDef>(path.resolve(ROOT, scriptFile));
    const c: ReviewCycle = { cycle, at: new Date().toISOString(), version };
    run.cycles.push(c);

    // 1) Comprobaciones gratuitas, siempre antes de pagar.
    const free = freeChecks(s);
    trackFree(issues, free.findings, version);
    run.deterministic = free.findings;
    run.repetition = free.repetition;
    const det = free.findings.filter((d) => d.severity === 'blocking');
    c.free = { blocking: det.length, major: free.findings.filter((d) => d.severity === 'major').length };
    const done = correctionsDone(record) + run.cycles.filter((x) => x.correction).length;
    const canCorrect = opts.allowCorrections !== false && done < cfg.review.maxCorrectionCycles;
    const correctorWhy = process.env.FACTORY_CORRECTOR_FIXTURE ? null : canSpend('corrector', cfg);

    let k: Critique | null = null;
    if (det.length) {
      c.skipped = `No se pagó al crítico: ${det.length} bloqueante(s) de las comprobaciones gratuitas.`;
      log(`Revisión: ${c.skipped} ${det.map((d) => d.code).join(', ')}`);
      if (!canCorrect || correctorWhy) {
        saveReview(record, opts.production);
        return finish('bloqueado_determinista', `Error(es) bloqueante(s) gratuitos: ${det.map((d) => d.text).join(' | ')}${correctorWhy && canCorrect ? ` (el corrector no puede trabajar: ${correctorWhy})` : ''}`);
      }
    } else {
      // 2) Crítico (de pago, con caché), con los hallazgos anteriores para el seguimiento.
      const r = await critiqueScript(scriptFile, { production: opts.production, log, openIssues: openOf(issues) });
      if (!r.critique) {
        c.skipped = r.skipped;
        return finish('sin_critico', `Crítico no disponible (${r.skipped}). Comprobaciones gratuitas: ${free.findings.length} hallazgo(s). Hace falta la aprobación editorial de una persona.`);
      }
      k = r.critique;
      trackCritique(issues, k, version);
      const pendingBlocking = (k.followUp ?? []).filter((f) => f.status === 'pendiente' && issues.find((i) => i.id === f.id)?.severity === 'blocking').length;
      c.critique = { file: r.file, total: k.total, verdict: k.verdict, blocking: k.findings.filter((f) => f.severity === 'blocking').length + pendingBlocking, major: k.findings.filter((f) => f.severity === 'major').length, cached: k.cached, usd: k.cached ? 0 : k.usd };
      annotateVersion(version, { critique: { total: k.total, verdict: k.verdict, blocking: c.critique.blocking } });
      if (!best || rank(c.critique) > rank(best)) best = { version, total: k.total, blocking: c.critique.blocking, critique: k };
      saveReview(record, opts.production);
      if (k.verdict === 'aprobado') return finish('aprobado', `${k.total}/100 sin bloqueantes.`);
      if (!canCorrect) return finish('intervencion_humana', `${k.verdict === 'bloqueado' ? 'Bloqueado' : 'Deficiente'} (${k.total}/100) tras ${done} corrección(es) automática(s) (máx. ${cfg.review.maxCorrectionCycles}). ${k.reasons.join(' ')}`);
      if (correctorWhy) return finish('intervencion_humana', `${k.verdict === 'bloqueado' ? 'Bloqueado' : 'Deficiente'} (${k.total}/100) y el corrector no puede trabajar: ${correctorWhy}`);
    }

    // 3) Corrección: desde la mejor versión evaluada si la actual es peor.
    if (best && c.critique && rank(best) > rank(c.critique) && best.version !== version) {
      await restoreScriptVersion(scriptFile, best.version, 'revisión automática');
      c.restored = { version: best.version, total: best.total, reason: `Esta versión (${c.critique.total}/100) es peor que ${path.basename(best.version)} (${best.total}/100): se corrige desde la mejor.` };
      discardIssuesOf(issues, version, best.version);
      current = best.version;
      log(`Revisión: ${c.restored.reason}`);
    }
    const from = c.restored?.version ?? version;
    const baseFindings = c.restored ? freeChecks(readJson<ScriptDef>(path.resolve(ROOT, scriptFile))).findings : free.findings;
    const baselineCodes: Record<string, number> = {};
    for (const f of baseFindings.filter((x) => x.severity !== 'minor')) baselineCodes[f.code] = (baselineCodes[f.code] ?? 0) + 1;
    const resolvedCodes = [...new Set(issues.filter((i) => i.source === 'automatico' && i.status === 'resuelto').map((i) => i.type))].filter((code) => !baselineCodes[code]);
    const maxRepetition = Math.max(0, ...(c.restored ? freeChecks(readJson<ScriptDef>(path.resolve(ROOT, scriptFile))).repetition : free.repetition).map((r) => r.score));
    const kForBrief = c.restored && best ? best.critique : k;
    log(`Corrector: ciclo ${done + 1} de ${cfg.review.maxCorrectionCycles} con ${issues.filter((i) => i.status === 'pendiente').length} hallazgo(s) abierto(s)…`);
    const cur = readJson<ScriptDef>(path.resolve(ROOT, scriptFile));
    const { writeEpisode } = await import('./writer');
    try {
      const complex = isComplex(issues) && !!cfg.agents.corrector.modelComplex;
      if (complex) log(`Corrector: corrección compleja (lógica o contradicciones) con ${cfg.agents.corrector.modelComplex}.`);
      const w = await writeEpisode({ series: cur.series, idea: cur.logline, revise: scriptFile, notes: correctionBrief(issues, kForBrief), number: cur.number, durationTarget: cur.targetDuration, production: opts.production, agent: 'corrector', complex, guard: { baselineCodes, resolvedCodes, maxRepetition } }, log);
      c.correction = { ok: w.ok, usd: Math.round(w.usd * 10000) / 10000, attempts: w.attempts, errors: w.errors.slice(0, 10), attemptErrors: w.attemptErrors, from, ...(w.rootCauses?.length ? { rootCauses: w.rootCauses.map((x) => ({ cause: String(x.cause ?? ''), issues: Array.isArray(x.issues) ? x.issues.map(String) : [], level: x.level ? String(x.level) : undefined, fix: x.fix ? String(x.fix) : undefined })) } : {}), model: complex ? 'complejo' : 'normal' };
      for (const f of w.fixes ?? []) {
        const i = issues.find((x) => x.id === f.id);
        if (!i) continue;
        i.appliedFix = f.change;
        i.appliedIn = undefined; // se fija al archivar la versión corregida
        i.history.push({ at: now(), version: from, status: 'corregido', by: 'corrector', note: `${f.change}${f.scenes?.length ? ` (${f.scenes.join(', ')})` : ''}` });
      }
      saveReview(record, opts.production);
      if (!w.ok) return finish('intervencion_humana', `El corrector no logró un guion válido en ${w.attempts} intento(s): ${w.errors.slice(0, 3).join(' | ')}`);
    } catch (e) {
      c.correction = { ok: false, usd: 0, attempts: 0, errors: [(e as Error).message], from };
      return finish('intervencion_humana', `El corrector falló: ${(e as Error).message}`);
    }
  }
}
