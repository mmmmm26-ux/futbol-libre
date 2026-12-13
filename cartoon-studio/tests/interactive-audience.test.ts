import './helpers/archivo-aislado';
/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Modalidades narrativas y series interactivas, sin red ni créditos.
 *
 * Basado en las pruebas del parche propuesto por el usuario y ampliado:
 * - compuerta pura (publicación, encuesta real con recuento por plataforma, empate, sin votos, editorial);
 * - 3:17 REAL: no puede generar el capítulo 2 sin la decisión real del 1, ni el 3 sin la del 2 (antes de pagar);
 * - recorrido completo en una serie interactiva TEMPORAL (publicación simulada en la base de datos local,
 *   encuesta, empate, reapertura, borrador anterior al voto invalidado). Todo se borra al terminar.
 * - antología y video independiente.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { ROOT } from '../pipeline/lib/project';
import { readLedger } from '../pipeline/lib/ledger';
import { evaluateAudienceGate, interactiveChoiceProblems } from '../factory/lib/interactive';
import type { EpisodeEntry } from '../factory/lib/memory';
import type { EpisodeMemory, PollCount } from '../factory/lib/continuity';
import type { ScriptDef } from '../factory/lib/script';
import type { StoryOutline } from '../factory/lib/outline';
import type { SeriesDef } from '../src/engine/types';

process.env.FACTORY_OFFLINE = '1';
const json = <T>(f: string): T => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')) as T;
const TMP = `zz-int-${process.pid}`;
const ANT = `zz-ant-${process.pid}`;
const SDIR = path.join(ROOT, 'series', TMP);
const ADIR = path.join(ROOT, 'series', ANT);
const OUT = path.join(ROOT, 'out', `int-${process.pid}`);
const PROD1 = `${TMP}-ep01`;
const pilot = () => json<ScriptDef>('series/tres-diecisiete/scripts/ep01-la-mirilla.script.json');
let ledger0 = 0;

// ---------------------------------------------------------------------------
// 1. Compuerta pura (datos simulados)
const episode: EpisodeEntry = { id: 'test-ep01', number: 1, title: 'Piloto', status: 'published', logline: 'Misterio' };
const entry: EpisodeMemory = { id: episode.id, number: 1, title: 'Piloto', logline: '', hook: '', reveal: '', resolution: '', characters: [], sets: [], speakers: [], decision: { question: '¿Qué haces?', options: [{ key: 'A', label: 'Salir' }, { key: 'B', label: 'Quedarse' }] } };
const count = (platform: string, A: number, B: number): PollCount => ({ platform, A, B, source: `https://example.invalid/${platform}`, by: 'Prueba', at: '2026-12-13T00:00:00Z' });
const realVote = { winner: 'A', source: 'publico' as const, tally: 'instagram: A 15 / B 4', counts: [count('instagram', 15, 4), count('facebook', 3, 5)] };

