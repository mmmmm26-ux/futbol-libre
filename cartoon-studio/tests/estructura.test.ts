import './helpers/archivo-aislado';
/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Estructura narrativa previa al guion, sin red ni créditos.
 *
 * Los casos reales de Hetzner (ep02 de 3:17 y «La lápida de mañana») solo existen en el servidor: aquí
 * NO se reproduce su contenido. Se usan el piloto de 3:17 (que sí está en el repositorio) y estructuras
 * SINTÉTICAS con el tipo de fallo observado allí: correcciones que cambian frases sin arreglar la lógica
 * (efecto antes que su causa, revelación sin pista previa, un personaje que sabe algo antes de
 * aprenderlo, reglas nuevas para tapar huecos).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { ROOT } from '../pipeline/lib/project';
import { readLedger } from '../pipeline/lib/ledger';
import type { ScriptDef } from '../factory/lib/script';
import type { StoryOutline } from '../factory/lib/outline';
import type { SeriesDef } from '../src/engine/types';

process.env.FACTORY_OFFLINE = '1';
const json = <T>(f: string): T => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')) as T;
const TMP = `zz-est-${process.pid}`;
const SDIR = path.join(ROOT, 'series', TMP);
const OUT = path.join(ROOT, 'out', `est-${process.pid}`);
const pilot = () => json<ScriptDef>('series/tres-diecisiete/scripts/ep01-la-mirilla.script.json');
const codes = (xs: { code: string }[]) => xs.map((x) => x.code);
const blocking = (xs: { code: string; severity: string }[]) => xs.filter((x) => x.severity === 'blocking').map((x) => x.code);

function fixture(name: string, answers: unknown[]) {
  fs.mkdirSync(OUT, { recursive: true });
  const f = path.join(OUT, `${name}.json`);
  fs.writeFileSync(f, JSON.stringify(answers.map((a) => (typeof a === 'string' ? a : JSON.stringify(a)))));
  return f;
}

/** Estructura sintética coherente (inspirada en el piloto de 3:17, que sí está en el repositorio). */
const good = (): StoryOutline => ({
  premise: 'Lucía quiere dormir tranquila; algo con su misma cara quiere entrar en su apartamento.',
  conflict: 'Abrir o no abrir a quien tiene su cara y conoce sus secretos.',
  characters: [
    { id: 'lucia', motivation: 'proteger su casa y entender quién llama' },
    { id: 'otra', motivation: 'entrar al apartamento y ocupar el lugar de Lucía' },
  ],
  rules: [{ id: 'r1', text: 'A las 3:17 lo que llama a la puerta imita a quien vive dentro.', origin: 'serie' }],
  beats: [
    { id: 'b1', event: 'A las 3:17 tocan la puerta de Lucía.', who: ['lucia'], causes: ['r1'] },
    { id: 'b2', event: 'Lucía mira por la mirilla y ve su propia cara.', who: ['lucia'], causes: ['b1'] },
    { id: 'b3', event: 'La otra le pide que abra con su misma voz.', who: ['otra'], causes: ['b2'] },
    { id: 'b4', event: 'Lucía encuentra en la nevera una nota escrita con su letra que ella no escribió.', who: ['lucia'], causes: ['b3'] },
    { id: 'b5', event: 'Lucía comprende que la otra ya estuvo dentro y vuelve la mirada al dormitorio.', who: ['lucia'], causes: ['b4'], uses: ['k1'] },
    { id: 'b6', event: 'Suenan golpes desde el dormitorio cerrado.', who: ['otra'], causes: ['b5'] },
  ],
  clues: [{ id: 'p1', text: 'la nota con su propia letra', plantedIn: 'b4', paysOffIn: 'b5' }],
  reveals: [{ id: 'v1', text: 'la otra ya estuvo dentro del apartamento', at: 'b5', clues: ['p1'] }],
  knowledge: [{ id: 'k1', who: 'lucia', learns: 'alguien con su letra estuvo en la cocina', at: 'b4' }],
  openMysteries: [{ id: 'm1', question: '¿Qué es la otra?', why: 'pregunta central de la serie' }],
  decision: {
    question: '¿Qué hace Lucía?',
    options: [
      { key: 'A', label: 'Abrir la puerta', consequence: 'la otra entra y desde entonces dos Lucías comparten el apartamento' },
      { key: 'B', label: 'Entrar al dormitorio', consequence: 'Lucía encuentra el dormitorio vacío y un mensaje escrito en el espejo' },
    ],
  },
  resolution: { text: 'Lucía queda atrapada entre la puerta y el dormitorio y debe elegir.', causes: ['b5', 'b6'] },
});

