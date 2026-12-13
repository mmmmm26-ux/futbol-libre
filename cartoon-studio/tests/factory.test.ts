import './helpers/archivo-aislado';
/**
 * Pruebas de la fábrica sin red ni créditos: `npm test`.
 * Cubren el compilador de guiones, el validador, propuestas, canales, CSV de métricas
 * y que los episodios producidos sigan válidos y con su audio en caché.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { compileScript, checkScriptEditorial, type ScriptDef } from '../factory/lib/script';
import { validateEpisode } from '../factory/lib/validate';
import { checkProposal, type Proposal } from '../factory/lib/proposal';
import { checkChannel, loadChannels } from '../factory/lib/channels';
import { parseCsv } from '../factory/lib/analytics';
import { estimateEpisode } from '../factory/commands';
import { loadProject, ROOT } from '../pipeline/lib/project';
import type { SeriesDef } from '../src/engine/types';

process.env.FACTORY_OFFLINE = '1';
const json = <T>(f: string): T => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')) as T;

test('el guion de prueba compila y valida sin errores', () => {
  const script = json<ScriptDef>('tests/fixtures/mini.script.json');
  const series = json<SeriesDef>('series/voz-tumba/series.json');
  const r = compileScript(script, series);
  const rep = validateEpisode(series, r.episode, null);
  assert.equal(rep.ok, true, JSON.stringify(rep.issues.filter((i) => i.severity === 'error')));
  assert.deepEqual(checkScriptEditorial(script), []);
});

test('el compilador detecta referencias inexistentes', () => {
  const script = json<ScriptDef>('tests/fixtures/mini.script.json');
  const series = json<SeriesDef>('series/voz-tumba/series.json');
  script.scenes[0].shots.push({ framing: 'set', subject: 'no-existe' });
  script.scenes[0].blocking = { fantasma: { mark: 'tumba' } };
  const r = compileScript(script, series);
  assert.ok(r.warnings.some((w) => w.includes('no-existe')));
  assert.ok(r.warnings.some((w) => w.includes('fantasma')));
});

test('el validador rechaza un personaje o set que no existe', () => {
  const script = json<ScriptDef>('tests/fixtures/mini.script.json');
  const series = json<SeriesDef>('series/voz-tumba/series.json');
  const ep = compileScript(script, series).episode;
  ep.sets[0].type = 'set_inexistente';
  const rep = validateEpisode(series, ep, null);
  assert.equal(rep.ok, false);
});

test('"actor@marca" encuadra al actor en la marca indicada', () => {
  const script = json<ScriptDef>('series/tres-diecisiete/scripts/ep01-la-mirilla.script.json');
  const series = json<SeriesDef>('series/tres-diecisiete/series.json');
  const r = compileScript(script, series);
  assert.deepEqual(r.warnings, []);
  const s6 = r.episode.scenes.find((s) => s.id === 's6')!;
  const close = s6.shots[2].camera[0] as { x: number };
  // la marca "refri" está en x=2080; el encuadre debe centrarse cerca de ahí, no en "centro" (1100)
  assert.ok(Math.abs(close.x - 2080) < 200, `x=${close.x}`);
});

test('los tres episodios producidos siguen siendo válidos', () => {
  for (const f of [
    'series/voz-tumba/episodes/ep01-la-voz-debajo-de-la-tumba.json',
    'series/dona-tere/episodes/ep01-dos-de-queso.json',
    'series/tres-diecisiete/episodes/tres-diecisiete-ep01.json',
  ]) {
    const p = loadProject(f);
    const rep = validateEpisode(p.series, p.episode, null);
    assert.equal(rep.ok, true, `${f}: ${JSON.stringify(rep.issues.filter((i) => i.severity === 'error'))}`);
  }
});

test('los episodios entregados no gastan créditos al re-renderizar (caché)', () => {
  for (const f of ['series/voz-tumba/episodes/ep01-la-voz-debajo-de-la-tumba.json', 'series/dona-tere/episodes/ep01-dos-de-queso.json']) {
    const e = estimateEpisode(f);
    assert.equal(e.pendingCredits, 0, `${f} costaría ${e.pendingCredits} créditos`);
  }
});

test('la propuesta exige campos y fuentes según el tipo', () => {
  const ok = json<Proposal>('series/tres-diecisiete/proposals/ep01-la-mirilla.json');
  assert.equal(checkProposal(ok).ok, true);
  const bad = { ...ok, contentType: 'hecho_historico', sources: [] } as Proposal;
  assert.equal(checkProposal(bad).ok, false);
});

test('los canales son válidos y no guardan secretos', () => {
  const chans = loadChannels();
  assert.ok(chans.length >= 8);
  for (const c of chans) {
    assert.deepEqual(checkChannel(c), [], c.id);
    const raw = fs.readFileSync(path.join(ROOT, 'config/channels', `${c.id}.json`), 'utf8');
    assert.doesNotMatch(raw, /sk_[A-Za-z0-9]{10,}|EAA[A-Za-z0-9]{20,}|ya29\./, `${c.id} parece contener un token`);
  }
});

test('parseCsv maneja comillas, comas y saltos de línea', () => {
  const rows = parseCsv('fecha,título,vistas\n2026-12-01,"Hola, mundo",120\n2026-12-02,"línea\nnueva",7\n');
  assert.equal(rows.length, 2);
  assert.equal(rows[0]['título'], 'Hola, mundo');
  assert.equal(rows[1]['título'], 'línea\nnueva');
  assert.equal(rows[1].vistas, '7');
});

test('los subtítulos SRT/VTT salen del timeline real, en orden y sin solaparse', async () => {
  const { buildCues, toSrt, toVtt } = await import('../factory/lib/subtitles');
  const tl = json<{ lines: Parameters<typeof buildCues>[0]['lines'] }>('public/generated/tres-diecisiete-ep01/timeline.json');
  const cues = buildCues(tl);
  assert.ok(cues.length >= tl.lines.length);
  for (let i = 0; i < cues.length; i++) {
    assert.ok(cues[i].end > cues[i].start, `bloque ${i} con duración nula`);
    assert.ok(cues[i].text.length <= 42, `bloque ${i} demasiado largo: ${cues[i].text}`);
    if (i) assert.ok(cues[i].start >= cues[i - 1].end, `bloque ${i} se solapa`);
  }
  assert.match(toSrt(cues), /^1\n00:00:00,\d{3} --> 00:00:0\d,\d{3}\n/);
  assert.ok(toVtt(cues, { narrador: 'Narradora' }).startsWith('WEBVTT\n\n'));
});

test('guionista: valida borradores y corrige con el bucle de reparación (sin red)', async () => {
  const { parseDraft, checkDraft, writeEpisode } = await import('../factory/lib/writer');
  const pilot = json<ScriptDef>('series/tres-diecisiete/scripts/ep01-la-mirilla.script.json');
  // 1) parseo tolerante a texto alrededor del JSON
  assert.equal(parseDraft('```json\n{"script":{"id":"x"}}\n```').script.id, 'x');
  // 2) el guion del piloto pasa como borrador válido (3:17 es interactiva: cada opción necesita su consecuencia)
  const withCons = structuredClone(pilot);
  withCons.decisionConsequences = [{ key: 'A', consequence: 'la otra entra al apartamento' }, { key: 'B', consequence: 'Lucía encuentra el dormitorio vacío' }];
  const ok = checkDraft({ script: withCons }, { series: 'tres-diecisiete', idea: 'x' }, 1, pilot.targetDuration);
  assert.deepEqual(ok.errors, []);
  // 3) voces fuera del repertorio y personajes inexistentes se rechazan
  const bad = structuredClone(pilot);
  bad.actors[0].character = 'no_existe';
  const r = checkDraft({ script: bad, newCast: { vecino: { name: 'Vecino', voice: 'voz_inventada' } } }, { series: 'tres-diecisiete', idea: 'x' }, 1, pilot.targetDuration);
  assert.ok(r.errors.some((e) => e.includes('voz_inventada')));
  // 4) extremo a extremo con respuestas simuladas en una serie temporal
  const tmp = `zz-prueba-${process.pid}`;
  const dir = path.join(ROOT, 'series', tmp);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'series.json'), JSON.stringify({ ...json<SeriesDef>('series/tres-diecisiete/series.json'), id: tmp }));
  const s2 = { ...structuredClone(pilot), series: tmp };
  const vecino = { id: `vecino_${process.pid}`, name: 'Vecino', description: 'Vecino del piso de abajo.', look: { skin: '#b5835f', skinShade: '#86593d', hair: '#bdb6aa', hairShade: '#8d877d', hairStyle: 'short', top: '#7a3b2e', topShade: '#552820', topStyle: 'shirt', pants: '#3d4250', pantsShade: '#2a2e38', shoes: 'sneakers', shoeColor: '#2b2b2b', iris: '#3b2a1e', lip: '#8a4a40', lashes: false, age: 0.7 } };
  const fixture = path.join(ROOT, 'out', `writer-fixture-${process.pid}.json`);
  fs.mkdirSync(path.dirname(fixture), { recursive: true });
  // Primero la estructura narrativa (etapa 1) y después el guion audiovisual que la respeta (etapa 2).
  const outline = {
    premise: 'Lucía quiere dormir; algo con su cara quiere entrar.',
    conflict: 'Abrir o no a quien tiene su cara.',
    characters: [{ id: 'lucia', motivation: 'proteger su casa' }, { id: 'otra', motivation: 'entrar' }],
    rules: [],
    beats: [
      { id: 'b1', event: 'Tocan la puerta a las 3:17.', who: ['lucia'] },
      { id: 'b2', event: 'Lucía ve su propia cara por la mirilla.', who: ['lucia'], causes: ['b1'] },
      { id: 'b3', event: 'Suenan golpes desde el dormitorio.', who: ['otra'], causes: ['b2'] },
    ],
    clues: [], reveals: [], knowledge: [],
    decision: { question: '¿Qué hace Lucía?', options: [{ key: 'A', label: 'Abrir', consequence: 'la otra entra al apartamento' }, { key: 'B', label: 'Ir al dormitorio', consequence: 'Lucía encuentra el cuarto vacío y un espejo escrito' }] },
    resolution: { text: 'Lucía debe elegir.', causes: ['b3'] },
  };
  const story: Record<string, string[]> = { s1: ['b1'], s2: ['b2'], s7: ['b3'] };
  for (const sc of s2.scenes) if (story[sc.id]) (sc as { story?: string[] }).story = story[sc.id];
  delete (s2 as { decisionConsequences?: unknown }).decisionConsequences;
  fs.writeFileSync(fixture, JSON.stringify([JSON.stringify({ outline }), 'esto no es json', JSON.stringify({ script: s2, newCharacters: [vecino] })]));
  process.env.FACTORY_WRITER_FIXTURE = fixture;
  try {
    const res = await writeEpisode({ series: tmp, idea: 'prueba', durationTarget: pilot.targetDuration }, () => {});
    assert.equal(res.ok, true, res.errors.join('; '));
    assert.equal(res.attempts, 3, 'estructura + un borrador inválido + el reparado');
    assert.equal(res.structure?.approved, true);
    assert.ok(fs.existsSync(path.join(ROOT, res.scriptFile!)));
    assert.ok(fs.existsSync(path.join(dir, 'continuidad.json')));
    assert.equal(json<{ id: string }[]>(`series/${tmp}/characters.json`)[0].id, vecino.id);
  } finally {
    delete process.env.FACTORY_WRITER_FIXTURE;
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(path.join(ROOT, 'data', 'estructuras', tmp), { recursive: true, force: true });
    fs.rmSync(fixture, { force: true });
    const { syncCharacters } = await import('../factory/lib/characters');
    syncCharacters();
  }
});

test('lotes: el calendario por defecto es válido, no autoriza gasto y reparte el cupo por series', async () => {
  const { loadSchedule, checkSchedule, planBatch } = await import('../factory/lib/batch');
  const s = loadSchedule();
  assert.deepEqual(checkSchedule(s), []);
  assert.equal(s.enabled, false);
  assert.equal(s.budget.maxCreditsPerEpisode, 0);
  assert.equal(s.budget.maxCreditsPerDay, 0);
  assert.equal(s.budget.maxCreditsPerMonth, 0);
  assert.ok(checkSchedule({ ...s, budget: { maxCreditsPerEpisode: 500, maxCreditsPerDay: 0, maxCreditsPerMonth: 0, setBy: null } }).some((e) => e.includes('setBy')));
  assert.ok(checkSchedule({ ...s, perDay: 4 as 3 }).some((e) => e.includes('perDay')));
  const w = (await import('../config/writer.json', { with: { type: 'json' } })).default as { maxUsdPerDay: number; maxUsdPerMonth: number; model: string };
  assert.equal(w.maxUsdPerDay, 0, 'el guionista no debe tener presupuesto sin autorización');
  assert.equal(w.maxUsdPerMonth, 0, 'ni presupuesto mensual');
  assert.equal(w.model, 'claude-sonnet-5-5', 'modelo predeterminado del guionista');
  // planBatch no falla sin cola y respeta el tamaño pedido
  assert.ok(planBatch(5, s).length <= 5);
});
