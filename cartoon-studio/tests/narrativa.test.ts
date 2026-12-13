import './helpers/archivo-aislado';
/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Pruebas del estudio narrativo, sin red ni créditos (`npm test`):
 * presupuestos por agente, memoria narrativa (canon/borrador/hipótesis/descartado), contradicciones
 * deterministas, repetición entre episodios, puntuación y veredicto del crítico, ciclo de corrección
 * con respuestas grabadas, revisión en la producción, aprobación editorial y «Producir video».
 * Todo se hace en una serie y un canal temporales que se borran al final.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { ROOT } from '../pipeline/lib/project';
import { readLedger } from '../pipeline/lib/ledger';
import type { ScriptDef } from '../factory/lib/script';
import type { SeriesDef } from '../src/engine/types';

process.env.FACTORY_OFFLINE = '1';
const json = <T>(f: string): T => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')) as T;
const TMP = `zz-narr-${process.pid}`;
const SDIR = path.join(ROOT, 'series', TMP);
const CHANNEL = path.join(ROOT, 'config', 'channels', `${TMP}.json`);
const OUT = path.join(ROOT, 'out', `narr-${process.pid}`);
const prods: string[] = [];
const pilot = () => json<ScriptDef>('series/tres-diecisiete/scripts/ep01-la-mirilla.script.json');
const ledgerLen = () => readLedger().length;

function writeScript(s: ScriptDef, file: string) {
  fs.writeFileSync(path.join(SDIR, 'scripts', file), JSON.stringify(s, null, 2));
  return `series/${TMP}/scripts/${file}`;
}
function ep(n: number, mutate: (s: ScriptDef) => void = () => {}): ScriptDef {
  const s = pilot();
  s.series = TMP;
  s.id = `${TMP}-ep0${n}`;
  s.number = n;
  mutate(s);
  return s;
}
function fakeProduction(id: string, script: string, extra: Record<string, unknown>) {
  const dir = path.join(ROOT, 'productions', id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify({ id, createdAt: '2026-12-01T00:00:00Z', brief: { series: TMP }, status: 'active', stages: {}, approvals: {}, files: { script }, ...extra }));
  prods.push(id);
}
function fixture(name: string, answers: unknown[]) {
  fs.mkdirSync(OUT, { recursive: true });
  const f = path.join(OUT, `${name}.json`);
  fs.writeFileSync(f, JSON.stringify(answers.map((a) => (typeof a === 'string' ? a : JSON.stringify(a)))));
  return f;
}
const critique = (score: number, findings: Array<Record<string, unknown>> = []): any => {
  // Reparte la puntuación entre los criterios respetando cada máximo.
  const keys = { logica: 20, continuidad: 20, originalidad: 15, retencion: 15, evolucion: 10, psicologia: 10, dialogos: 5, impacto: 5 };
  const scores = Object.fromEntries(Object.entries(keys).map(([k, max]) => [k, { score: Math.round(((max * score) / 100) * 10) / 10, evidence: [`s1: evidencia de ${k}`] }]));
  return { scores, findings, corrections: [], strengths: ['gancho claro'], summary: `Prueba con ${score}.` };
};