/** El fallo típico: la lógica rota aunque cada frase suene bien. */
const broken = (): StoryOutline => {
  const o = good();
  o.beats[2].causes = ['b5']; // efecto antes que su causa
  o.beats[3].uses = ['k1']; // usa lo que aprende en ese mismo momento… y además:
  o.knowledge[0].at = 'b6'; // …lo aprende después de usarlo
  o.reveals[0].at = 'b3'; // revelación antes de sembrar la pista (b4)
  return o;
};

/** El piloto con cada escena declarando qué acontecimientos de la estructura cuenta. */
function scriptFor(o: StoryOutline, series = TMP): ScriptDef {
  const s = pilot();
  s.series = series;
  const map: Record<string, string[]> = { s1: ['b1'], s2: ['b2'], s3: ['b3'], s4: ['b3'], s5: ['b4'], s6: ['b5'], s7: ['b6'] };
  for (const sc of s.scenes) if (map[sc.id]) sc.story = map[sc.id].filter((id) => o.beats.some((b) => b.id === id));
  delete s.decisionConsequences;
  return s;
}

const structCrit = (score: number, findings: unknown[] = []) => {
  const keys = { logica: 35, continuidad: 20, pistas: 15, psicologia: 10, originalidad: 10, decision: 10 };
  return { scores: Object.fromEntries(Object.entries(keys).map(([k, max]) => [k, { score: Math.round(((max * score) / 100) * 10) / 10, evidence: [`b1: ${k}`] }])), findings, strengths: ['la nota con su letra'], summary: `Estructura ${score}.` };
};

let ledger0 = 0;
before(() => {
  ledger0 = readLedger().length;
  fs.mkdirSync(SDIR, { recursive: true });
  fs.writeFileSync(path.join(SDIR, 'series.json'), JSON.stringify({ ...json<SeriesDef>('series/tres-diecisiete/series.json'), id: TMP }));
  fs.copyFileSync(path.join(ROOT, 'series/tres-diecisiete/biblia.md'), path.join(SDIR, 'biblia.md'));
});

after(() => {
  for (const k of ['FACTORY_CRITIC_FIXTURE', 'FACTORY_CORRECTOR_FIXTURE', 'FACTORY_WRITER_FIXTURE']) delete process.env[k];
  fs.rmSync(SDIR, { recursive: true, force: true });
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.rmSync(path.join(ROOT, 'data', 'criticas', TMP), { recursive: true, force: true });
  fs.rmSync(path.join(ROOT, 'data', 'estructuras', TMP), { recursive: true, force: true });
  assert.equal(readLedger().length, ledger0, 'ninguna llamada de pago');
});

test('estructura: detecta contradicciones causales antes de escribir el guion', async () => {
  const { checkOutline } = await import('../factory/lib/outline');
  assert.deepEqual(blocking(checkOutline(good(), { series: TMP })), [], 'la estructura coherente no tiene bloqueantes');
  const c = blocking(checkOutline(broken(), { series: TMP }));
  for (const k of ['causa_posterior', 'conocimiento_imposible', 'revelacion_antes_de_pista']) assert.ok(c.includes(k), `falta ${k}: ${c}`);

  const o = good();
  o.beats[1].causes = ['b9'];
  o.resolution.causes = [];
  o.rules.push({ id: 'r2', text: 'Los espejos guardan voces.', origin: 'episodio' });
  const c2 = codes(checkOutline(o, { series: TMP }));
  assert.ok(c2.includes('causa_inexistente') && c2.includes('resolucion_sin_causa') && c2.includes('regla_sin_uso'), c2.join());

  const v = good();
  v.beats[0].event = 'Ustedes eligieron abrir la puerta.';
  assert.ok(blocking(checkOutline(v, { series: TMP, previousDecisionHasVotes: false })).includes('voto_inventado'));
  assert.ok(!blocking(checkOutline(v, { series: TMP, previousDecisionHasVotes: true })).includes('voto_inventado'), 'con recuento real del público sí se puede mencionar');
});

test('guion audiovisual: debe contar todos los acontecimientos aprobados y en orden', async () => {
  const { scriptFollowsOutline } = await import('../factory/lib/outline');
  const s = scriptFor(good());
  s.outline = good();
  assert.deepEqual(scriptFollowsOutline(s), []);
  const missing = structuredClone(s);
  missing.scenes.find((x) => x.id === 's7')!.story = [];
  assert.ok(codes(scriptFollowsOutline(missing)).includes('estructura_no_respetada'));
  const swapped = structuredClone(s);
  swapped.scenes.find((x) => x.id === 's2')!.story = ['b5'];
  assert.ok(codes(scriptFollowsOutline(swapped)).includes('orden_alterado'));
  const invented = structuredClone(s);
  invented.scenes[0].story = ['b1', 'b99'];
  assert.ok(codes(scriptFollowsOutline(invented)).includes('estructura_no_respetada'));
});

