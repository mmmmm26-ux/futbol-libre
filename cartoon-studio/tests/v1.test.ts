import './helpers/archivo-aislado';
/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Regresión V1.0, sin red ni créditos: comprobaciones gratuitas antes del crítico, guardia del
 * corrector, seguimiento de hallazgos, mejor versión, votos frente a decisiones editoriales,
 * consecuencias de las decisiones, identidad de la serie en la repetición y formato de las respuestas.
 * Serie y canal temporales que se borran al final.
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
const TMP = `zz-v1-${process.pid}`;
const SDIR = path.join(ROOT, 'series', TMP);
const CHANNEL = path.join(ROOT, 'config', 'channels', `${TMP}.json`);
const OUT = path.join(ROOT, 'out', `v1-${process.pid}`);
const pilot = () => json<ScriptDef>('series/tres-diecisiete/scripts/ep01-la-mirilla.script.json');
const ledgerLen = () => readLedger().length;
const codes = (xs: { code: string }[]) => xs.map((x) => x.code);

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
function fixture(name: string, answers: unknown[]) {
  fs.mkdirSync(OUT, { recursive: true });
  const f = path.join(OUT, `${name}.json`);
  fs.writeFileSync(f, JSON.stringify(answers.map((a) => (typeof a === 'string' ? a : JSON.stringify(a)))));
  return f;
}
const critique = (score: number, extra: Record<string, unknown> = {}): any => {
  const keys = { logica: 20, continuidad: 20, originalidad: 15, retencion: 15, evolucion: 10, psicologia: 10, dialogos: 5, impacto: 5 };
  const scores = Object.fromEntries(Object.entries(keys).map(([k, max]) => [k, { score: Math.round(((max * score) / 100) * 10) / 10, evidence: [`s1: evidencia de ${k}`] }]));
  return { scores, findings: [], corrections: [], strengths: ['gancho claro'], summary: `Prueba con ${score}.`, ...extra };
};
/** Un episodio 2 que atribuye la decisión del episodio 1 al público. */
const claimsVotes = (s: ScriptDef) => {
  s.scenes[0].lines[0].text = 'Ustedes eligieron abrir la puerta. Lucía la abrió a las tres y diecisiete.';
};
const consequences = (s: ScriptDef) => {
  s.decisionConsequences = [
    { key: 'A', consequence: 'Lucía abre la puerta y la otra entra al apartamento: desde entonces viven dos Lucías bajo el mismo techo.' },
    { key: 'B', consequence: 'Lucía se encierra en el dormitorio y descubre que alguien escribió en el espejo durante la noche.' },
  ];
};

