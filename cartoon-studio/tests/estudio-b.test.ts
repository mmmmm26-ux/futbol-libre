import './helpers/archivo-aislado';
/**
 * Estudio narrativo, etapa B, sin red ni créditos: criterios de retención por género, revisión
 * factual, director audiovisual, director creativo (planes, ideas repetidas, directrices) y
 * audiencia sin datos inventados. Serie y canal temporales que se borran al final.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { ROOT } from '../pipeline/lib/project';
import { readLedger } from '../pipeline/lib/ledger';
import type { ScriptDef } from '../factory/lib/script';

process.env.FACTORY_OFFLINE = '1';
const TMP = `zz-estb-${process.pid}`;
const SDIR = path.join(ROOT, 'series', TMP);
const CHANNEL = path.join(ROOT, 'config', 'channels', `${TMP}.json`);
const OUT = path.join(ROOT, 'out', `estb-${process.pid}`);
const prods: string[] = [];
const json = <T>(f: string): T => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')) as T;
const pilot = () => json<ScriptDef>('series/tres-diecisiete/scripts/ep01-la-mirilla.script.json');
const ep = (n: number, mutate: (s: ScriptDef) => void = () => {}) => {
  const s = pilot();
  s.series = TMP;
  s.id = `${TMP}-ep0${n}`;
  s.number = n;
  mutate(s);
  return s;
};
const write = (s: ScriptDef, f: string) => {
  fs.writeFileSync(path.join(SDIR, 'scripts', f), JSON.stringify(s, null, 2));
  return `series/${TMP}/scripts/${f}`;
};
const codes = (xs: { code: string }[]) => xs.map((x) => x.code);

before(() => {
  fs.mkdirSync(path.join(SDIR, 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(SDIR, 'series.json'), JSON.stringify({ ...json<Record<string, unknown>>('series/tres-diecisiete/series.json'), id: TMP, genre: 'interactivo' }));
  const ch = json<Record<string, unknown>>('config/channels/el-publico-decide.json');
  fs.writeFileSync(CHANNEL, JSON.stringify({ ...ch, id: TMP, name: `Prueba ${TMP}`, status: 'active', series: [TMP] }));
});

after(async () => {
  delete process.env.FACTORY_DIRECTOR_FIXTURE;
  fs.rmSync(SDIR, { recursive: true, force: true });
  fs.rmSync(CHANNEL, { force: true });
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.rmSync(path.join(ROOT, 'series', `${TMP}-nueva`), { recursive: true, force: true });
  const { run } = await import('../factory/lib/db');
  for (const id of prods) {
    fs.rmSync(path.join(ROOT, 'productions', id), { recursive: true, force: true });
    run('DELETE FROM productions WHERE id = ?', id);
    run('DELETE FROM stage_runs WHERE production = ?', id);
    run('DELETE FROM metrics WHERE publication LIKE ?', `${TMP}%`);
    run('DELETE FROM publications WHERE production = ?', id);
  }
});

test('género: se resuelve por serie y adapta las comprobaciones de retención', async () => {
  const { genreOf, retentionCheck } = await import('../factory/lib/genres');
  assert.equal(genreOf('tres-diecisiete').id, 'terror_psicologico');
  assert.equal(genreOf('voz-tumba').id, 'horror_cosmico');
  assert.equal(genreOf(TMP).id, 'interactivo', 'series.json → genre manda');
  // V1.0: el piloto (aprobado, con audio) no declara las consecuencias de A y B; es lo único que se le marca.
  assert.deepEqual(codes(retentionCheck(pilot())), ['decision_sin_consecuencias'], 'el piloto cumple los demás criterios de su género');

  const bad = ep(2, (s) => {
    s.scenes[0].lines[0].text = 'Esta es una historia larguísima que empieza con muchas palabras de contexto antes de decir nada importante sobre lo que pasa.';
    s.scenes[2].lines.push({ speaker: 'narrador', text: 'Deja tu like si te gusta.' });
    s.structure.hook = 'Basado en hechos reales.';
    delete s.decision;
  });
  const c = codes(retentionCheck(bad, [pilot()], genreOf(TMP)));
  for (const k of ['gancho_tardio', 'cta_excesiva', 'cta_temprana', 'cta_repetida', 'sin_decision', 'promesa_enganosa']) assert.ok(c.includes(k), `falta ${k}: ${c}`);
});

test('revisión factual: sin fuentes o sin verificación humana bloquea; la ficción no se trata como hecho', async () => {
  const { factualCheck, verifyClaim } = await import('../factory/lib/factual');
  assert.deepEqual(factualCheck(pilot()), [], 'ficción original sin afirmaciones: nada que verificar');
  const hist = ep(3, (s) => {
    s.contentType = 'hecho_historico';
    s.scenes[0].lines[0].text = 'En 1932, según los archivos, miles de personas huyeron del occidente del país.';
  });
  const c0 = codes(factualCheck(hist));
  assert.ok(c0.includes('sin_fuentes') && c0.includes('sin_afirmaciones') && c0.includes('afirmacion_no_registrada'), c0.join());
  hist.sources = [{ title: 'Fuente de prueba', url: 'https://example.org/fuente', rights: 'hecho_historico' }];
  hist.claims = [{ id: 'c1', text: 'En 1932, según los archivos, miles de personas huyeron del occidente del país.', kind: 'hecho', sources: [0] }];
  const file = write(hist, 'ep03.script.json');
  const c1 = factualCheck(hist);
  assert.deepEqual(codes(c1), ['afirmacion_no_verificada'], 'con fuente pero sin persona que la revise: sigue bloqueando');
  assert.equal(c1[0].severity, 'blocking');
  assert.throws(() => verifyClaim(file, 'c1', ''), /quién/);
  const v = verifyClaim(file, 'c1', 'persona de prueba');
  assert.equal(v.claims![0].verifiedBy, 'persona de prueba');
  assert.deepEqual(factualCheck(v), []);
  hist.claims[0].sources = [];
  assert.ok(codes(factualCheck(hist)).includes('afirmacion_sin_fuente'));
});

test('director audiovisual: recursos inexistentes, monotonía, planos largos, expresiones y marcas', async () => {
  const { avReview } = await import('../factory/lib/av-director');
  const ok = avReview(pilot());
  assert.equal(ok.findings.filter((f) => f.severity === 'blocking').length, 0, ok.findings.map((f) => f.text).join(' | '));
  assert.ok(ok.stats.shots > 20 && ok.stats.avgShot < 3);

  const bad = ep(4, (s) => {
    const sc = s.scenes[1];
    sc.beats = [...(sc.beats ?? []), { at: 0, actor: 'lucia', action: 'volar', expression: 'smile' }];
    sc.emotion = 'miedo creciente';
    sc.blocking = { ...(sc.blocking ?? {}), lucia: { mark: 'marca-que-no-existe' } };
    s.scenes[2].shots = [{ framing: 'medium', subject: 'lucia' }];
    s.scenes[2].lines.push({ speaker: 'narrador', text: 'Una frase larga más para que el único plano de la escena dure demasiado tiempo en pantalla sin cortes.' });
    s.scenes[5].shots = [0, 1, 2, 3].map(() => ({ framing: 'closeup' as const, subject: 'lucia', move: 'pushIn' as const }));
  });
  const c = codes(avReview(bad, { previous: [pilot()] }).findings);
  for (const k of ['recurso_inexistente', 'expresion_incoherente', 'marca_inexistente', 'plano_largo', 'plano_repetido', 'encuadre_monotono']) assert.ok(c.includes(k), `falta ${k}: ${c}`);
});

test('director creativo: el plan exige pistas antes de revelar e información nueva; un borrador no se aprueba solo', async () => {
  const d = await import('../factory/lib/director');
  const n0 = readLedger().length;
  const base = {
    title: 'Temporada de prueba',
    logline: 'Lucía intenta saber cuál de las dos es real.',
    centralConflict: 'Lucía contra la otra',
    episodes: [
      { number: 1, title: 'Uno', purpose: 'Presentar la presencia', newInformation: ['hay otra Lucía'], clues: ['la nota'], reveals: [] },
      { number: 2, title: 'Dos', purpose: 'La nota tiene fecha', newInformation: ['la nota es de hace tres días'], clues: [], reveals: [] },
      { number: 3, title: 'Tres', purpose: 'Revelar quién escribió', newInformation: [], clues: [], reveals: ['nota'] },
    ],
    mysteries: [{ id: 'nota', question: '¿Quién escribió la nota?', clueEpisodes: [3], revealIn: 3 }],
  };
  const p = d.normalizePlan(base, TMP, 1, 'manual');
  const c = codes(d.checkSeasonPlan(p));
  assert.ok(c.includes('revelacion_sin_pistas') && c.includes('sin_informacion_nueva'), c.join());
  d.savePlan(p);
  assert.throws(() => d.approvePlan(TMP, 1, 'persona'), /bloqueantes/);
  const fixed = d.normalizePlan({ ...base, mysteries: [{ ...base.mysteries[0], clueEpisodes: [1, 2] }], episodes: base.episodes.map((e) => (e.number === 3 ? { ...e, newInformation: ['la escribió ella misma'] } : e)) }, TMP, 1, 'manual');
  d.savePlan(fixed);
  assert.ok(fs.existsSync(path.join(SDIR, 'temporadas', 'historial', 't1.v1.json')), 'la versión anterior se archiva');
  assert.equal(d.approvePlan(TMP, 1, 'persona').status, 'approved');
  const dir2 = d.episodeDirectives(TMP, 2).text;
  assert.match(dir2, /NO reveles todavía: «¿Quién escribió la nota\?»/);
  assert.match(dir2, /la nota es de hace tres días/);

  // Borrador con la API: sin presupuesto no se llama; con respuesta grabada queda en borrador.
  await assert.rejects(d.draftSeasonPlan(TMP, { season: 2, episodes: 3, by: 'persona' }), /desactivado/);
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'director.json'), JSON.stringify([JSON.stringify({ ...base, mysteries: [{ ...base.mysteries[0], clueEpisodes: [1] }] })]));
  process.env.FACTORY_DIRECTOR_FIXTURE = path.join(OUT, 'director.json');
  try {
    const r = await d.draftSeasonPlan(TMP, { season: 2, episodes: 3, by: 'persona' });
    assert.equal(r.plan.status, 'draft', 'el director nunca aprueba');
    assert.equal(r.plan.origin, 'director');
  } finally {
    delete process.env.FACTORY_DIRECTOR_FIXTURE;
  }
  assert.equal(readLedger().length, n0, 'sin gasto');
});

test('ideas repetidas: se detectan antes de pagar y la producción se detiene hasta que una persona lo autorice', async () => {
  const d = await import('../factory/lib/director');
  write(ep(1), 'ep01.script.json');
  const idea = 'Alguien toca la puerta de madrugada y por la mirilla ve a su doble';
  assert.equal(d.ideaSimilarity(TMP, 'Lucía abre la puerta y la otra entra al apartamento').level, 'nueva', 'continuar la decisión no es repetir');
  assert.equal(d.ideaSimilarity(TMP, idea).level, 'repetida');
  assert.equal(d.ideaSimilarity(TMP, 'Un taxista recoge a una pasajera que no se refleja en el retrovisor').level, 'nueva');
  const { createProduction, runProduction, allowRepeat } = await import('../factory/lib/production');
  const st = createProduction({ id: `${TMP}-idea`, channel: TMP, series: TMP, idea, durationTarget: 60, platforms: ['tiktok'], maxCredits: 0, autoWrite: true, createdBy: 'prueba' });
  prods.push(st.id);
  const r = await runProduction(st.id, { until: 'script' });
  assert.equal(r.stages.script.status, 'waiting_input');
  assert.match(r.stages.script.note ?? '', /Idea repetida/);
  assert.equal(allowRepeat(st.id, 'persona').stages.script.status, 'pending');
});

test('audiencia: sin métricas no se infiere nada; con pocas, se dice que la muestra es insuficiente', async () => {
  const d = await import('../factory/lib/director');
  assert.match(d.audienceInsights(TMP).note, /Sin datos/);
  const { run } = await import('../factory/lib/db');
  const id = `${TMP}-metricas`;
  prods.push(id);
  run('INSERT INTO productions (id, series, duration_s) VALUES (?, ?, ?)', id, TMP, 60);
  run("INSERT INTO publications (id, production, platform, status) VALUES (?, ?, 'tiktok', 'published')", `${TMP}-pub`, id);
  run("INSERT INTO metrics (publication, platform, window, views, completion_rate, avg_watch_s, shares) VALUES (?, 'tiktok', '7d', 1000, 0.4, 30, 5)", `${TMP}-pub`);
  const a = d.audienceInsights(TMP);
  assert.equal(a.publications, 1);
  assert.equal(a.enough, false);
  assert.match(a.note, /Muestra insuficiente/);
  assert.equal(a.byPlatform[0].avgWatchPct, 0.5);
});

test('series desde el panel: crea sin sobrescribir, valida datos y edita solo la identidad', async () => {
  const { checkNewSeries, createSeries, editSeriesIdentity } = await import('../factory/lib/series-admin');
  const id = `${TMP}-nueva`;
  const base = { id, title: 'Serie de prueba', look: 'cinematic', genre: 'terror_psicologico', channel: TMP, narratorVoice: 'nicole', by: 'Prueba' };
  assert.match(checkNewSeries({ ...base, id: 'tres-diecisiete' }).join(' '), /Ya existe/);
  assert.ok(checkNewSeries({ ...base, genre: 'nada', narratorVoice: 'voz-clonada', channel: 'no-existe', by: '' }).length >= 4);
  const pilotBefore = fs.readFileSync(path.join(ROOT, 'series', 'tres-diecisiete', 'series.json'), 'utf8');
  assert.throws(() => createSeries({ ...base, id: 'tres-diecisiete' }), /Ya existe/);
  assert.equal(fs.readFileSync(path.join(ROOT, 'series', 'tres-diecisiete', 'series.json'), 'utf8'), pilotBefore, 'la serie existente quedó intacta');
  const r = createSeries(base);
  const def = json<{ genre: string; cast: Record<string, { voice: { voiceId: string } }>; style: { look: string } }>(`series/${id}/series.json`);
  assert.equal(def.genre, 'terror_psicologico');
  assert.equal(def.style.look, 'cinematic');
  assert.ok(def.cast.narrador.voice.voiceId);
  assert.ok(fs.existsSync(path.join(ROOT, 'series', id, 'biblia.md')));
  assert.ok(json<{ series: string[] }>(`config/channels/${TMP}.json`).series.includes(id));
  assert.equal(r.series, id);
  const { genreOf } = await import('../factory/lib/genres');
  assert.equal(genreOf(id).id, 'terror_psicologico');
  const e = editSeriesIdentity(id, { title: 'Otro título', genre: 'misterio_humor' }, 'Prueba');
  assert.equal(e.title, 'Otro título');
  assert.equal(genreOf(id).id, 'misterio_humor');
  assert.equal(json<{ cast: Record<string, unknown> }>(`series/${id}/series.json`).cast.narrador !== undefined, true, 'el reparto no se toca');
  assert.throws(() => editSeriesIdentity(id, { title: ' ' }, 'Prueba'), /vacío/);
  assert.throws(() => editSeriesIdentity(id, { look: 'pixar3d' }, 'Prueba'), /desconocido/);
});