test('guionista: con contradicciones en la estructura se detiene SIN escribir el guion audiovisual', async () => {
  const { writeEpisode } = await import('../factory/lib/writer');
  process.env.FACTORY_WRITER_FIXTURE = fixture('w-broken', [{ outline: broken() }]);
  try {
    const r = await writeEpisode({ series: TMP, idea: 'Prueba de estructura rota', number: 5, durationTarget: 64 }, () => {});
    assert.equal(r.ok, false);
    assert.equal(r.scriptFile, undefined, 'no hay guion audiovisual');
    assert.equal(r.attempts, json<{ maxRepairs: number }>('config/writer.json').maxRepairs + 1, 'solo se intentó la estructura');
    assert.ok(r.attemptErrors.every((e) => e.some((x) => /causa_posterior|conocimiento_imposible|revelacion_antes_de_pista/.test(x))));
    assert.ok(!fs.existsSync(path.join(SDIR, 'scripts')), 'no se escribió ningún guion');
  } finally {
    delete process.env.FACTORY_WRITER_FIXTURE;
  }
});

test('guionista: el crítico evalúa la estructura, se corrige la estructura (no el guion) y el guion la respeta', async () => {
  const { writeEpisode } = await import('../factory/lib/writer');
  const o2 = good();
  o2.premise = 'Lucía quiere dormir; algo con su cara y su letra quiere ocupar su lugar.';
  process.env.FACTORY_WRITER_FIXTURE = fixture('w-good', [{ outline: good() }, { outline: o2 }, { script: scriptFor(o2) }]);
  // 1.ª evaluación: 60 y una «preferencia» marcada como bloqueante (no puede bloquear). 2.ª: 90.
  process.env.FACTORY_CRITIC_FIXTURE = fixture('c-struct', [structCrit(60, [{ severity: 'blocking', kind: 'preferencia', type: 'otro', scenes: ['b2'], evidence: 'b2: preferiría otra hora', fix: 'cambiar la hora' }]), structCrit(90)]);
  try {
    const logs: string[] = [];
    const r = await writeEpisode({ series: TMP, idea: 'Prueba de estructura buena', number: 2, durationTarget: 64 }, (m) => logs.push(m));
    assert.equal(r.ok, true, r.errors.join('; '));
    assert.equal(r.structure?.approved, true);
    assert.equal(r.structure?.critique?.total, 90);
    assert.equal(r.structure?.attempts, 2, 'una estructura y una corrección de la estructura');
    assert.equal(r.attempts, 3, 'una sola llamada para el guion audiovisual');
    assert.ok(logs.some((l) => /se corrige la estructura .*no el guion/.test(l)));
    const s = json<ScriptDef>(r.scriptFile!);
    assert.equal(s.outline?.premise, o2.premise, 'el guion lleva la estructura aprobada');
    assert.deepEqual(s.decisionConsequences?.map((x) => x.key), ['A', 'B'], 'las consecuencias salen de la estructura');

    // Reintento (p. ej. la producción se reanuda): la estructura aprobada se reutiliza sin pagarla otra vez.
    const r2 = await writeEpisode({ series: TMP, idea: 'Prueba de estructura buena', number: 2, durationTarget: 64 }, () => {});
    assert.equal(r2.structure?.attempts, 0);
    assert.equal(r2.attempts, 1);
  } finally {
    delete process.env.FACTORY_WRITER_FIXTURE;
    delete process.env.FACTORY_CRITIC_FIXTURE;
  }
});

