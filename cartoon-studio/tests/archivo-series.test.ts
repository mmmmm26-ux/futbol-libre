import './helpers/archivo-aislado';
/**
 * Archivo de series: archivar oculta una serie del panel activo y bloquea todo gasto,
 * sin borrar ni modificar sus archivos; restaurar la devuelve tal como estaba.
 * Sin red ni créditos: el registro de archivo es propio de este proceso (helpers/archivo-aislado).
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { ROOT } from '../pipeline/lib/project';
import { archiveFile, isSeriesArchived, loadArchive } from '../pipeline/lib/series-archive';
import { activeSeriesIds, allSeriesIds, archiveAllSeries, archiveSeries, archivedSeriesView, restoreSeries } from '../factory/lib/series-admin';

const LEDGER = path.join(ROOT, 'data', 'ledger.jsonl');
const IDEAS = path.join(ROOT, 'productions', 'ideas.json');
const read = (f: string) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null);
const ledgerBefore = read(LEDGER);
const ideasBefore = read(IDEAS);
const PROD = path.join(ROOT, 'productions', 'dona-tere-ep01', 'state.json');
const prodBefore = read(PROD);

/** Huella de todos los archivos de una serie (para comprobar que archivar no toca nada). */
function treeHash(dir: string): string {
  const h = crypto.createHash('sha256');
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else h.update(path.relative(dir, p) + '\0').update(fs.readFileSync(p));
    }
  };
  walk(dir);
  return h.digest('hex');
}

after(() => {
  fs.rmSync(archiveFile(), { force: true });
  if (ideasBefore === null) fs.rmSync(IDEAS, { force: true });
  else fs.writeFileSync(IDEAS, ideasBefore);
  assert.equal(read(LEDGER), ledgerBefore, 'ninguna prueba registró gasto');
  assert.equal(read(PROD), prodBefore, 'la producción de Doña Tere no cambió');
});

test('archivar y restaurar: no borra ni modifica nada y queda en el historial', () => {
  const dir = path.join(ROOT, 'series', 'dona-tere');
  const before = treeHash(dir);
  assert.throws(() => archiveSeries('dona-tere', ''), /quién/);
  assert.throws(() => archiveSeries('no-existe-zz', 'Prueba'), /No existe/);
  const e = archiveSeries('dona-tere', 'Prueba', 'panel limpio');
  assert.equal(e.series, 'dona-tere');
  assert.ok(isSeriesArchived('dona-tere'));
  assert.ok(!activeSeriesIds().includes('dona-tere'));
  assert.ok(allSeriesIds().includes('dona-tere'), 'la carpeta sigue existiendo');
  assert.throws(() => archiveSeries('dona-tere', 'Prueba'), /ya está archivada/);
  const v = archivedSeriesView().series.find((x) => x.series === 'dona-tere')!;
  assert.ok(v.exists && v.episodes >= 1 && v.productions >= 1, 'la vista cuenta lo que conserva');
  assert.equal(treeHash(dir), before, 'archivar no tocó los archivos de la serie');

  assert.throws(() => restoreSeries('voz-tumba', 'Prueba'), /no está archivada/);
  restoreSeries('dona-tere', 'Prueba');
  assert.ok(!isSeriesArchived('dona-tere'));
  assert.equal(treeHash(dir), before, 'restaurar no tocó los archivos de la serie');
  assert.deepEqual(loadArchive().history.filter((h) => h.series === 'dona-tere').map((h) => h.action), ['archivar', 'restaurar']);
});

