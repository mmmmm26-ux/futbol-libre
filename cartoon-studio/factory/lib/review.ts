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
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../pipeline/lib/project';
import { canSpend, loadAgentsConfig } from './agents';
import { critiqueNotes, critiqueScript, critiqueDir, type Critique } from './critic';
import type { MemoryFinding } from './memory';
import type { RepetitionReport } from './repetition';
import type { ScriptDef } from './script';
import { readJson } from './validate';

export type ReviewOutcome = 'aprobado' | 'intervencion_humana' | 'sin_critico' | 'bloqueado_determinista';

export interface ReviewCycle {
  cycle: number;
  at: string;
  /** Copia archivada del guion evaluado en este ciclo. */
  version: string;
  critique?: { file?: string; total: number; verdict: Critique['verdict']; blocking: number; major: number; cached?: boolean; usd: number };
  skipped?: string;
  correction?: { ok: boolean; usd: number; attempts: number; errors: string[] };
}
export interface ReviewRun { at: string; outcome: ReviewOutcome; note: string; cycles: ReviewCycle[]; deterministic: MemoryFinding[]; repetition: RepetitionReport[] }
export interface ReviewRecord { script: string; production?: string; runs: ReviewRun[] }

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

/** Copia la versión actual del guion a scripts/historial/ (nunca se pisa una versión anterior). */
export function archiveScriptVersion(scriptFile: string, tag: string): string {
  const abs = path.resolve(ROOT, scriptFile);
  const dir = path.join(path.dirname(abs), 'historial');
  fs.mkdirSync(dir, { recursive: true });
  const base = path.basename(abs, '.script.json');
  let n = 1;
  while (fs.existsSync(path.join(dir, `${base}.v${n}.script.json`))) n++;
  // Si la última versión archivada es idéntica, no se duplica.
  const prev = path.join(dir, `${base}.v${n - 1}.script.json`);
  if (n > 1 && fs.readFileSync(prev, 'utf8') === fs.readFileSync(abs, 'utf8')) return relp(prev);
  const out = path.join(dir, `${base}.v${n}.script.json`);
  fs.copyFileSync(abs, out);
  fs.writeFileSync(out.replace(/\.script\.json$/, '.meta.json'), JSON.stringify({ from: scriptFile, tag, at: new Date().toISOString() }, null, 2) + '\n');
  return relp(out);
}

/** Correcciones automáticas ya hechas para este guion/producción (todas las ejecuciones). */
export const correctionsDone = (r: ReviewRecord) => r.runs.flatMap((x) => x.cycles).filter((c) => c.correction).length;

export async function reviewAndCorrect(scriptFile: string, opts: { production?: string; log?: (m: string) => void; allowCorrections?: boolean } = {}): Promise<ReviewRun> {
  const log = opts.log ?? (() => {});
  const cfg = loadAgentsConfig();
  const record = loadReview(scriptFile, opts.production);
  const run: ReviewRun = { at: new Date().toISOString(), outcome: 'sin_critico', note: '', cycles: [], deterministic: [], repetition: [] };
  const finish = (outcome: ReviewOutcome, note: string) => {
    run.outcome = outcome;
    run.note = note;
    record.runs.push(run);
    saveReview(record, opts.production);
    log(`Revisión narrativa: ${outcome} — ${note}`);
    return run;
  };

  for (let cycle = 0; ; cycle++) {
    const version = archiveScriptVersion(scriptFile, cycle === 0 ? 'revisión' : `tras corrección ${cycle}`);
    const r = await critiqueScript(scriptFile, { production: opts.production, log });
    run.deterministic = r.deterministic;
    run.repetition = r.repetition;
    const det = r.deterministic.filter((d) => d.severity === 'blocking');
    const c: ReviewCycle = { cycle, at: new Date().toISOString(), version };
    run.cycles.push(c);
    if (!r.critique) {
      c.skipped = r.skipped;
      if (det.length) return finish('bloqueado_determinista', `Error(es) bloqueante(s) detectado(s) sin crítico: ${det.map((d) => d.text).join(' | ')}`);
      return finish('sin_critico', `Crítico no disponible (${r.skipped}). Comprobaciones gratuitas: ${r.deterministic.length} hallazgo(s). Hace falta la aprobación editorial de una persona.`);
    }
    const k = r.critique;
    c.critique = { file: r.file, total: k.total, verdict: k.verdict, blocking: k.findings.filter((f) => f.severity === 'blocking').length + det.length, major: k.findings.filter((f) => f.severity === 'major').length, cached: k.cached, usd: k.cached ? 0 : k.usd };
    if (k.verdict === 'aprobado') return finish('aprobado', `${k.total}/100 sin bloqueantes.`);

    const done = correctionsDone(record) + run.cycles.filter((x) => x.correction).length;
    if (opts.allowCorrections === false || done >= cfg.review.maxCorrectionCycles)
      return finish('intervencion_humana', `${k.verdict === 'bloqueado' ? 'Bloqueado' : 'Deficiente'} (${k.total}/100) tras ${done} corrección(es) automática(s) (máx. ${cfg.review.maxCorrectionCycles}). ${k.reasons.join(' ')}`);
    if (!process.env.FACTORY_CORRECTOR_FIXTURE) {
      const why = canSpend('corrector', cfg);
      if (why) return finish('intervencion_humana', `${k.verdict === 'bloqueado' ? 'Bloqueado' : 'Deficiente'} (${k.total}/100) y el corrector no puede trabajar: ${why}`);
    }
    log(`Corrector: ciclo ${done + 1} de ${cfg.review.maxCorrectionCycles} con ${k.findings.length} observación(es) del crítico…`);
    const s = readJson<ScriptDef>(path.resolve(ROOT, scriptFile));
    const { writeEpisode } = await import('./writer');
    try {
      const w = await writeEpisode({ series: s.series, idea: s.logline, revise: scriptFile, notes: critiqueNotes(k), number: s.number, durationTarget: s.targetDuration, production: opts.production, agent: 'corrector' }, log);
      c.correction = { ok: w.ok, usd: Math.round(w.usd * 10000) / 10000, attempts: w.attempts, errors: w.errors.slice(0, 10) };
      if (!w.ok) return finish('intervencion_humana', `El corrector no logró un guion válido: ${w.errors.slice(0, 3).join(' | ')}`);
    } catch (e) {
      c.correction = { ok: false, usd: 0, attempts: 0, errors: [(e as Error).message] };
      return finish('intervencion_humana', `El corrector falló: ${(e as Error).message}`);
    }
  }
}
