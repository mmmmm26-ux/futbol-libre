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