before(() => {
  fs.mkdirSync(path.join(SDIR, 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(SDIR, 'series.json'), JSON.stringify({ ...json<SeriesDef>('series/tres-diecisiete/series.json'), id: TMP }));
  fs.copyFileSync(path.join(ROOT, 'series/tres-diecisiete/biblia.md'), path.join(SDIR, 'biblia.md'));
  fs.copyFileSync(path.join(ROOT, 'series/tres-diecisiete/identidad.json'), path.join(SDIR, 'identidad.json'));
  const ch = json<Record<string, unknown>>('config/channels/el-publico-decide.json');
  fs.writeFileSync(CHANNEL, JSON.stringify({ ...ch, id: TMP, name: `Prueba ${TMP}`, status: 'active', series: [TMP] }));
  writeScript(ep(1, consequences), 'ep01.script.json');
});

after(() => {
  for (const k of ['FACTORY_CRITIC_FIXTURE', 'FACTORY_CORRECTOR_FIXTURE']) delete process.env[k];
  fs.rmSync(SDIR, { recursive: true, force: true });
  fs.rmSync(CHANNEL, { force: true });
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.rmSync(path.join(ROOT, 'data', 'criticas', TMP), { recursive: true, force: true });
});

test('votos: nunca se inventan; una decisión editorial no es un voto del público', async () => {
  const { buildMemory, checkScriptAgainstMemory } = await import('../factory/lib/memory');
  const { recordVote, buildContinuity } = await import('../factory/lib/continuity');
  const series = json<SeriesDef>(`series/${TMP}/series.json`);
  const ep2 = ep(2, claimsVotes);
  const f0 = checkScriptAgainstMemory(ep2, buildMemory(TMP), series);
  assert.ok(f0.some((x) => x.code === 'voto_inventado' && x.severity === 'blocking'), 'sin votos: atribuir la elección al público bloquea');
  recordVote(TMP, { episode: `${TMP}-ep01`, winner: 'A', by: 'persona', source: 'editorial', note: 'prueba: sin votos en 7 días' });
  const f1 = checkScriptAgainstMemory(ep2, buildMemory(TMP), series);
  assert.ok(f1.some((x) => x.code === 'voto_inventado'), 'una decisión editorial tampoco permite hablar de votos');
  assert.ok(f1.some((x) => x.code === 'decision_registrada' && /EDITORIAL/.test(x.text) && !/ganó/.test(x.text)));
  assert.match(buildContinuity(TMP, { write: false }).next.mustContinue ?? '', /DECISIÓN EDITORIAL/);
  recordVote(TMP, { episode: `${TMP}-ep01`, winner: 'A', by: 'persona', tally: 'TikTok: A 31 / B 12 (comentarios contados el 15/12)' });
  const f2 = checkScriptAgainstMemory(ep2, buildMemory(TMP), series);
  assert.ok(!f2.some((x) => x.code === 'voto_inventado'), 'con votos reales registrados sí puede decirse');
  fs.rmSync(path.join(SDIR, 'votos.json'));

  // Episodios hechos a mano (sin guion): el origen del registro también se conserva.
  const compiled = json<Record<string, any>>('series/tres-diecisiete/episodes/tres-diecisiete-ep01.json');
  fs.mkdirSync(path.join(SDIR, 'episodes'), { recursive: true });
  fs.writeFileSync(path.join(SDIR, 'episodes', 'manual.json'), JSON.stringify({ ...compiled, id: `${TMP}-manual`, number: 9 }));
  fs.writeFileSync(path.join(SDIR, 'votos.json'), JSON.stringify([{ episode: `${TMP}-manual`, winner: 'B', by: 'persona', source: 'editorial', note: 'sin votos', at: '2026-12-13T00:00:00Z' }]));
  const manual = buildContinuity(TMP, { write: false }).episodes.find((e) => e.id === `${TMP}-manual`)!;
  assert.equal(manual.vote!.source, 'editorial');
  fs.rmSync(path.join(SDIR, 'episodes'), { recursive: true });
  fs.rmSync(path.join(SDIR, 'votos.json'));
});

test('decisiones: consecuencias declaradas, distintas y respetadas por el episodio siguiente', async () => {
  const { genreOf, retentionCheck } = await import('../factory/lib/genres');
  const { buildMemory, checkScriptAgainstMemory } = await import('../factory/lib/memory');
  const { recordVote } = await import('../factory/lib/continuity');
  const g = genreOf('tres-diecisiete');
  assert.ok(codes(retentionCheck(pilot(), [], g)).includes('decision_sin_consecuencias'), 'el piloto no declaró consecuencias');
  const same = ep(3, (s) => (s.decisionConsequences = [{ key: 'A', consequence: 'Lucía muere en el pasillo esa misma noche.' }, { key: 'B', consequence: 'Lucía muere en el pasillo esa misma noche.' }]));
  assert.ok(codes(retentionCheck(same, [], g)).includes('consecuencias_equivalentes'));
  const good = ep(3, consequences);
  assert.deepEqual(codes(retentionCheck(good, [], g)).filter((c) => /consecuencia|opciones_equivalentes/.test(c)), []);

  const series = json<SeriesDef>(`series/${TMP}/series.json`);
  recordVote(TMP, { episode: `${TMP}-ep01`, winner: 'A', by: 'persona', tally: 'A 31 / B 12' });
  const ignores = ep(2, (s) => {
    for (const sc of s.scenes) for (const l of sc.lines) l.text = 'El reloj de la cocina marcaba otra hora.';
    s.logline = 'Un reloj marca otra hora.';
    s.structure = Object.fromEntries(Object.keys(s.structure).map((k) => [k, 'El reloj.'])) as ScriptDef['structure'];
  });
  assert.ok(codes(checkScriptAgainstMemory(ignores, buildMemory(TMP), series)).includes('consecuencia_ignorada'));
  const follows = ep(2, (s) => (s.logline = 'Desde que la otra entró al apartamento, viven dos Lucías bajo el mismo techo.'));
  assert.ok(!codes(checkScriptAgainstMemory(follows, buildMemory(TMP), series)).includes('consecuencia_ignorada'));
  fs.rmSync(path.join(SDIR, 'votos.json'));
});

test('repetición: reutilizar personajes, el escenario base y el formato A/B no se penaliza', async () => {
  const { compareScripts } = await import('../factory/lib/repetition');
  const series = json<SeriesDef>('series/tres-diecisiete/series.json');
  const ep1 = pilot();
  const other = structuredClone(ep1);
  other.id = 'tres-diecisiete-ep99';
  other.number = 99;
  other.sets = other.sets.filter((s) => s.type === 'apartment_night');
  other.scenes = other.scenes
    .filter((sc) => other.sets.some((x) => x.id === sc.set))
    .map((sc, i) => ({ ...sc, beats: (sc.beats ?? []).filter((b) => !b.state && !b.hold), lines: sc.lines.filter((l) => l.speaker !== 'otra').map((l) => ({ ...l, text: `Lucía encontró la radio encendida en la cocina, sintonizando una emisora vacía ${i}.` })) }));
  other.decision = { ...other.decision!, options: [{ key: 'A', label: 'Apagar la radio', icon: 'door' }, { key: 'B', label: 'Llamar a su hermana', icon: 'room' }] } as ScriptDef['decision'];
  const r = compareScripts(other, ep1, { series });
  assert.ok(!r.sharedVisual.includes('set:apartment_night'), 'el escenario base es identidad de la serie');
  assert.ok(!r.sharedWords.some((w) => w.startsWith('luci')), 'los nombres del reparto no cuentan como repetición');
  assert.equal(r.sameDecisionShape, false, 'mismos íconos con opciones distintas no es la misma decisión');
  assert.equal(r.decision, 0);
  assert.equal(r.level, 'baja', `score ${r.score}`);
  // Lo que sí es repetición sigue contando: la mirilla, la nota, las voces y las mismas opciones.
  const copy = structuredClone(ep1);
  copy.id = 'tres-diecisiete-ep98';
  copy.number = 98;
  const hi = compareScripts(copy, ep1, { series });
  assert.ok(hi.sharedVisual.includes('set:peephole_view'));
  assert.ok(hi.sameDecisionShape);
  assert.equal(hi.level, 'alta');
});

test('formato: respuestas con ```json o comas finales se reparan sin pagar otro intento; errores con opciones válidas', async () => {
  const { parseDraft } = await import('../factory/lib/writer');
  const d = parseDraft('Aquí va:\n```json\n{"script": {"id": "x", "scenes": [1, 2,],}, "notes": "ok",}\n```');
  assert.equal((d.script as any).id, 'x');
  assert.throws(() => parseDraft('{"script": {"id": '), /JSON inválido|no contiene/);
  const { freeChecks } = await import('../factory/lib/critic');
  const bad = ep(7, (s) => (s.scenes[0].beats = [{ at: 0, actor: s.actors[0].id, action: 'volarPorLaVentana' } as any, ...(s.scenes[0].beats ?? [])]));
  const f = freeChecks(bad).findings.filter((x) => x.severity === 'blocking');
  assert.ok(f.some((x) => /volarPorLaVentana/.test(x.text) && /peephole/.test(x.text)), 'el error lista las acciones válidas');
});

test('guardia del corrector: no deja bloqueantes, no crea problemas nuevos ni reintroduce resueltos', async () => {
  const { guardProblems } = await import('../factory/lib/writer');
  const base = { errors: [], warnings: [], series: json<SeriesDef>(`series/${TMP}/series.json`), newCharacters: [] };
  const withClaim = { ...base, script: ep(2, claimsVotes) } as any;
  const out = guardProblems(withClaim, { baselineCodes: {}, resolvedCodes: [], maxRepetition: 1 });
  assert.ok(out.some((x) => /bloqueante.*voto_inventado/.test(x)));
  const clean = { ...base, script: ep(2, consequences) } as any;
  const g0 = guardProblems(clean, { baselineCodes: { identidad_ambigua: 1, decision_sin_votos: 1, repeticion_alta: 1 }, resolvedCodes: [], maxRepetition: 1 });
  assert.deepEqual(g0, [], g0.join(' | '));
  const g1 = guardProblems(clean, { baselineCodes: { decision_sin_votos: 1, repeticion_alta: 1 }, resolvedCodes: [], maxRepetition: 1 });
  assert.ok(g1.some((x) => /NUEVO.*identidad_ambigua/.test(x)), 'identidad ambigua que la versión anterior no tenía');
  const g2 = guardProblems(clean, { baselineCodes: { decision_sin_votos: 1, repeticion_alta: 1 }, resolvedCodes: ['identidad_ambigua'], maxRepetition: 1 });
  assert.ok(g2.some((x) => /Reintroduce.*identidad_ambigua/.test(x)));
});

test('revisión: con bloqueantes gratuitos no se paga al crítico; el corrector que no los arregla no se acepta', async () => {
  const { reviewAndCorrect, loadReview } = await import('../factory/lib/review');
  const { listCritiques } = await import('../factory/lib/critic');
  const s = ep(2, claimsVotes);
  const file = writeScript(s, 'ep02.script.json');
  const before0 = fs.readFileSync(path.join(ROOT, file), 'utf8');
  process.env.FACTORY_CRITIC_FIXTURE = fixture('critic-unused', [critique(95)]);
  const n0 = ledgerLen();
  try {
    const r0 = await reviewAndCorrect(file, { allowCorrections: false });
    assert.equal(r0.outcome, 'bloqueado_determinista');
    assert.match(r0.cycles[0].skipped ?? '', /No se pagó al crítico/);
    assert.equal(listCritiques(TMP, s.id).length, 0, 'el crítico no se llamó');
    // El corrector devuelve un guion que sigue atribuyendo la decisión al público: la guardia lo rechaza.
    process.env.FACTORY_CORRECTOR_FIXTURE = fixture('corrector-still-bad', [{ script: { ...s, workingTitle: 'Sigue mal' } }]);
    const r1 = await reviewAndCorrect(file);
    assert.equal(r1.outcome, 'intervencion_humana');
    const corr = r1.cycles[0].correction!;
    assert.equal(corr.ok, false);
    assert.ok(corr.attemptErrors!.length >= 2 && corr.attemptErrors!.every((e) => e.some((x) => /voto_inventado/.test(x))), 'cada intento fallido queda registrado con su motivo');
    assert.equal(fs.readFileSync(path.join(ROOT, file), 'utf8'), before0, 'el guion no se sobrescribe con una corrección rechazada');
    const issue = loadReview(file).issues!.find((i) => i.type === 'voto_inventado')!;
    assert.equal(issue.source, 'automatico');
    assert.equal(issue.status, 'pendiente');
    assert.deepEqual(issue.scenes, [s.scenes[0].id]);
  } finally {
    delete process.env.FACTORY_CRITIC_FIXTURE;
    delete process.env.FACTORY_CORRECTOR_FIXTURE;
  }
  assert.equal(ledgerLen(), n0, 'nada gastó');
});

test('mejor versión: si una corrección empeora, se corrige desde la mejor y al final queda la mejor', async () => {
  const { reviewAndCorrect, listVersions } = await import('../factory/lib/review');
  const s = ep(3, (x) => {
    consequences(x);
    x.workingTitle = 'Original';
  });
  const file = writeScript(s, 'ep03.script.json');
  process.env.FACTORY_CRITIC_FIXTURE = fixture('critic-best', [critique(70), critique(60), critique(65)]);
  process.env.FACTORY_CORRECTOR_FIXTURE = fixture('corrector-best', [{ script: { ...s, workingTitle: 'Peor' } }, { script: { ...s, workingTitle: 'Otra' } }]);
  try {
    const run = await reviewAndCorrect(file);
    assert.equal(run.outcome, 'intervencion_humana');
    const totals = run.cycles.map((c) => Math.round(c.critique!.total));
    assert.deepEqual(totals, [70, 60, 65]);
    assert.match(run.cycles[1].restored!.version, /ep03\.v1\.script\.json$/, 'la corrección 2 parte de la mejor versión');
    assert.equal(run.cycles[1].correction!.from, run.cycles[1].restored!.version);
    assert.ok(run.cycles[2].restored, 'al terminar se recupera la mejor');
    assert.equal(json<ScriptDef>(file).workingTitle, 'Original');
    const v = listVersions(file).filter((x) => x.critique);
    assert.deepEqual(v.map((x) => Math.round(x.critique!.total)), [70, 60, 65]);
    assert.ok(listVersions(file).some((x) => x.restoredBy));
  } finally {
    delete process.env.FACTORY_CRITIC_FIXTURE;
    delete process.env.FACTORY_CORRECTOR_FIXTURE;
  }
});

test('recuperar una versión a mano: restaura guion y memoria, y la evaluación sale de la caché', async () => {
  const { restoreScriptVersion, listVersions } = await import('../factory/lib/review');
  const file = `series/${TMP}/scripts/ep03.script.json`;
  const v = listVersions(file).find((x) => Math.round(x.critique?.total ?? 0) === 65)!;
  await assert.rejects(() => restoreScriptVersion(file, v.file, ''), /quién/);
  await assert.rejects(() => restoreScriptVersion(file, 'series/tres-diecisiete/scripts/ep01-la-mirilla.script.json', 'Persona'), /no pertenece/);
  await restoreScriptVersion(file, v.file, 'Persona');
  assert.equal(json<ScriptDef>(file).workingTitle, 'Otra');
  assert.ok(fs.existsSync(path.join(SDIR, 'episodes', `${TMP}-ep03.json`)), 'el episodio se recompila');
  const { critiqueScript } = await import('../factory/lib/critic');
  process.env.FACTORY_CRITIC_FIXTURE = fixture('critic-should-not-run', [critique(10)]);
  try {
    const r = await critiqueScript(file);
    assert.equal(r.critique!.cached, true);
    assert.equal(Math.round(r.critique!.total), 65);
  } finally {
    delete process.env.FACTORY_CRITIC_FIXTURE;
  }
});

test('recuperar una versión dentro de una producción: reabre desde la revisión, anula aprobaciones y respeta el audio hecho', async () => {
  const { productionForScript, restoreVersionInProduction, loadState, saveState, STAGES } = await import('../factory/lib/production');
  const { listVersions } = await import('../factory/lib/review');
  const file = `series/${TMP}/scripts/ep03.script.json`;
  const { st } = productionForScript(file, 'Prueba');
  const dir = path.join(ROOT, 'productions', st.id);
  try {
    for (const s of STAGES.slice(0, STAGES.indexOf('estimate') + 1)) st.stages[s] = { status: 'done', attempts: 1 };
    st.approvals.budget = { by: 'Prueba', at: new Date().toISOString(), credits: 10 };
    saveState(st);
    const v = listVersions(file).find((x) => Math.round(x.critique?.total ?? 0) === 70)!;
    await restoreVersionInProduction(st.id, v.file, 'Persona');
    const cur = loadState(st.id);
    assert.equal(json<ScriptDef>(file).workingTitle, 'Original');
    assert.equal(cur.stages.script.status, 'done', 'lo anterior a la revisión se conserva');
    assert.equal(cur.stages.review.status, 'pending', 'la revisión se repite (de la caché del crítico)');
    assert.equal(cur.stages.estimate.status, 'pending');
    assert.equal(cur.approvals.budget, undefined, 'se anula la aprobación de presupuesto');
    cur.stages.audio = { status: 'done', attempts: 1 };
    saveState(cur);
    await assert.rejects(() => restoreVersionInProduction(st.id, v.file, 'Persona'), /ya tiene audio/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