test('guionista: estructura insuficiente tras sus correcciones → persona; aprobada a mano, continúa sin repagarla', async () => {
  const { writeEpisode, approveStructure } = await import('../factory/lib/writer');
  const o2 = good();
  o2.conflict = 'Abrir o no a quien sabe lo que nadie más sabe.';
  process.env.FACTORY_WRITER_FIXTURE = fixture('w-low', [{ outline: good() }, { outline: o2 }, { script: scriptFor(o2) }]);
  process.env.FACTORY_CRITIC_FIXTURE = fixture('c-low', [structCrit(50), structCrit(55)]);
  const req = { series: TMP, idea: 'Prueba de estructura floja', number: 3, durationTarget: 64 };
  try {
    const r = await writeEpisode(req, () => {});
    assert.equal(r.ok, false);
    assert.equal(r.structure?.approved, false);
    assert.ok(r.errors[0].includes('No se escribió el guion audiovisual'), r.errors.join());
    const again = await writeEpisode(req, () => {});
    assert.equal(again.attempts, 0, 'agotadas las correcciones, no vuelve a pagar por sí sola');
    assert.throws(() => approveStructure(r.structure!.file, ''), /quién/);
    approveStructure(r.structure!.file, 'Persona');
    const ok = await writeEpisode(req, () => {});
    assert.equal(ok.ok, true, ok.errors.join('; '));
    assert.equal(ok.structure?.by, 'Persona');
    assert.equal(json<ScriptDef>(ok.scriptFile!).outline?.conflict, o2.conflict);
  } finally {
    delete process.env.FACTORY_WRITER_FIXTURE;
    delete process.env.FACTORY_CRITIC_FIXTURE;
  }
});

test('corrector: no puede inventar reglas del universo ni romper la estructura aprobada', async () => {
  const { checkDraft } = await import('../factory/lib/writer');
  const base = scriptFor(good());
  base.outline = good();
  base.id = `${TMP}-ep02`;
  fs.mkdirSync(path.join(SDIR, 'scripts'), { recursive: true });
  const file = `series/${TMP}/scripts/corr.script.json`;
  fs.writeFileSync(path.join(ROOT, file), JSON.stringify(base));
  const req = { series: TMP, idea: 'x', revise: file, agent: 'corrector' as const };
  const ok = checkDraft({ script: structuredClone(base) }, req, 2, 64);
  assert.deepEqual(ok.errors.filter((e) => /estructura|orden|regla/.test(e)), []);

  const withRule = good();
  withRule.rules.push({ id: 'r9', text: 'Los espejos devuelven a los muertos a medianoche.', origin: 'episodio' });
  withRule.beats[5].causes = ['b5', 'r9'];
  const bad = checkDraft({ script: structuredClone(base), outline: withRule }, req, 2, 64);
  assert.ok(bad.errors.some((e) => /regla nueva/.test(e)), bad.errors.join('; '));

  const fixedLogic = good();
  fixedLogic.clues.unshift({ id: 'p0', text: 'la cerradura ya estaba abierta', plantedIn: 'b2', paysOffIn: 'b5' });
  fixedLogic.reveals[0].clues = ['p0', 'p1'];
  const good2 = checkDraft({ script: structuredClone(base), outline: fixedLogic }, req, 2, 64);
  assert.deepEqual(good2.errors.filter((e) => /estructura|regla/.test(e)), [], 'corregir la causa con lo que ya existe sí se acepta');
  assert.equal(good2.script.outline?.clues[0].id, 'p0');

  const skipped = structuredClone(base);
  skipped.scenes.find((x) => x.id === 's6')!.story = [];
  assert.ok(checkDraft({ script: skipped }, req, 2, 64).errors.some((e) => /estructura_no_respetada/.test(e)));
});

test('crítico: distingue contradicciones, misterios intencionales, pistas deliberadas y preferencias', async () => {
  const { scoreCritique } = await import('../factory/lib/critic');
  const raw = {
    scores: { logica: { score: 18 }, continuidad: { score: 18 }, originalidad: { score: 13 }, retencion: { score: 13 }, evolucion: { score: 9 }, psicologia: { score: 9 }, dialogos: { score: 4 }, impacto: { score: 4 } },
    findings: [
      { severity: 'blocking', kind: 'preferencia', type: 'otro', scenes: ['s6'], evidence: 's6: la revelación llega 3 s tarde', fix: 'adelantarla' },
      { severity: 'blocking', kind: 'misterio_intencional', type: 'otro', scenes: ['s9'], evidence: 's9: no se explica qué es la otra', fix: 'explicarlo' },
      { severity: 'major', kind: 'pista_deliberada', type: 'otro', scenes: ['s5'], evidence: 's5: la nota no se explica', fix: '—' },
      { severity: 'major', kind: 'debilidad', type: 'logica', scenes: ['s4'], evidence: 's4: motivación débil', fix: 'Añadir que la otra es un fantasma que viaja por los espejos', newRule: true },
    ],
  };
  const r = scoreCritique(raw as any, { deterministic: [], repetition: [] }, 85);
  assert.equal(r.verdict, 'aprobado', `88/100 sin contradicciones reales: ${r.reasons}`);
  assert.deepEqual(r.findings.map((f) => f.severity), ['minor', 'minor', 'minor', 'major']);
  assert.equal(r.discardedFixes?.length, 1, 'la propuesta con regla nueva se descarta');
  assert.match(r.findings[3].fix, /descartada/);
  const contra = scoreCritique({ ...raw, findings: [{ severity: 'blocking', kind: 'contradiccion', type: 'conocimiento', scenes: ['s3'], evidence: 's3: Lucía nombra la nota antes de encontrarla', fix: 'mover' }] } as any, { deterministic: [], repetition: [] }, 85);
  assert.equal(contra.verdict, 'bloqueado', 'una contradicción real bloquea aunque la nota sea alta');
  const legacy = scoreCritique({ ...raw, findings: [{ severity: 'blocking', type: 'identidad', scenes: ['s7'], evidence: 'dos presencias', fix: 'separar' }] } as any, { deterministic: [], repetition: [] }, 85);
  assert.equal(legacy.verdict, 'bloqueado', 'una respuesta sin clasificación conserva el bloqueante');
  assert.equal(scoreCritique(raw as any, { deterministic: [], repetition: [] }, 90).verdict, 'corregir', 'el mínimo no se rebaja');
});