before(() => {
  fs.mkdirSync(path.join(SDIR, 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(SDIR, 'series.json'), JSON.stringify({ ...json<SeriesDef>('series/tres-diecisiete/series.json'), id: TMP }));
  fs.copyFileSync(path.join(ROOT, 'series/tres-diecisiete/biblia.md'), path.join(SDIR, 'biblia.md'));
  const ch = json<Record<string, unknown>>('config/channels/el-publico-decide.json');
  fs.writeFileSync(CHANNEL, JSON.stringify({ ...ch, id: TMP, name: `Prueba ${TMP}`, status: 'active', series: [TMP] }));
});

after(async () => {
  for (const [k, v] of Object.entries(process.env)) if (/^FACTORY_(CRITIC|CORRECTOR|WRITER)_FIXTURE$/.test(k) && v) delete process.env[k];
  fs.rmSync(SDIR, { recursive: true, force: true });
  fs.rmSync(CHANNEL, { force: true });
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.rmSync(path.join(ROOT, 'data', 'criticas', TMP), { recursive: true, force: true });
  const { run } = await import('../factory/lib/db');
  for (const id of prods) {
    fs.rmSync(path.join(ROOT, 'productions', id), { recursive: true, force: true });
    run('DELETE FROM productions WHERE id = ?', id);
    run('DELETE FROM stage_runs WHERE production = ?', id);
  }
});

test('agentes nuevos: desactivados, presupuesto compartido 0 y configuración válida', async () => {
  const { loadAgentsConfig, checkAgentsConfig, canSpend, loadPrices, PAID_AGENTS } = await import('../factory/lib/agents');
  const c = loadAgentsConfig();
  assert.deepEqual(checkAgentsConfig(c, loadPrices()), []);
  for (const a of PAID_AGENTS) {
    assert.equal(c.agents[a].enabled, false, `${a} debe venir desactivado`);
    assert.equal(c.agents[a].model, 'claude-sonnet-5-5');
    assert.match(canSpend(a, c) ?? '', /desactivado/);
  }
  assert.equal(c.shared.maxUsdPerDay, 0);
  assert.equal(c.shared.maxUsdPerMonth, 0);
  assert.equal(c.review.minScore, 85);
  assert.equal(c.review.maxCorrectionCycles, 2);
  // Activado pero sin presupuesto compartido: sigue sin poder gastar.
  const on = structuredClone(c);
  on.agents.critic.enabled = true;
  assert.match(canSpend('critic', on) ?? '', /presupuesto compartido/);
  assert.ok(checkAgentsConfig({ ...c, shared: { maxUsdPerDay: 5, maxUsdPerMonth: 2 } }, loadPrices()).some((e) => e.includes('diario')));
});

test('memoria: canon solo de episodios aprobados; lo rechazado nunca es canon; los agentes no fijan canon', async () => {
  const { buildMemory, normalizeDelta, saveDelta, upsertManual } = await import('../factory/lib/memory');
  const f1 = writeScript(ep(1), 'ep01.script.json');
  const f2 = writeScript(ep(2, (s) => (s.workingTitle = 'Borrador')), 'ep02.script.json');
  const f3 = writeScript(ep(3, (s) => (s.workingTitle = 'Rechazado')), 'ep03.script.json');
  fakeProduction(`${TMP}-ep01`, f1, { approvals: { publicacion: { by: 'persona', at: '2026-12-01' } } });
  fakeProduction(`${TMP}-ep03`, f3, { rejected: { by: 'persona', at: '2026-12-02', reason: 'no' }, status: 'archived' });
  void f2;
  for (const n of [1, 2, 3]) saveDelta(TMP, `${TMP}-ep0${n}`, normalizeDelta({ clues: [{ id: 'llave', text: `pista ${n}`, status: 'canon' }], rules: [{ id: 'r', text: `regla ${n}` }] }, `${TMP}-ep0${n}`, 'writer'));
  // Un agente no puede declarar canon en su delta
  assert.equal(normalizeDelta({ rules: [{ id: 'x', text: 't', status: 'canon' }] }, 'e', 'writer').rules![0].status, 'draft');
  upsertManual(TMP, 'mysteries', { id: 'hipotesis-critico', question: '¿Quién escribió la nota?', state: 'open', status: 'canon', episode: `${TMP}-ep01` }, 'critic');
  upsertManual(TMP, 'rules', { id: 'regla-humana', text: 'Las dobles no cruzan umbrales.' });
  const m = buildMemory(TMP);
  const st = (ep: string) => m.clues.find((c) => c.episode === ep)!.status;
  assert.deepEqual(m.episodes.map((e) => e.status), ['approved', 'draft', 'rejected']);
  assert.equal(st(`${TMP}-ep01`), 'canon');
  assert.equal(st(`${TMP}-ep02`), 'draft');
  assert.equal(st(`${TMP}-ep03`), 'discarded');
  assert.equal(m.mysteries.find((x) => x.id === 'hipotesis-critico')!.status, 'hypothesis', 'el crítico propone hipótesis, no canon');
  assert.equal(m.rules.find((x) => x.id === 'regla-humana')!.status, 'canon', 'una persona sí fija canon');
  assert.ok(m.timeline.filter((e) => e.episode === `${TMP}-ep03`).every((e) => e.status === 'discarded'));
});

test('contradicciones deterministas: identidad ambigua (caso 3:17) y decisión sin votos', async () => {
  const { buildMemory, checkScriptAgainstMemory } = await import('../factory/lib/memory');
  const { recordVote } = await import('../factory/lib/continuity');
  const series = json<SeriesDef>(`series/${TMP}/series.json`);
  const m = buildMemory(TMP);
  const f1 = checkScriptAgainstMemory(json<ScriptDef>(`series/${TMP}/scripts/ep01.script.json`), m, series);
  const amb = f1.find((x) => x.code === 'identidad_ambigua');
  assert.ok(amb, 'el hablante «otra» suena detrás de la puerta y en susurro cercano');
  assert.ok(amb!.scenes!.includes('s7'));
  const ep2 = json<ScriptDef>(`series/${TMP}/scripts/ep02.script.json`);
  const f2 = checkScriptAgainstMemory(ep2, m, series);
  assert.ok(f2.some((x) => x.code === 'decision_sin_votos' && x.text.includes('NO tiene votos')));
  assert.equal(m.decisions.find((d) => d.episode === `${TMP}-ep01`)!.outcome, null, 'sin votos no hay resultado');
  // No se puede registrar un voto del público sin recuento, ni una decisión editorial sin motivo.
  assert.throws(() => recordVote(TMP, { episode: `${TMP}-ep01`, winner: 'A', by: 't' }), /recuento/);
  assert.throws(() => recordVote(TMP, { episode: `${TMP}-ep01`, winner: 'A', by: 't', source: 'editorial' }), /motivo/);
  recordVote(TMP, { episode: `${TMP}-ep01`, winner: 'B', by: 'persona', source: 'editorial', note: 'prueba: sin votos tras 7 días' });
  const m2 = buildMemory(TMP);
  assert.equal(m2.decisions[0].outcome!.source, 'editorial');
  const f3 = checkScriptAgainstMemory(ep2, m2, series);
  assert.ok(f3.some((x) => x.code === 'decision_registrada' && x.text.includes('EDITORIAL')));
  fs.rmSync(path.join(SDIR, 'votos.json'));
});

test('repetición: detecta un capítulo 2 que repite nota, mirilla, voces y decisión', async () => {
  const { compareScripts } = await import('../factory/lib/repetition');
  const series = json<SeriesDef>('series/tres-diecisiete/series.json');
  const ep1 = pilot();
  const rep = structuredClone(ep1);
  rep.id = 'x-ep02';
  rep.number = 2;
  rep.scenes[0].lines[0].text = 'A las tres y diecisiete, Lucía despertó en el pasillo, frente a su propia puerta.';
  const fresh = structuredClone(ep1);
  fresh.id = 'y-ep02';
  fresh.sets = fresh.sets.filter((s) => s.type !== 'peephole_view');
  fresh.scenes = fresh.scenes.filter((s) => s.set === 'casa').map((sc, i) => ({ ...sc, beats: (sc.beats ?? []).filter((b) => !b.state), lines: sc.lines.filter((l) => l.speaker === 'narrador').map((l) => ({ ...l, text: `El reloj de la cocina contaba hacia atrás ${i}.` })) }));
  fresh.decision = { ...fresh.decision!, options: [{ key: 'A', label: 'Romper el reloj', icon: 'clock' }, { key: 'B', label: 'Salir al balcón', icon: 'window' }] } as ScriptDef['decision'];
  const hi = compareScripts(rep, ep1, { series, signature: ['3:17', 'tres y diecisiete'] });
  const lo = compareScripts(fresh, ep1, { series, signature: ['3:17', 'tres y diecisiete'] });
  assert.equal(hi.level, 'alta');
  assert.ok(hi.sharedVisual.includes('set:peephole_view'));
  assert.ok(hi.sharedVoices.includes('detrás de una puerta'));
  assert.ok(hi.sameDecisionShape);
  assert.ok(lo.score < 0.35, `variante distinta: ${lo.score}`);
});

test('crítico: la puntuación respeta la rúbrica y un bloqueante impide aprobar aunque el total sea alto', async () => {
  const { scoreCritique } = await import('../factory/lib/critic');
  const ctx = { deterministic: [], repetition: [] };
  const blocking = scoreCritique(critique(96, [{ severity: 'blocking', type: 'contradiccion', scenes: ['s7'], evidence: 'La voz del dormitorio contradice s3', fix: 'separar identidades' }]), ctx, 85);
  assert.equal(blocking.verdict, 'bloqueado');
  assert.ok(blocking.total >= 90);
  assert.equal(scoreCritique(critique(80), ctx, 85).verdict, 'corregir');
  assert.equal(scoreCritique(critique(90), ctx, 85).verdict, 'aprobado');
  const over = scoreCritique({ scores: { logica: { score: 999 } } }, ctx, 85);
  assert.equal(over.scores.logica.score, 20, 'no supera el máximo del criterio');
  assert.equal(over.total, 20, 'lo no puntuado cuenta 0');
  assert.ok(over.reasons.some((r) => r.includes('no puntuó')));
  const det = scoreCritique(critique(95), { deterministic: [{ severity: 'blocking', code: 'personaje_muerto', text: 'x' }], repetition: [] }, 85);
  assert.equal(det.verdict, 'bloqueado', 'los bloqueantes automáticos también cuentan');
});

test('crítico: sin presupuesto no llama a la API ni gasta; con respuesta grabada evalúa y usa la caché', async () => {
  const { critiqueScript, buildCriticContext } = await import('../factory/lib/critic');
  const file = `series/${TMP}/scripts/ep02.script.json`;
  const n0 = ledgerLen();
  const r0 = await critiqueScript(file);
  assert.equal(r0.critique, null);
  assert.match(r0.skipped ?? '', /desactivado/);
  assert.equal(ledgerLen(), n0, 'no se registró gasto');
  // El contexto incluye el texto COMPLETO de los episodios anteriores, no solo un resumen.
  const ctx = buildCriticContext(json<ScriptDef>(file));
  assert.ok(ctx.user.includes('Yo no escribí esto'), 'diálogo del ep01 completo en el contexto');
  assert.deepEqual(ctx.previousIncluded, [`${TMP}-ep01`]);
  process.env.FACTORY_CRITIC_FIXTURE = fixture('critic-cache', [critique(88)]);
  try {
    const r1 = await critiqueScript(file);
    assert.equal(r1.critique!.verdict, 'aprobado');
    assert.ok(fs.existsSync(path.join(ROOT, r1.file!)));
    const r2 = await critiqueScript(file);
    assert.equal(r2.critique!.cached, true, 'la misma evaluación sale de la caché');
  } finally {
    delete process.env.FACTORY_CRITIC_FIXTURE;
  }
  assert.equal(ledgerLen(), n0);
});

test('corrección automática: máx. 2 ciclos y luego intervención humana; versiones archivadas', async () => {
  const { reviewAndCorrect, loadReview } = await import('../factory/lib/review');
  const s = ep(4, (x) => (x.workingTitle = 'Para corregir'));
  const file = writeScript(s, 'ep04.script.json');
  const fixed = (t: string) => JSON.stringify({ script: { ...s, workingTitle: t }, memory: { clues: [{ id: 'nota', text: 'la nota con su letra', mystery: 'quien' }] } });
  process.env.FACTORY_CRITIC_FIXTURE = fixture('critic-loop', [critique(70), critique(72), critique(74)]);
  process.env.FACTORY_CORRECTOR_FIXTURE = fixture('corrector-loop', [fixed('Corrección 1'), fixed('Corrección 2')]);
  const n0 = ledgerLen();
  try {
    const run = await reviewAndCorrect(file);
    assert.equal(run.outcome, 'intervencion_humana');
    assert.equal(run.cycles.filter((c) => c.correction).length, 2);
    assert.equal(run.cycles.length, 3);
    assert.equal(json<ScriptDef>(file).workingTitle, 'Corrección 2');
    const hist = fs.readdirSync(path.join(SDIR, 'scripts', 'historial')).filter((f) => f.startsWith('ep04') && f.endsWith('.script.json'));
    assert.equal(hist.length, 3, 'original + 2 correcciones archivadas');
    assert.equal(loadReview(file).runs.length, 1);
    const { listCritiques } = await import('../factory/lib/critic');
    assert.equal(listCritiques(TMP, s.id).length, 3, 'una evaluación por versión (el historial del ciclo no se cuenta como evaluación)');
    assert.ok(fs.existsSync(path.join(SDIR, 'memoria', `${TMP}-ep04.json`)), 'el corrector registra lo que aporta a la memoria');
    // Otra ejecución no vuelve a corregir: el máximo cuenta todas las ejecuciones.
    const again = await reviewAndCorrect(file);
    assert.equal(again.outcome, 'intervencion_humana');
    assert.equal(again.cycles.filter((c) => c.correction).length, 0);
  } finally {
    delete process.env.FACTORY_CRITIC_FIXTURE;
    delete process.env.FACTORY_CORRECTOR_FIXTURE;
  }
  assert.equal(ledgerLen(), n0, 'las respuestas grabadas no gastan');
});

test('corrección automática: aprueba en cuanto el crítico da ≥ 85 sin bloqueantes', async () => {
  const { reviewAndCorrect } = await import('../factory/lib/review');
  const s = ep(5, (x) => (x.workingTitle = 'Mejora'));
  const file = writeScript(s, 'ep05.script.json');
  process.env.FACTORY_CRITIC_FIXTURE = fixture('critic-pass', [critique(70, [{ severity: 'blocking', type: 'identidad', scenes: ['s7'], evidence: 'dos presencias con un hablante', fix: 'separar' }]), { ...critique(91), previous: [{ id: 'c1', status: 'resuelto', evidence: 's7: la otra Lucía ya no habla desde el cuarto' }] }]);
  process.env.FACTORY_CORRECTOR_FIXTURE = fixture('corrector-pass', [JSON.stringify({ script: { ...s, workingTitle: 'Mejora corregida' }, fixes: [{ id: 'c1', change: 'La voz del cuarto pasa a ser otro hablante', scenes: ['s7'] }] })]);
  try {
    const run = await reviewAndCorrect(file);
    assert.equal(run.outcome, 'aprobado');
    assert.equal(run.cycles[0].critique!.verdict, 'bloqueado');
    assert.equal(run.cycles[1].critique!.verdict, 'aprobado');
    // Seguimiento individual: problema, escenas, corrección aplicada, evidencia y estado.
    const { loadReview } = await import('../factory/lib/review');
    const h1 = loadReview(file).issues!.find((i) => i.id === 'c1')!;
    assert.equal(h1.source, 'critico');
    assert.deepEqual(h1.scenes, ['s7']);
    assert.match(h1.appliedFix!, /otro hablante/);
    assert.equal(h1.status, 'resuelto');
    assert.match(h1.evidence!, /ya no habla/);
    assert.ok(h1.appliedIn && h1.resolvedIn);
  } finally {
    delete process.env.FACTORY_CRITIC_FIXTURE;
    delete process.env.FACTORY_CORRECTOR_FIXTURE;
  }
});

test('producción: «Producir video» reutiliza el guion sin escribirlo; sin crítico pide aprobación editorial y no hay audio sin revisión', async () => {
  const { productionForScript, runProduction, approve, loadState, migrateState } = await import('../factory/lib/production');
  const file = writeScript(ep(6, (x) => (x.workingTitle = 'Desde guion')), 'ep06.script.json');
  const n0 = ledgerLen();
  const a = productionForScript(file, 'persona');
  prods.push(a.st.id);
  assert.equal(a.created, true);
  assert.equal(a.st.brief.autoWrite, undefined, 'no se encarga al guionista');
  assert.equal(productionForScript(file, 'persona').created, false, 'no duplica producciones del mismo guion');
  const st = await runProduction(a.st.id, { until: 'review' });
  assert.equal(st.stages.script.status, 'done');
  assert.equal(st.stages.review.status, 'waiting_approval', st.stages.review.note);
  assert.match(st.stages.review.note ?? '', /aprobación editorial/i);
  assert.equal(ledgerLen(), n0, 'ni guionista ni crítico gastaron');
  approve(a.st.id, 'editorial', 'persona');
  const st2 = await runProduction(a.st.id, { until: 'review' });
  assert.equal(st2.stages.review.status, 'done');
  assert.equal(loadState(a.st.id).approvals.editorial!.by, 'persona');
  // Producciones antiguas: con audio hecho, la revisión se omite; sin audio, queda pendiente.
  const legacy = (audio: string) => migrateState({ stages: { audio: { status: audio, attempts: 1 } }, files: { script: file } } as never);
  assert.equal(legacy('done').stages.review.status, 'skipped');
  assert.equal(legacy('pending').stages.review.status, 'pending');
});