test('compuerta: primer episodio sin voto previo', () => assert.equal(evaluateAudienceGate(1, [], []).ready, true));
test('compuerta: aprobado o renderizado no equivale a publicado', () => assert.equal(evaluateAudienceGate(2, [{ ...episode, status: 'approved' }], [entry]).code, 'ESPERA_PUBLICACION'));
test('compuerta: publicado sin votación bloquea', () => assert.equal(evaluateAudienceGate(2, [episode], [entry]).code, 'ESPERA_VOTOS'));
test('compuerta: una decisión editorial no sustituye la encuesta', () => assert.equal(evaluateAudienceGate(2, [episode], [{ ...entry, vote: { ...realVote, source: 'editorial' } }]).code, 'VOTO_EDITORIAL'));
test('compuerta: voto sin recuento por plataforma no habilita la continuación', () => assert.equal(evaluateAudienceGate(2, [episode], [{ ...entry, vote: { winner: 'A', source: 'publico', tally: 'muchos votos' } }]).code, 'ESPERA_VOTOS'));
test('compuerta: empate y cero votos mantienen la producción detenida', () => {
  assert.equal(evaluateAudienceGate(2, [episode], [{ ...entry, vote: { ...realVote, counts: [count('instagram', 7, 5), count('facebook', 0, 2)] } }]).code, 'EMPATE');
  assert.equal(evaluateAudienceGate(2, [episode], [{ ...entry, vote: { ...realVote, counts: [count('instagram', 0, 0)] } }]).code, 'SIN_VOTOS');
});
test('compuerta: el ganador registrado debe coincidir con el recuento', () => assert.equal(evaluateAudienceGate(2, [episode], [{ ...entry, vote: { ...realVote, winner: 'B' } }]).ready, false));
test('compuerta: el resultado real permite exactamente el capítulo siguiente', () => {
  const c = [{ ...entry, vote: realVote }];
  const g = evaluateAudienceGate(2, [episode], c);
  assert.equal(g.ready, true);
  assert.match(g.instruction, /Salir/);
  assert.match(g.instruction, /18–9/);
  assert.equal(evaluateAudienceGate(3, [episode], c).code, 'ESPERA_PUBLICACION');
});
test('compuerta: cambiar el ganador cambia la huella (invalida borradores anteriores)', () => {
  const a = evaluateAudienceGate(2, [episode], [{ ...entry, vote: realVote }]);
  const b = evaluateAudienceGate(2, [episode], [{ ...entry, vote: { ...realVote, winner: 'B', counts: [count('instagram', 4, 15)] } }]);
  assert.ok(a.basis && b.basis);
  assert.notEqual(a.basis, b.basis);
});
test('decisión interactiva: A y B distintas y con consecuencias', () => {
  assert.ok(interactiveChoiceProblems([{ key: 'A', label: 'Ir', consequence: 'Pierde la llave' }, { key: 'B', label: 'No ir', consequence: 'Pierde la llave' }]).length);
  assert.ok(interactiveChoiceProblems([{ key: 'A', label: 'Ir' }, { key: 'B', label: 'No ir' }]).some((e) => /consecuencia/.test(e)));
  assert.equal(interactiveChoiceProblems([{ key: 'A', label: 'Salir', consequence: 'Pierde la llave' }, { key: 'B', label: 'Quedarse', consequence: 'Conserva la llave pero no encuentra al vecino' }]).length, 0);
});

// ---------------------------------------------------------------------------
// Serie temporal y limpieza

const outlineEp2 = (): StoryOutline => ({
  premise: 'Lucía abrió la puerta y ahora la otra vive con ella; quiere recuperar su lugar.',
  conflict: 'Demostrar quién es la verdadera Lucía antes de que la otra la sustituya.',
  characters: [{ id: 'lucia', motivation: 'recuperar su casa y su nombre' }, { id: 'otra', motivation: 'quedarse con la vida de Lucía' }],
  rules: [],
  beats: [
    { id: 'b1', event: 'La otra entra al apartamento porque Lucía abrió la puerta.', who: ['otra'] },
    { id: 'b2', event: 'La otra se sienta en la cocina como si siempre hubiera vivido allí.', who: ['otra'], causes: ['b1'] },
    { id: 'b3', event: 'Lucía nota que la otra no tiene la cicatriz de su mano.', who: ['lucia'], causes: ['b2'] },
    { id: 'b4', event: 'Lucía esconde las llaves para que la otra no pueda salir ni entrar.', who: ['lucia'], causes: ['b3'] },
    { id: 'b5', event: 'La otra golpea desde el dormitorio con la voz de Lucía.', who: ['otra'], causes: ['b4'] },
  ],
  clues: [], reveals: [], knowledge: [],
  decision: { question: '¿Qué hace Lucía?', options: [{ key: 'A', label: 'Enseñar la cicatriz', consequence: 'la otra copia la cicatriz y desde entonces nadie puede distinguirlas' }, { key: 'B', label: 'Huir con las llaves', consequence: 'Lucía duerme en la escalera y la otra se queda sola dentro del apartamento' }] },
  resolution: { text: 'Lucía debe elegir cómo demostrar quién es.', causes: ['b5'] },
});
function scriptEp2(): ScriptDef {
  const s = pilot();
  s.series = TMP;
  s.id = `${TMP}-ep02`;
  s.number = 2;
  s.workingTitle = 'Esta vez, dentro';
  const map: Record<string, string[]> = { s1: ['b1'], s2: ['b2'], s3: ['b3'], s5: ['b4'], s7: ['b5'] };
  for (const sc of s.scenes) if (map[sc.id]) sc.story = map[sc.id];
  delete s.decisionConsequences;
  return s;
}
function fixture(name: string, answers: unknown[]) {
  fs.mkdirSync(OUT, { recursive: true });
  const f = path.join(OUT, `${name}.json`);
  fs.writeFileSync(f, JSON.stringify(answers.map((a) => JSON.stringify(a))));
  return f;
}