test('una serie archivada no puede gastar: guionista, crítico, director, audio, producción, aprobación e ideas', async () => {
  archiveSeries('dona-tere', 'Prueba');
  try {
    const { callClaude } = await import('../factory/lib/agents');
    const { writeEpisode } = await import('../factory/lib/writer');
    const { draftSeasonPlan } = await import('../factory/lib/director');
    const { generateAudio } = await import('../pipeline/audio');
    const { createProduction, runProduction, approve } = await import('../factory/lib/production');
    const { addIdea } = await import('../factory/lib/batch');
    // Incluso con respuestas grabadas disponibles, la llamada se rechaza antes.
    const fx = path.join(ROOT, 'tests', 'fixtures', `archivo-${process.pid}.json`);
    fs.writeFileSync(fx, JSON.stringify(['{}']));
    process.env.FACTORY_CRITIC_FIXTURE = path.relative(ROOT, fx);
    try {
      await assert.rejects(callClaude({ agent: 'critic', model: 'x', effort: 'low', maxTokens: 10, system: 's', messages: [{ role: 'user', content: 'u' }], series: 'dona-tere', episode: 'dona-tere-ep02', kind: 'critique', item: 't' } as never), /SERIE_ARCHIVADA/);
    } finally {
      delete process.env.FACTORY_CRITIC_FIXTURE;
      fs.rmSync(fx, { force: true });
    }
    await assert.rejects(writeEpisode({ series: 'dona-tere', idea: 'Doña Tere recibe un pedido imposible a medianoche.' } as never, () => {}), /SERIE_ARCHIVADA/);
    await assert.rejects(draftSeasonPlan('dona-tere', { season: 1, episodes: 3, by: 'Prueba' }), /SERIE_ARCHIVADA/);
    await assert.rejects(generateAudio('series/dona-tere/episodes/ep01-dos-de-queso.json'), /SERIE_ARCHIVADA/);
    assert.throws(() => createProduction({ id: 'dona-tere-zz-archivo', channel: 'dona-tere', series: 'dona-tere', durationTarget: 60, platforms: ['tiktok'], maxCredits: 0, createdBy: 'Prueba' } as never), /SERIE_ARCHIVADA/);
    assert.ok(!fs.existsSync(path.join(ROOT, 'productions', 'dona-tere-zz-archivo')), 'no se creó la producción');
    await assert.rejects(runProduction('dona-tere-ep01'), /SERIE_ARCHIVADA/);
    assert.throws(() => approve('dona-tere-ep01', 'presupuesto', 'Prueba', 10), /SERIE_ARCHIVADA/);
    assert.throws(() => addIdea('dona-tere', 'Una idea nueva para la serie archivada', 'Prueba'), /SERIE_ARCHIVADA/);
  } finally {
    restoreSeries('dona-tere', 'Prueba');
  }
});

test('lotes: las ideas pendientes de una serie archivada no entran y vuelven al restaurar', async () => {
  const { addIdea, planBatch, loadSchedule } = await import('../factory/lib/batch');
  const it = addIdea('voz-tumba', `Idea de prueba del archivo ${process.pid}: un telegrama llega desde la cripta.`, 'Prueba');
  const s = loadSchedule();
  assert.ok(planBatch(10, s).some((p) => p.idea.id === it.id), 'activa: entra en el lote');
  archiveSeries('voz-tumba', 'Prueba');
  try {
    assert.ok(!planBatch(10, s).some((p) => p.idea.id === it.id), 'archivada: no entra en el lote');
    assert.equal(archivedSeriesView().series.find((x) => x.series === 'voz-tumba')!.ideasPending >= 1, true, 'la idea se conserva pendiente');
  } finally {
    restoreSeries('voz-tumba', 'Prueba');
  }
  assert.ok(planBatch(10, s).some((p) => p.idea.id === it.id), 'restaurada: la idea vuelve tal cual');
});

test('archivar todas deja el panel sin series activas; restaurar las devuelve', () => {
  // Otras pruebas, en paralelo, crean y borran series temporales «zz-…»: solo se comparan las del repositorio.
  const repo = (ids: string[]) => ids.filter((x) => !x.startsWith('zz-')).sort();
  const all = activeSeriesIds();
  assert.ok(repo(all).length >= 3);
  assert.throws(() => archiveAllSeries(' '), /quién/);
  const r = archiveAllSeries('Prueba', 'empezar con el panel limpio');
  assert.deepEqual(repo(r.map((e) => e.series)), repo(all));
  assert.deepEqual(repo(activeSeriesIds()), []);
  assert.deepEqual(repo(archiveAllSeries('Prueba').map((e) => e.series)), [], 'sin series activas no hace nada');
  for (const id of Object.keys(loadArchive().archived)) {
    if (id.startsWith('zz-') && !fs.existsSync(path.join(ROOT, 'series', id))) continue; // temporal ya borrada por su prueba
    restoreSeries(id, 'Prueba');
  }
  assert.deepEqual(repo(activeSeriesIds()), repo(all));
});