test('panel: la evaluación principal es la de la versión actual (también tras recuperar una versión)', async () => {
  const { critiqueScript, critiqueForContent } = await import('../factory/lib/critic');
  const { archiveScriptVersion, listVersions } = await import('../factory/lib/review');
  const s = scriptFor(good());
  s.outline = good();
  s.id = `${TMP}-ep04`;
  s.number = 4;
  s.workingTitle = 'Versión A';
  fs.mkdirSync(path.join(SDIR, 'scripts'), { recursive: true });
  const file = `series/${TMP}/scripts/ep04.script.json`;
  const put = (x: ScriptDef) => fs.writeFileSync(path.join(ROOT, file), JSON.stringify(x, null, 2));
  const keys = { logica: 20, continuidad: 20, originalidad: 15, retencion: 15, evolucion: 10, psicologia: 10, dialogos: 5, impacto: 5 };
  const crit = (n: number) => ({ scores: Object.fromEntries(Object.entries(keys).map(([k, m]) => [k, { score: (m * n) / 100 }])), findings: [], strengths: [], summary: '' });
  process.env.FACTORY_CRITIC_FIXTURE = fixture('c-current', [crit(70), crit(60)]);
  try {
    put(s);
    await critiqueScript(file);
    const vA = archiveScriptVersion(file, 'A');
    const b = structuredClone(s);
    b.workingTitle = 'Versión B';
    put(b);
    await critiqueScript(file);
    assert.equal(Math.round(critiqueForContent(b)!.total), 60);
    put(s); // se recupera A
    assert.equal(Math.round(critiqueForContent(s)!.total), 70, 'tras recuperar A, la principal es la de A');

    // Evaluación antigua sin huella: se encuentra por la versión archivada con el mismo contenido.
    const dir = path.join(ROOT, 'data', 'criticas', TMP, s.id);
    for (const f of fs.readdirSync(dir).filter((x) => /^[0-9a-f]{16}\.json$/.test(x))) {
      const c = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
      delete c.contentHash;
      fs.writeFileSync(path.join(dir, f), JSON.stringify(c));
    }
    const meta = path.join(ROOT, vA.replace(/\.script\.json$/, '.meta.json'));
    fs.writeFileSync(meta, JSON.stringify({ ...JSON.parse(fs.readFileSync(meta, 'utf8')), critique: { total: 70, verdict: 'corregir', blocking: 0 } }));
    assert.equal(Math.round(critiqueForContent(s, listVersions(file))!.total), 70);
    const c = structuredClone(s);
    c.workingTitle = 'Versión C sin evaluar';
    assert.equal(critiqueForContent(c, listVersions(file)), null, 'una versión nueva aparece «sin evaluar»');
  } finally {
    delete process.env.FACTORY_CRITIC_FIXTURE;
  }
});

test('3:17 (regresión): el piloto sin estructura sigue igual; la estructura solo aplica a guiones nuevos', async () => {
  const { freeChecks, buildCriticContext } = await import('../factory/lib/critic');
  const p = pilot();
  assert.equal(p.outline, undefined);
  const f = codes(freeChecks(p).findings);
  for (const k of ['estructura_no_respetada', 'causa_posterior', 'orden_alterado']) assert.ok(!f.includes(k));
  assert.ok(!buildCriticContext(p).user.includes('ESTRUCTURA APROBADA'));
  const withOutline = scriptFor(good(), 'tres-diecisiete');
  withOutline.outline = good();
  assert.ok(buildCriticContext(withOutline).user.includes('Misterios abiertos A PROPÓSITO'), 'el crítico recibe los misterios intencionales');
});