before(async () => {
  ledger0 = readLedger().length;
  const base = json<SeriesDef>('series/tres-diecisiete/series.json');
  fs.mkdirSync(path.join(SDIR, 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(SDIR, 'series.json'), JSON.stringify({ ...base, id: TMP, narrativeMode: 'interactiva' }, null, 2));
  fs.copyFileSync(path.join(ROOT, 'series/tres-diecisiete/biblia.md'), path.join(SDIR, 'biblia.md'));
  const ep1 = pilot();
  ep1.series = TMP;
  ep1.id = PROD1;
  ep1.decisionConsequences = [
    { key: 'A', consequence: 'la otra entra al apartamento y vive con Lucía' },
    { key: 'B', consequence: 'Lucía encuentra el dormitorio vacío y un mensaje en el espejo' },
  ];
  fs.writeFileSync(path.join(SDIR, 'scripts', 'ep01.script.json'), JSON.stringify(ep1, null, 2));
  fs.mkdirSync(path.join(ADIR, 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(ADIR, 'series.json'), JSON.stringify({ ...base, id: ANT, narrativeMode: 'antologia' }, null, 2));
  fs.copyFileSync(path.join(ROOT, 'series/tres-diecisiete/biblia.md'), path.join(ADIR, 'biblia.md'));
});

after(async () => {
  for (const k of ['FACTORY_WRITER_FIXTURE', 'FACTORY_CRITIC_FIXTURE', 'FACTORY_CORRECTOR_FIXTURE']) delete process.env[k];
  const { run } = await import('../factory/lib/db');
  run('DELETE FROM publications WHERE production = ?', PROD1);
  for (const d of [SDIR, ADIR, OUT, path.join(ROOT, 'productions', PROD1), path.join(ROOT, 'data', 'estructuras', TMP), path.join(ROOT, 'data', 'criticas', TMP), path.join(ROOT, 'data', 'estructuras', ANT)]) fs.rmSync(d, { recursive: true, force: true });
  assert.equal(readLedger().length, ledger0, 'ninguna llamada de pago');
});

// ---------------------------------------------------------------------------
// 2. 3:17 real

test('3:17: no puede generar el capítulo 2 sin la decisión real del 1, ni el 3 sin la del 2 (antes de pagar)', async () => {
  const { writeEpisode } = await import('../factory/lib/writer');
  const { narrativeModeOf } = await import('../factory/lib/narrative-mode');
  const { audienceGate } = await import('../factory/lib/interactive');
  assert.equal(narrativeModeOf('tres-diecisiete'), 'interactiva', 'el canal «el-publico-decide» la hace interactiva');
  const structures = path.join(ROOT, 'data', 'estructuras', 'tres-diecisiete');
  const before = fs.existsSync(structures) ? fs.readdirSync(structures).length : 0;
  for (const n of [2, 3]) {
    // Sin fixture y sin presupuesto: si la compuerta no parara antes, fallaría por presupuesto, no por la audiencia.
    await assert.rejects(() => writeEpisode({ series: 'tres-diecisiete', idea: 'Lucía vuelve a mirar por la mirilla', number: n }, () => {}), /ESPERA_PUBLICACION|ESPERA_VOTOS|VOTO_EDITORIAL|EMPATE|SIN_VOTOS/);
    assert.equal(audienceGate('tres-diecisiete', n).ready, false);
  }
  // Ni siquiera con respuestas grabadas (que se saltan el presupuesto) se escribe nada.
  process.env.FACTORY_WRITER_FIXTURE = fixture('w-317', [{ outline: outlineEp2() }]);
  try {
    await assert.rejects(() => writeEpisode({ series: 'tres-diecisiete', idea: 'Lucía vuelve a mirar por la mirilla', number: 2 }, () => {}), /ESPERA_/);
  } finally {
    delete process.env.FACTORY_WRITER_FIXTURE;
  }
  assert.equal(fs.existsSync(structures) ? fs.readdirSync(structures).length : 0, before, 'no se generó ninguna estructura');
});

test('3:17: el director fija el universo, no acontecimientos que dependan de votos futuros', async () => {
  const { checkSeasonPlan, normalizePlan, episodeDirectives } = await import('../factory/lib/director');
  const plan = normalizePlan({
    title: 'T1', logline: 'x', centralConflict: 'La otra quiere ocupar el lugar de Lucía.', rules: ['A las 3:17 lo que llama imita a quien vive dentro.'], hiddenTruths: ['La otra es lo que queda de la inquilina anterior.'],
    mysteries: [{ id: 'm1', question: '¿Qué es la otra?', clueEpisodes: [2], revealIn: 3 }],
    episodes: [{ number: 2, title: 'Dentro', purpose: 'La otra vive con Lucía', newInformation: ['cicatriz'] }, { number: 3, title: 'Revelación', purpose: 'Se revela qué es', newInformation: ['inquilina'] }],
  }, 'tres-diecisiete', 9, 'manual');
  const codes = checkSeasonPlan(plan).filter((f) => f.severity === 'blocking').map((f) => f.code);
  assert.ok(codes.includes('evento_dependiente_de_voto'), codes.join());
  assert.ok(codes.includes('revelacion_predeterminada'), codes.join());
  const universe = normalizePlan({ ...plan, episodes: [], mysteries: [{ id: 'm1', question: '¿Qué es la otra?', clueEpisodes: [], revealIn: null }] } as any, 'tres-diecisiete', 9, 'manual');
  assert.deepEqual(checkSeasonPlan(universe).filter((f) => f.severity === 'blocking'), [], 'un plan del universo (reglas, verdades ocultas, misterios abiertos) sí es válido');
  assert.match(episodeDirectives('tres-diecisiete', 2).text, /MODO INTERACTIVO REAL/);
});

// ---------------------------------------------------------------------------
// 3. Recorrido completo en una serie interactiva temporal

test('serie interactiva: publicar → encuesta (empate detiene) → resultado real → capítulo 2 → el 3 espera', async () => {
  const { recordPollCount, closePoll, reopenPoll, interactiveStatus, audienceGate, audienceBasisProblem, memoryForEpisode } = await import('../factory/lib/interactive');
  const { recordVote } = await import('../factory/lib/continuity');
  const { writeEpisode } = await import('../factory/lib/writer');
  const { critiqueScript } = await import('../factory/lib/critic');
  const { buildMemory } = await import('../factory/lib/memory');
  const { run } = await import('../factory/lib/db');
  const poll = (platform: string, A: number, B: number) => recordPollCount(TMP, PROD1, { platform, A, B, source: `https://example.invalid/${platform}/encuesta`, by: 'Prueba' });

  assert.equal(interactiveStatus(TMP)!.nextNumber, 1);
  assert.throws(() => poll('instagram', 3, 1), /ESPERA_PUBLICACION/, 'no se cuentan votos de un capítulo sin publicar');

  // Publicación real simulada: producción aprobada y URL registrada en la base de datos local.
  const pdir = path.join(ROOT, 'productions', PROD1);
  fs.mkdirSync(pdir, { recursive: true });
  fs.writeFileSync(path.join(pdir, 'state.json'), JSON.stringify({ id: PROD1, status: 'published', brief: { series: TMP }, files: { script: `series/${TMP}/scripts/ep01.script.json` }, approvals: { publicacion: { by: 'Prueba', at: '2026-12-13T00:00:00Z' } } }));
  run('INSERT INTO publications (id, production, platform, status, mode, url, published_at, created_at) VALUES (?,?,?,?,?,?,?,?)', `${PROD1}:instagram`, PROD1, 'instagram', 'published', 'manual', 'https://example.invalid/p/1', '2026-12-13T00:00:00Z', '2026-12-13T00:00:00Z');
  assert.equal(buildMemory(TMP).episodes.find((e) => e.id === PROD1)?.status, 'published');

  let st = interactiveStatus(TMP)!;
  assert.equal(st.state, 'esperando_votos');
  assert.equal(st.nextNumber, 2);
  await assert.rejects(() => writeEpisode({ series: TMP, idea: 'La otra ya vive dentro', number: 2 }, () => {}), /ESPERA_VOTOS/);
  assert.throws(() => recordVote(TMP, { episode: PROD1, winner: 'A', source: 'editorial', note: 'decido yo', by: 'Prueba' }), /no sustituye/);
  assert.throws(() => recordVote(TMP, { episode: PROD1, winner: 'A', source: 'publico', tally: 'A ganó', by: 'Prueba' }), /recuento por plataforma/);

  // Empate: queda detenido y no se registra ningún voto.
  poll('instagram', 10, 8);
  poll('facebook', 2, 4);
  const tie = closePoll(TMP, PROD1, 'Prueba');
  assert.equal(tie.result, 'empate');
  assert.equal(tie.vote, null);
  st = interactiveStatus(TMP)!;
  assert.equal(st.state, 'empate');
  assert.equal(audienceGate(TMP, 2).ready, false);

  // Se corrige el recuento (reabrir con motivo) y gana A.
  assert.throws(() => reopenPoll(TMP, PROD1, 'Prueba', ''), /motivo/);
  reopenPoll(TMP, PROD1, 'Prueba', 'faltaban los votos de TikTok');
  poll('tiktok', 5, 1);
  const win = closePoll(TMP, PROD1, 'Prueba');
  assert.equal(win.result, 'ganador');
  assert.equal(win.vote?.winner, 'A');
  st = interactiveStatus(TMP)!;
  assert.equal(st.state, 'listo');
  assert.match(st.detail, /ganó A/);

  // La consecuencia de la opción ganadora entra en la memoria; la de la perdedora, no.
  const mem = memoryForEpisode(TMP, 2);
  const dec = mem.timeline.find((t) => t.id === `${PROD1}:decision`);
  assert.ok(dec && dec.status === 'canon' && /vive con Lucía/.test(dec.text), JSON.stringify(dec));
  assert.ok(!mem.timeline.some((t) => /mensaje en el espejo/.test(t.text)), 'la rama no elegida no es memoria');

  // Capítulo 2 con respuestas grabadas: lleva la huella del resultado real.
  process.env.FACTORY_WRITER_FIXTURE = fixture('w-ep2', [{ outline: outlineEp2() }, { script: scriptEp2() }]);
  let file = '';
  try {
    const r = await writeEpisode({ series: TMP, idea: 'La otra ya vive dentro del apartamento', number: 2, allowRepeat: true }, () => {});
    assert.equal(r.ok, true, r.errors.join('; '));
    file = r.scriptFile!;
    const s2 = json<ScriptDef>(file);
    assert.equal(s2.audienceBasis, audienceGate(TMP, 2).basis);
    assert.equal(audienceBasisProblem(TMP, 2, s2.audienceBasis), null);
    assert.deepEqual(s2.decisionConsequences?.map((c) => c.key), ['A', 'B']);
    // Un capítulo a la vez: el 2 ya existe; el 3 espera su publicación y su encuesta.
    await assert.rejects(() => writeEpisode({ series: TMP, idea: 'Otra idea para el capítulo 2', number: 2, allowRepeat: true }, () => {}), /ya existe/);
    await assert.rejects(() => writeEpisode({ series: TMP, idea: 'Capítulo 3', number: 3, allowRepeat: true }, () => {}), /ESPERA_PUBLICACION/);
    assert.equal(interactiveStatus(TMP)!.state, 'en_produccion');
  } finally {
    delete process.env.FACTORY_WRITER_FIXTURE;
  }

  // El resultado cambia (recuento corregido: gana B): el capítulo 2 queda invalidado, sin pagar crítico ni corrector.
  reopenPoll(TMP, PROD1, 'Prueba', 'error al copiar el recuento de Instagram');
  poll('instagram', 1, 20);
  closePoll(TMP, PROD1, 'Prueba');
  const s2 = json<ScriptDef>(file);
  assert.match(audienceBasisProblem(TMP, 2, s2.audienceBasis) ?? '', /BORRADOR_ANTERIOR_AL_VOTO/);
  assert.equal(interactiveStatus(TMP)!.state, 'borrador_invalidado');
  process.env.FACTORY_CRITIC_FIXTURE = fixture('c-stale', [{ scores: {}, findings: [] }]);
  process.env.FACTORY_CORRECTOR_FIXTURE = fixture('k-stale', [{ script: scriptEp2() }]);
  try {
    await assert.rejects(() => critiqueScript(file), /BORRADOR_ANTERIOR_AL_VOTO/);
    await assert.rejects(() => writeEpisode({ series: TMP, idea: '', revise: file, agent: 'corrector' }, () => {}), /BORRADOR_ANTERIOR_AL_VOTO/);
  } finally {
    delete process.env.FACTORY_CRITIC_FIXTURE;
    delete process.env.FACTORY_CORRECTOR_FIXTURE;
  }
});

// ---------------------------------------------------------------------------
// 4. Antología, video independiente y cambio de modalidad

test('antología: sin hechos ni reglas de otros episodios; video independiente: sin temporadas ni promesas de continuación', async () => {
  const { memoryForEpisode } = await import('../factory/lib/interactive');
  const { modeForPrompt, setNarrativeMode, narrativeModeInfo } = await import('../factory/lib/narrative-mode');
  const { checkOutline } = await import('../factory/lib/outline');
  const { checkDraft } = await import('../factory/lib/writer');
  const { checkSeasonPlan, normalizePlan } = await import('../factory/lib/director');

  const mem = memoryForEpisode(ANT, 3);
  assert.equal(mem.episodes.length + mem.rules.length + mem.timeline.length + mem.decisions.length, 0);
  assert.match(modeForPrompt(ANT), /ANTOLOGÍA/);
  // Una regla «de la serie» no vale como causa en una antología.
  const o = outlineEp2();
  o.beats[0].causes = ['r_serie'];
  assert.ok(checkOutline(o, { series: ANT }).some((f) => f.code === 'causa_inexistente'));

  // Prometer un próximo capítulo en una antología es un error del borrador.
  const s = scriptEp2();
  s.series = ANT;
  s.id = `${ANT}-ep01`;
  s.number = 1;
  delete s.outline;
  for (const sc of s.scenes) delete sc.story;
  s.scenes[s.scenes.length - 1].lines[0].text = 'Vos decidís qué pasa en el próximo capítulo.';
  assert.ok(checkDraft({ script: s }, { series: ANT, idea: 'x' }, 1, 64).errors.some((e) => /próximo capítulo/.test(e)));

  const before = fs.readFileSync(path.join(ADIR, 'series.json'), 'utf8');
  assert.throws(() => setNarrativeMode(ANT, 'telenovela', 'Prueba'), /desconocida/);
  assert.throws(() => setNarrativeMode(ANT, 'independiente', ''), /quién/);
  setNarrativeMode(ANT, 'independiente', 'Prueba');
  const after = JSON.parse(fs.readFileSync(path.join(ADIR, 'series.json'), 'utf8'));
  const { narrativeMode: _m, narrativeModeSetBy: _b, narrativeModeSetAt: _a, ...rest } = after;
  const { narrativeMode: _m0, ...rest0 } = JSON.parse(before);
  assert.deepEqual(rest, rest0, 'solo cambian los campos de la modalidad');
  assert.equal(narrativeModeInfo(ANT).setBy, 'Prueba');
  const plan = normalizePlan({ title: 't', logline: 'l', centralConflict: 'c', episodes: [{ number: 1, title: 'x', purpose: 'p', newInformation: ['n'] }] }, ANT, 1, 'manual');
  assert.ok(checkSeasonPlan(plan).some((f) => f.code === 'plan_en_video_independiente'));
});

test('modalidad por defecto: las series existentes no cambian de comportamiento', async () => {
  const { narrativeModeInfo } = await import('../factory/lib/narrative-mode');
  assert.equal(narrativeModeInfo('voz-tumba').mode, 'lineal');
  assert.equal(narrativeModeInfo('dona-tere').mode, 'lineal');
  assert.equal(narrativeModeInfo('tres-diecisiete').origin, 'canal', 'series.json de 3:17 no se modificó');
});
