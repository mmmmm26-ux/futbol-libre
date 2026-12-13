/**
 * Comandos de la fábrica (cada uno es una etapa que se puede ejecutar sola).
 */
import fs from 'node:fs';
import path from 'node:path';
import { command } from './cli';
import { loadManifest, loadProject, ROOT } from '../pipeline/lib/project';
import { planAudio } from '../pipeline/lib/audio-plan';
import { creditsToUsd, estimateCredits, loadPricing } from '../pipeline/lib/pricing';
import { compileScript, checkScriptEditorial, type ScriptDef } from './lib/script';
import { formatReport, readJson, validateEpisode } from './lib/validate';
import { previewId, renderStills, shotSamples, writePreviewTimeline } from './lib/preview';
import type { SeriesDef } from '../src/engine/types';
import { loadCharactersFromDisk } from './lib/characters';
import { loadObjectsFromDisk } from './lib/objects';

const flag = (args: string[], name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const fileArg = (args: string[]) => {
  const f = args.find((a) => a.endsWith('.json'));
  if (!f) throw new Error('Indica el archivo .json.');
  return f;
};

// ---------------------------------------------------------------------------
export interface CostEstimate {
  episode: string;
  items: { kind: string; id: string; status: string; units: number; unitType: string; credits: number; reuseFrom?: string; estimatedOnly?: boolean }[];
  pendingCredits: number;
  totalCreditsIfUncached: number;
  pendingUsd: number | null;
  pricingVerified: boolean | string;
}

export function estimateEpisode(episodeFile: string): CostEstimate {
  const p = loadProject(episodeFile);
  const pricing = loadPricing();
  const plan = planAudio(p, loadManifest(p));
  const items = plan.map((i) => ({
    kind: i.kind,
    id: i.id,
    status: i.status,
    units: Math.round(i.units * 10) / 10,
    unitType: i.unitType,
    credits: Math.round(estimateCredits(pricing, i)),
    ...(i.reuseFrom ? { reuseFrom: i.reuseFrom } : {}),
    ...(i.estimatedOnly ? { estimatedOnly: true } : {}),
  }));
  const pendingCredits = items.filter((i) => i.status === 'generate').reduce((a, i) => a + i.credits, 0);
  return {
    episode: p.episode.id,
    items,
    pendingCredits,
    totalCreditsIfUncached: items.reduce((a, i) => a + i.credits, 0),
    pendingUsd: creditsToUsd(pricing, pendingCredits),
    pricingVerified: pricing.verified,
  };
}

command('estimate', 'estimate <episodio.json> [--json]  Créditos que costaría el audio (sin llamar a ninguna API).', (args) => {
  const e = estimateEpisode(fileArg(args));
  if (args.includes('--json')) {
    console.log(JSON.stringify(e, null, 2));
    return 0;
  }
  const by = (st: string) => e.items.filter((i) => i.status === st);
  console.log(`Estimación de audio — ${e.episode}`);
  for (const i of e.items)
    console.log(
      `  ${i.status.padEnd(8)} ${i.kind.padEnd(5)} ${i.id.padEnd(18)} ${String(i.units).padStart(6)} ${i.unitType === 'characters' ? 'car' : 's  '} ${String(i.credits).padStart(6)} cr${i.reuseFrom ? `  ← ${i.reuseFrom}` : ''}${i.estimatedOnly ? '  (duración estimada)' : ''}`,
    );
  console.log(`\n  En caché: ${by('cached').length} · Reutilizables: ${by('reuse').length} · Por generar: ${by('generate').length}`);
  console.log(`  Créditos a gastar: ~${e.pendingCredits}${e.pendingUsd !== null ? ` (~${e.pendingUsd.toFixed(2)} USD)` : ''}  ·  sin caché sería ~${e.totalCreditsIfUncached}`);
  if (e.pricingVerified !== true) console.log('  Tarifas con verificación parcial: confírmalas en config/pricing.json.');
  return 0;
});

// ---------------------------------------------------------------------------
export function compileScriptFile(scriptFile: string, opts: { out?: string } = {}) {
  const abs = path.resolve(ROOT, scriptFile);
  const script = readJson<ScriptDef>(abs);
  const seriesDir = path.join(ROOT, 'series', script.series);
  const series = readJson<SeriesDef>(path.join(seriesDir, 'series.json'));
  // Personajes y objetos por datos tal como están en disco ahora (pueden haberse añadido en otro proceso).
  loadCharactersFromDisk();
  loadObjectsFromDisk();
  const editorial = checkScriptEditorial(script);
  const { episode, warnings } = compileScript(script, series);
  const out = opts.out ?? path.join(seriesDir, 'episodes', `${script.id}.json`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(episode, null, 2) + '\n');
  const report = validateEpisode(series, episode, null);
  return { out, editorial, warnings, report };
}

command('compile', 'compile <guion.script.json> [--out archivo]  Convierte un guion estructurado en episodio JSON y lo valida.', (args) => {
  const r = compileScriptFile(fileArg(args), { out: flag(args, 'out') });
  console.log(`Episodio escrito en ${path.relative(ROOT, r.out)}`);
  for (const e of r.editorial) console.log(`  ✖ guion: ${e}`);
  for (const w of r.warnings) console.log(`  ⚠ compilador: ${w}`);
  console.log(formatReport(r.report));
  return r.report.ok && !r.editorial.length ? 0 : 1;
});

// ---------------------------------------------------------------------------
command('preview', 'preview <episodio.json> [--scale 0.5]  Animatic de baja resolución sin gastar créditos (voces estimadas en silencio).', async (args) => {
  const ep = fileArg(args);
  const p = loadProject(ep);
  const { timeline, synthetic } = writePreviewTimeline(p);
  console.log(`Timeline de previsualización: ${timeline.duration.toFixed(1)} s, ${timeline.shots.length} planos; ${synthetic.length} audios estimados sin generar.`);
  const { renderEpisode } = await import('../pipeline/render');
  const out = path.join(ROOT, 'out', 'previews', p.episode.id, 'animatic.mp4');
  await renderEpisode(ep, { timelineId: previewId(p), scale: Number(flag(args, 'scale') ?? 0.5), crf: 28, skipMaster: true, outFile: out });
  console.log(`Animatic: ${path.relative(ROOT, out)}`);
  return 0;
});

command('storyboard', 'storyboard <episodio.json>  Un cuadro por plano + hoja HTML con narración, función y cámara (sin créditos).', async (args) => {
  const r = await buildStoryboard(fileArg(args));
  console.log(`Storyboard: ${path.relative(ROOT, r.html)} y ${path.relative(ROOT, r.sheet)} (${r.frames} cuadros)`);
  return 0;
});

export async function buildStoryboard(ep: string) {
  const p = loadProject(ep);
  const { timeline } = writePreviewTimeline(p);
  const dir = path.join(ROOT, 'out', 'previews', p.episode.id, 'storyboard');
  const samples = shotSamples(timeline);
  const files = await renderStills(previewId(p), samples.map((s) => s.t), dir, 0.25);
  const { ffmpeg } = await import('../pipeline/lib/ffmpeg');
  const cols = 6;
  const rows = Math.ceil(files.length / cols);
  const sheet = path.join(dir, '..', 'storyboard.png');
  ffmpeg(['-y', '-framerate', '1', '-i', path.join(dir, 's%03d.png'), '-vf', `tile=${cols}x${rows}:padding=8:margin=8:color=white`, '-frames:v', '1', sheet]);
  const titles = new Map(p.episode.scenes.map((s) => [s.id, s.title ?? s.id]));
  const say = (t: number) =>
    timeline.lines
      .filter((l) => l.start <= t + 1.2 && l.end >= t - 1.2)
      .map((l) => `<b>${esc(p.series.cast[l.speaker]?.name ?? l.speaker)}:</b> ${esc(l.text)}`)
      .join('<br>');
  const cards = samples
    .map((s, i) => {
      const shot = timeline.shots[i];
      return `<figure><img src="storyboard/${path.basename(files[i])}"><figcaption><small>${i + 1} · ${shot.start.toFixed(1)}–${shot.end.toFixed(1)} s · ${esc(shot.set)} · ${esc(shot.transitionIn.type)}${shot.grade !== 'none' ? ' · ' + esc(shot.grade) : ''}</small><em>${esc(titles.get(s.scene) ?? '')}</em><p>${say(s.t)}</p></figcaption></figure>`;
    })
    .join('\n');
  const html = path.join(dir, '..', 'storyboard.html');
  fs.writeFileSync(
    html,
    `<!doctype html><meta charset="utf-8"><title>Storyboard ${esc(p.episode.title)}</title><style>body{font:14px system-ui;margin:24px;background:#f4f1ea}h1{font-size:20px}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:16px}figure{margin:0;background:#fff;border-radius:8px;overflow:hidden;box-shadow:0 1px 3px #0002}img{width:100%;display:block}figcaption{padding:8px}small{color:#666}em{display:block;margin:4px 0;color:#7a3b00}p{margin:4px 0}</style><h1>${esc(p.episode.title)} — storyboard (${timeline.duration.toFixed(1)} s estimados, ${timeline.shots.length} planos)</h1><main>${cards}</main>`,
  );
  return { html, sheet, frames: files.length, timeline };
}

function esc(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

command('catalog', 'catalog [--json]  Personajes, acciones, expresiones, sets (marcas, encuadres, estados), transiciones y looks disponibles.', async (args) => {
  const { catalog } = await import('./lib/catalog');
  const c = catalog();
  if (args.includes('--json')) {
    console.log(JSON.stringify(c, null, 2));
    return 0;
  }
  const list = (v: unknown) => (Array.isArray(v) ? v.join(', ') : Object.keys(v as object).join(', '));
  for (const [k, v] of Object.entries(c)) {
    if (k === 'sets' || k === 'characters' || k === 'objects') {
      console.log(`${k}:`);
      for (const it of v as Record<string, unknown>[]) console.log('  ' + JSON.stringify(it));
    } else console.log(`${k}: ${list(v)}`);
  }
  return 0;
});

// ---------------------------------------------------------------------------
// Propuestas, producciones, aprobaciones
// ---------------------------------------------------------------------------
import type { Brief, Stage } from './lib/production';

command('proposal', 'proposal check <propuesta.json>  Valida una propuesta editorial (campos, fuentes, derechos).', async (args) => {
  const { checkProposal } = await import('./lib/proposal');
  if (args[0] !== 'check') throw new Error('Uso: proposal check <archivo>');
  const r = checkProposal(readJson(path.resolve(ROOT, fileArg(args))));
  for (const e of r.errors) console.log(`  ✖ ${e}`);
  for (const w of r.warnings) console.log(`  ⚠ ${w}`);
  console.log(r.ok ? 'Propuesta válida.' : 'Propuesta inválida.');
  return r.ok ? 0 : 1;
});

const STAGE_ICON: Record<string, string> = { done: '✔', skipped: '·', pending: ' ', running: '▶', failed: '✖', waiting_input: '✎', waiting_approval: '⏸', waiting_data: '…' };

async function printStatus(id: string) {
  const { loadState, STAGES, STAGE_LABELS } = await import('./lib/production');
  const st = loadState(id);
  console.log(`${st.id} — ${st.status}${st.currentStage ? ` (etapa: ${STAGE_LABELS[st.currentStage]})` : ''}`);
  for (const s of STAGES) {
    const x = st.stages[s];
    console.log(`  ${STAGE_ICON[x.status] ?? '?'} ${STAGE_LABELS[s].padEnd(26)} ${x.status.padEnd(16)} ${x.note ? x.note.slice(0, 140) : ''}`);
  }
}

command('produce', 'produce <brief.json> [más briefs...] [--until etapa]  Crea producciones (lote) y avanza cada una hasta su próxima aprobación.', async (args) => {
  const { createProduction, runProduction } = await import('./lib/production');
  const briefs = args.filter((a) => a.endsWith('.json'));
  if (!briefs.length) throw new Error('Indica uno o más brief.json');
  let code = 0;
  for (const b of briefs) {
    try {
      const brief = readJson<Brief>(path.resolve(ROOT, b));
      const st = createProduction(brief);
      await runProduction(st.id, { until: flag(args, 'until') as Stage | undefined });
      await printStatus(st.id);
    } catch (e) {
      console.error(`✖ ${b}: ${(e as Error).message}`);
      code = 1; // en lote, un fallo no detiene las demás producciones
    }
  }
  return code;
});

command('run', 'run <producción> [--from etapa] [--until etapa] [--force]  Reanuda una producción desde la primera etapa sin terminar.', async (args) => {
  const { runProduction } = await import('./lib/production');
  const id = args[0];
  if (!id) throw new Error('Indica la producción');
  await runProduction(id, { from: flag(args, 'from') as Stage | undefined, until: flag(args, 'until') as Stage | undefined, force: args.includes('--force') });
  await printStatus(id);
  return 0;
});

command('status', 'status [producción]  Estado de una producción o de todas.', async (args) => {
  const { listProductions } = await import('./lib/production');
  if (args[0]) await printStatus(args[0]);
  else for (const st of listProductions()) console.log(`${st.id.padEnd(36)} ${st.status.padEnd(9)} ${st.currentStage ?? '—'}  (${st.brief.channel})`);
  return 0;
});

command('approve', 'approve <producción> editorial|presupuesto|publicacion [--credits N] [--by nombre] [--note "…"]  Registra una aprobación humana.', async (args) => {
  const { approve } = await import('./lib/production');
  const [id, what] = args;
  if (what !== 'presupuesto' && what !== 'publicacion' && what !== 'editorial') throw new Error('Qué aprobar: editorial | presupuesto | publicacion');
  const credits = flag(args, 'credits');
  approve(id, what, flag(args, 'by') ?? process.env.USER ?? 'operador', credits ? Number(credits) : undefined, flag(args, 'note'));
  console.log(`Aprobación registrada. Continúa con: npm run factory -- run ${id}`);
  return 0;
});

command('attach', 'attach <producción> proposal|script|episode <archivo>  Asocia material creativo y reabre sus etapas.', async (args) => {
  const { attach } = await import('./lib/production');
  const [id, kind, file] = args;
  if (!['proposal', 'script', 'episode'].includes(kind)) throw new Error('Tipo: proposal | script | episode');
  attach(id, kind as 'proposal' | 'script' | 'episode', file);
  console.log('Material asociado.');
  return 0;
});

command('qc', 'qc <episodio.json> --video <mp4>  Control de calidad de un MP4 fuera de una producción.', async (args) => {
  const { runQc, qcMarkdown } = await import('./lib/qc');
  const ep = fileArg(args);
  const p = loadProject(ep);
  const video = flag(args, 'video') ?? path.join(ROOT, 'out', `${p.episode.id}.mp4`);
  const tlFile = path.join(p.genAbs, 'timeline.json');
  const timeline = fs.existsSync(tlFile) ? JSON.parse(fs.readFileSync(tlFile, 'utf8')) : undefined;
  const r = runQc({ project: p, videoFile: path.resolve(ROOT, video), timeline });
  console.log(args.includes('--json') ? JSON.stringify(r, null, 2) : qcMarkdown(r));
  return r.ok ? 0 : 1;
});

command('subtitles', 'subtitles <episodio.json> [--out carpeta]  Exporta subtitulos.srt y .vtt desde el audio real (sin créditos).', async (args) => {
  const { exportSubtitles } = await import('./lib/publish');
  const ep = fileArg(args);
  const p = loadProject(ep);
  const out = path.resolve(ROOT, flag(args, 'out') ?? path.join('out', p.episode.id));
  const r = exportSubtitles(ep, out);
  if (!r) throw new Error('No hay timeline.json: genera primero el audio.');
  console.log(`${r.cues} bloques → ${path.relative(ROOT, r.srt)}, ${path.relative(ROOT, r.vtt)}`);
  return 0;
});

command('published', 'published <producción> <plataforma> <url>  Registra una publicación hecha a mano (evita duplicados y enlaza estadísticas).', async (args) => {
  const { markPublished } = await import('./lib/publish');
  const [id, platform, url] = args;
  await markPublished(id, platform as never, url, process.env.USER ?? 'operador');
  console.log('Publicación registrada.');
  return 0;
});

command('metrics', 'metrics import <csv> --platform <p> [--source texto]  Importa métricas reales exportadas de una plataforma.', async (args) => {
  const { importMetrics } = await import('./lib/analytics');
  if (args[0] !== 'import' || !args[1]) throw new Error('Uso: metrics import <csv> --platform <tiktok|facebook|instagram|youtube>');
  const r = importMetrics(path.resolve(ROOT, args[1]), flag(args, 'platform') as never, flag(args, 'source') ?? `csv:${path.basename(args[1])}`);
  console.log(`Importadas ${r.imported} filas.`);
  for (const s of r.skipped) console.log(`  ⚠ ${s}`);
  if (r.unknownColumns.length) console.log(`  Columnas ignoradas (sin correspondencia segura): ${r.unknownColumns.join(', ')}`);
  return 0;
});

command('analyze', 'analyze [--channel c] [--window 7d]  Compara rendimiento dentro de cada plataforma y propone hipótesis con su muestra.', async (args) => {
  const { analyzeChannel } = await import('./lib/analytics');
  const r = analyzeChannel(flag(args, 'channel'), (flag(args, 'window') as never) ?? '7d');
  console.log(`Publicaciones con métricas (${r.window}): ${r.publicationsWithMetrics}. ${r.note}`);
  for (const f of r.findings) console.log(`  ${f.platform.padEnd(9)} ${f.dimension.padEnd(18)} ${f.group.padEnd(14)} n=${f.n}${f.enough ? '' : ' (muestra insuficiente)'} vis=${f.avgWatchPct ?? 's/d'}% comp=${f.sharesPer100 ?? 's/d'}/100`);
  for (const l of r.learnings) console.log(`  → ${l}`);
  return 0;
});

command('finance', 'finance [--channel c] [--json]  Créditos gastados (ledger), ingresos verificados y rentabilidad.', async (args) => {
  const { importLedger } = await import('./lib/db');
  const { finance } = await import('./lib/analytics');
  importLedger();
  const r = finance(flag(args, 'channel'));
  if (args.includes('--json')) console.log(JSON.stringify(r, null, 2));
  else {
    console.log(`Créditos consumidos: ${r.credits}${r.costUsd !== null ? ` (~${r.costUsd} USD)` : ' (configura usdPerCredit en config/pricing.json para verlo en USD)'}`);
    console.log(`Ingresos verificados: ${r.verifiedRevenueUsd} USD · Beneficio: ${r.profitUsd ?? 'no calculable sin costo en USD'}`);
    console.log(r.note);
  }
  return 0;
});

command('revenue', 'revenue add --platform p --channel c --amount n --currency USD --from AAAA-MM-DD --to AAAA-MM-DD --source texto [--verified]  Registra ingresos reales.', async (args) => {
  const { addRevenue } = await import('./lib/analytics');
  if (args[0] !== 'add') throw new Error('Uso: revenue add ...');
  addRevenue({ platform: flag(args, 'platform')!, channel: flag(args, 'channel')!, production: flag(args, 'production'), periodStart: flag(args, 'from')!, periodEnd: flag(args, 'to')!, amount: Number(flag(args, 'amount')), currency: flag(args, 'currency') ?? 'USD', source: flag(args, 'source') ?? 'manual', verified: args.includes('--verified') });
  console.log('Ingreso registrado.');
  return 0;
});

command('db', 'db backup|import-ledger  Copia de seguridad de la base de datos o importación del libro de costos.', async (args) => {
  const { backupDb, importLedger } = await import('./lib/db');
  if (args[0] === 'backup') console.log(`Copia: ${path.relative(ROOT, backupDb())}`);
  else if (args[0] === 'import-ledger') console.log(`Importadas ${importLedger()} entradas nuevas.`);
  else throw new Error('Uso: db backup | db import-ledger');
  return 0;
});

command('channels', 'channels [--json]  Canales y plantillas configurados.', async (args) => {
  const { loadChannels, checkChannel } = await import('./lib/channels');
  const cs = loadChannels();
  if (args.includes('--json')) console.log(JSON.stringify(cs, null, 2));
  else for (const c of cs) console.log(`${c.status === 'active' ? '●' : '○'} ${c.id.padEnd(36)} ${c.status.padEnd(9)} ${c.name}${checkChannel(c).length ? '  ⚠ ' + checkChannel(c).join('; ') : ''}`);
  return 0;
});

// ---------------------------------------------------------------------------
// Fábrica autónoma: guionista, personajes por datos, continuidad, ideas, lotes y revisión
// ---------------------------------------------------------------------------

command('write', 'write <serie> --idea "texto" [--number N] [--duration 60] [--notes "…"] [--allow-repeat]  Escribe un guion validado con el guionista automático (API de Claude, con límite de gasto).', async (args) => {
  const { writeEpisode } = await import('./lib/writer');
  const series = args[0];
  if (!series || series.startsWith('--')) throw new Error('Indica la serie.');
  const r = await writeEpisode({ series, idea: flag(args, 'idea') ?? '', number: flag(args, 'number') ? Number(flag(args, 'number')) : undefined, durationTarget: flag(args, 'duration') ? Number(flag(args, 'duration')) : undefined, notes: flag(args, 'notes'), allowRepeat: args.includes('--allow-repeat') });
  for (const w of r.warnings.slice(0, 20)) console.log(`  ⚠ ${w}`);
  for (const e of r.errors) console.log(`  ✖ ${e}`);
  console.log(`${r.ok ? '✔ Guion' : '✖ Sin guion válido'}${r.scriptFile ? `: ${r.scriptFile} → ${r.episodeFile}` : ''} · ${r.attempts} intento(s) · ${r.usd.toFixed(4)} USD · tokens ${JSON.stringify(r.usage)}${r.draftFile ? ` · respuesta: ${r.draftFile}` : ''}`);
  return r.ok ? 0 : 1;
});

command('characters', 'characters sync|list  Regenera el registro de personajes definidos por datos (series/*/characters.json).', async (args) => {
  const { syncCharacters, allDataCharacters } = await import('./lib/characters');
  if (args[0] === 'list') {
    for (const c of allDataCharacters()) console.log(`${c.series.padEnd(18)} ${c.id.padEnd(20)} ${c.name} — ${c.description}`);
    return 0;
  }
  const r = syncCharacters();
  for (const e of r.errors) console.log(`  ✖ ${e}`);
  console.log(r.errors.length ? 'No se regeneró el registro.' : `${r.count} personaje(s) por datos → ${path.relative(ROOT, r.file)}`);
  return r.errors.length ? 1 : 0;
});

command('objects', 'objects sync|list [serie]  Regenera el registro de objetos narrativos (config/objects.json y series/*/objects.json) o los lista.', async (args) => {
  const { syncObjects, allDataObjects } = await import('./lib/objects');
  const { objectVars } = await import('../src/objects/NarrativeObject');
  if (args[0] === 'list') {
    for (const o of allDataObjects().filter((x) => !args[1] || x.series === args[1] || x.series === '_comun')) {
      const vars = objectVars(o);
      console.log(`${o.series.padEnd(18)} ${o.id.padEnd(22)} ${o.kind.padEnd(7)} ${o.name}${o.states ? ` · estados: ${Object.keys(o.states).join(', ')}` : ''}${o.holdable ? ' · se sostiene' : ''}${vars.length ? ` · variables: ${vars.join(', ')}` : ''}`);
    }
    return 0;
  }
  const r = syncObjects();
  for (const e of r.errors) console.log(`  ✖ ${e}`);
  console.log(r.errors.length ? 'No se regeneró el registro.' : `${r.count} objeto(s) por datos → ${path.relative(ROOT, r.file)}`);
  return r.errors.length ? 1 : 0;
});

command('adapt-objects', 'adapt-objects <guion.script.json> [--plan plan.json] [--write --by nombre [--aceptar-pendientes]] [--json]  Adapta un guion existente a los objetos narrativos sin llamar a la API (gratis). Sin --write deja <guion>.adaptado.json.', async (args) => {
  const { adaptScriptFile } = await import('./lib/adapt-objects');
  const planFile = flag(args, 'plan');
  const plan = planFile ? readJson<import('./lib/adapt-objects').AdaptPlan>(path.resolve(ROOT, planFile)) : {};
  const r = await adaptScriptFile(fileArg(args), { plan, write: args.includes('--write'), by: flag(args, 'by'), acceptPending: args.includes('--aceptar-pendientes') });
  if (args.includes('--json')) return console.log(JSON.stringify(r, null, 2)), r.ok ? 0 : 2;
  const show = (t: string, xs: string[]) => xs.length && (console.log(t), xs.forEach((x) => console.log(`  · ${x}`)));
  show('Cambios:', r.changes);
  show('Valores deducidos del guion (VERIFICA):', r.inferred);
  show('Pendiente (decisión humana):', r.pending);
  const fmt = (f: { severity: string; code: string; text: string; scenes?: string[] }) => `[${f.severity} · ${f.code}] ${f.text}${f.scenes?.length ? ` (${f.scenes.join(', ')})` : ''}`;
  console.log(`Problemas de objetos: antes ${r.before.length}, después ${r.after.length}.`);
  r.after.forEach((f) => console.log(`  ${fmt(f)}`));
  r.errors.forEach((e) => console.log(`  ✖ ${e}`));
  if (r.archived) console.log(`Versión anterior archivada en ${r.archived}.`);
  if (r.episode) console.log(`Guion sustituido y recompilado → ${r.episode}.`);
  else if (r.out) console.log(`Borrador adaptado: ${r.out} (el guion original no se tocó).`);
  console.log(r.ok ? 'Sin problemas bloqueantes.' : 'Quedan problemas bloqueantes o pendientes.');
  return r.ok && !r.errors.length ? 0 : 2;
});

command('continuity', 'continuity <serie> [--json]  Memoria de la serie: episodios, decisiones, votos y qué debe continuar el próximo.', async (args) => {
  const { buildContinuity } = await import('./lib/continuity');
  const m = buildContinuity(args[0]);
  if (args.includes('--json')) console.log(JSON.stringify(m, null, 2));
  else {
    for (const e of m.episodes) console.log(`Ep ${e.number} «${e.title}»${e.decision ? ` · decisión ${e.decision.options.map((o) => `${o.key}=${o.label}`).join(' / ')}` : ''}${e.vote ? (e.vote.source === 'editorial' ? ` · decisión editorial ${e.vote.winner} (sin votos del público)` : ` · votos del público: ganó ${e.vote.winner}`) : e.decision ? ' · sin votos registrados' : ''}`);
    console.log(`Próximo: episodio ${m.next.number}. ${m.next.mustContinue ?? ''}`);
  }
  return 0;
});

command('vote', 'vote <serie> <episodio> <A|B> --tally "…" [--note "…"] [--by nombre] | --editorial --note "motivo"  Registra la votación del público o, sin votos, una decisión editorial explícita.', async (args) => {
  const { recordVote } = await import('./lib/continuity');
  const [series, episode, winner] = args;
  const editorial = args.includes('--editorial');
  const v = recordVote(series, { episode, winner, tally: flag(args, 'tally'), note: flag(args, 'note'), by: flag(args, 'by') ?? 'cli', source: editorial ? 'editorial' : 'publico' });
  console.log(`${editorial ? 'Decisión EDITORIAL (sin votos del público)' : 'Voto del público'} registrada: ${v.episode} → ${v.winner}. La continuidad de ${series} se actualizó.`);
  return 0;
});

command('mode', 'mode <serie> [interactiva|lineal|antologia|independiente --by nombre]  Muestra o cambia la modalidad narrativa de la serie (y el estado de la serie interactiva).', async (args) => {
  const { narrativeModeInfo, setNarrativeMode, NARRATIVE_MODES } = await import('./lib/narrative-mode');
  const { interactiveStatus } = await import('./lib/interactive');
  const [series, mode] = args;
  if (!series) throw new Error('Uso: mode <serie> [modalidad --by nombre]');
  const info = mode ? setNarrativeMode(series, mode, flag(args, 'by') ?? '') : narrativeModeInfo(series);
  console.log(`${series}: ${NARRATIVE_MODES[info.mode].label} (${info.origin === 'serie' ? `fijada por ${info.setBy ?? '?'}` : info.origin === 'canal' ? 'por el canal «el-publico-decide»' : 'por defecto'}). ${NARRATIVE_MODES[info.mode].description}`);
  const st = interactiveStatus(series);
  if (st) console.log(`Estado: ${st.label}. ${st.detail}`);
  return 0;
});

command('archive', 'archive <serie> --by nombre [--reason "…"] | archive --all --by nombre [--reason "…"] | archive --list  Archiva series: dejan de aparecer en producción, revisión, lotes y selección, y no pueden gastar. No borra nada.', async (args) => {
  const { archiveSeries, archiveAllSeries, archivedSeriesView, activeSeriesIds } = await import('./lib/series-admin');
  if (args.includes('--list') || args.length === 0) {
    const v = archivedSeriesView();
    console.log(`Activas: ${activeSeriesIds().join(', ') || '(ninguna)'}`);
    if (!v.series.length) console.log('No hay series archivadas.');
    for (const a of v.series) console.log(`🗄 ${a.series} — ${a.title}: archivada por ${a.by} (${a.at.slice(0, 10)})${a.reason ? ` — ${a.reason}` : ''}. Conserva ${a.episodes} episodio(s), ${a.scripts} guion(es), ${a.productions} producción(es), ${a.ideasPending} idea(s) pendiente(s).`);
    return 0;
  }
  const by = flag(args, 'by') ?? '';
  const reason = flag(args, 'reason');
  if (args.includes('--all')) {
    const r = archiveAllSeries(by, reason);
    console.log(r.length ? `Archivadas: ${r.map((e) => e.series).join(', ')}. No se borró nada; se restauran con "factory restore <serie> --by nombre".` : 'No había series activas.');
    return 0;
  }
  const e = archiveSeries(args[0], by, reason);
  console.log(`Archivada ${e.series} (${e.title}). No se borró nada; se restaura con "factory restore ${e.series} --by nombre".`);
  return 0;
});

command('restore', 'restore <serie> --by nombre  Restaura una serie archivada con sus episodios, guiones, producciones e ideas tal como estaban.', async (args) => {
  const { restoreSeries } = await import('./lib/series-admin');
  const r = restoreSeries(args[0] ?? '', flag(args, 'by') ?? '');
  console.log(`Restaurada ${r.series}.`);
  return 0;
});

command('poll', 'poll add <serie> <episodio> --platform instagram|facebook|tiktok|youtube --a N --b N --source "url o dónde se contó" --by nombre | poll close <serie> <episodio> --by nombre | poll reopen <serie> <episodio> --by nombre --reason "…" | poll status <serie>  Encuesta real del público (recuento por plataforma). Empate o cero votos: la serie sigue detenida.', async (args) => {
  const { recordPollCount, closePoll, reopenPoll, loadPolls, pollTotals, interactiveStatus } = await import('./lib/interactive');
  const [sub, series, episode] = args;
  if (sub === 'add') {
    const p = recordPollCount(series, episode, { platform: flag(args, 'platform') ?? '', A: flag(args, 'a'), B: flag(args, 'b'), source: flag(args, 'source') ?? '', by: flag(args, 'by') ?? '' });
    const t = pollTotals(p.counts);
    console.log(`Recuento guardado. Total parcial de ${episode}: A ${t.A} / B ${t.B} (${p.counts.map((c) => c.platform).join(', ')}). Cierra la encuesta cuando termine: poll close.`);
  } else if (sub === 'close') {
    const r = closePoll(series, episode, flag(args, 'by') ?? '');
    const t = pollTotals(r.poll.counts);
    console.log(r.result === 'ganador' ? `Encuesta cerrada: ganó ${r.vote!.winner} (${t.A}–${t.B}). Voto del público registrado; la memoria incorpora sus consecuencias.` : `Encuesta cerrada SIN ganador (${r.result === 'empate' ? `empate ${t.A}–${t.B}` : 'cero votos'}): la serie sigue detenida. No se registra ningún voto.`);
  } else if (sub === 'reopen') {
    reopenPoll(series, episode, flag(args, 'by') ?? '', flag(args, 'reason') ?? '');
    console.log(`Encuesta de ${episode} reabierta; el voto anterior queda anulado y los borradores basados en él, invalidados.`);
  } else if (sub === 'status') {
    for (const p of loadPolls(series)) {
      const t = pollTotals(p.counts);
      console.log(`${p.episode}: A ${t.A} / B ${t.B} · ${p.closed ? `cerrada (${p.closed.result}${p.closed.winner ? ' ' + p.closed.winner : ''})` : 'abierta'} · ${p.counts.map((c) => `${c.platform} ${c.A}/${c.B}`).join(', ')}`);
    }
    const st = interactiveStatus(series);
    if (st) console.log(`Estado: ${st.label}. ${st.detail}`);
  } else throw new Error('Uso: poll add|close|reopen|status');
  return 0;
});

command('idea', 'idea add <serie> "texto" [--notes "…"] [--priority N] | idea list [--all] | idea discard <id>  Cola de ideas para los lotes.', async (args) => {
  const { addIdea, loadIdeas, setIdeaStatus } = await import('./lib/batch');
  const [sub, a, b] = args;
  if (sub === 'add') {
    const it = addIdea(a, b ?? '', flag(args, 'by') ?? 'cli', { notes: flag(args, 'notes'), priority: flag(args, 'priority') ? Number(flag(args, 'priority')) : undefined, durationTarget: flag(args, 'duration') ? Number(flag(args, 'duration')) : undefined });
    console.log(`Idea ${it.id} añadida a ${it.series}.`);
  } else if (sub === 'list') {
    for (const i of loadIdeas().filter((x) => args.includes('--all') || x.status === 'pending')) console.log(`${i.id} ${i.status.padEnd(14)} ${i.series.padEnd(16)} ${i.idea.slice(0, 90)}${i.production ? ` → ${i.production}` : ''}`);
  } else if (sub === 'discard') console.log(`Idea ${setIdeaStatus(a, 'discarded').id} descartada.`);
  else throw new Error('Uso: idea add|list|discard');
  return 0;
});

command('daily', 'daily [--count 3|5|10] [--dry-run] [--if-due]  Lote diario: toma ideas de la cola, escribe, produce y se detiene en cada aprobación. --if-due: solo si el calendario está activado, ya pasó la hora y hoy no se lanzó (para cron).', async (args) => {
  const { runBatch, dueNow } = await import('./lib/batch');
  const { isPaused } = await import('./lib/control');
  if (args.includes('--if-due') && isPaused()) {
    console.log('Fábrica en pausa: no se lanza el lote.');
    return 0;
  }
  if (args.includes('--if-due') && !dueNow()) {
    console.log('Calendario desactivado, todavía no es la hora o el lote de hoy ya se lanzó.');
    return 0;
  }
  const r = await runBatch({ count: flag(args, 'count') ? Number(flag(args, 'count')) : undefined, dryRun: args.includes('--dry-run'), by: flag(args, 'by') ?? 'cli' });
  for (const s of r.skipped) console.log(`  ⚠ ${s}`);
  if (!args.includes('--dry-run')) console.log(`Lote: ${r.created.length} producción(es) creadas. ${r.results.filter((x) => x.status === 'ready').length} listas para revisión final, ${r.results.filter((x) => x.status === 'waiting').length} esperando aprobación o material, ${r.results.filter((x) => x.status === 'failed').length} con fallos, ${r.results.filter((x) => x.status === 'active').length} detenidas en el límite «stopAfter».`);
  return 0;
});

command('doctor', 'doctor [--online] [--panel http://127.0.0.1:4310]  Diagnóstico de la instalación (herramientas, dependencias, claves sin mostrarlas, límites, datos). --online prueba las claves con endpoints gratuitos.', async (args) => {
  const { doctor, formatDoctor } = await import('./lib/doctor');
  const c = await doctor({ online: args.includes('--online'), panelUrl: flag(args, 'panel') });
  if (args.includes('--json')) console.log(JSON.stringify(c, null, 2));
  else console.log(formatDoctor(c));
  return c.some((x) => x.level === 'fail') ? 1 : 0;
});

command('pause', 'pause [--reason "…"]  Pausa la fábrica: las producciones terminan la etapa actual y se detienen; los lotes no empiezan nuevas.', async (args) => {
  const { setPaused } = await import('./lib/control');
  setPaused(true, flag(args, 'by') ?? 'cli', flag(args, 'reason'));
  console.log('Fábrica en PAUSA.');
  return 0;
});

command('resume', 'resume  Quita la pausa. Las producciones detenidas siguen con "run <id>" o con «Iniciar» en el panel.', async (args) => {
  const { setPaused } = await import('./lib/control');
  setPaused(false, flag(args, 'by') ?? 'cli');
  console.log('Fábrica reanudada.');
  return 0;
});

command('schedule', 'schedule check  Valida config/schedule.json y muestra el plan del próximo lote.', async () => {
  const { loadSchedule, checkSchedule, planBatch, creditsToday } = await import('./lib/batch');
  const s = loadSchedule();
  const e = checkSchedule(s);
  for (const x of e) console.log(`  ✖ ${x}`);
  console.log(`Programación ${s.enabled ? 'ACTIVADA' : 'desactivada'}: ${s.perDay} video(s) a las ${s.runAt} (${s.timezone}). Gasto automático: ${s.budget.maxCreditsPerEpisode} créditos/episodio, ${s.budget.maxCreditsPerDay}/día${s.budget.setBy ? ` (autorizó ${s.budget.setBy})` : ' (sin autorizar: pedirá aprobación)'}. Hoy: ${Math.round(creditsToday())} créditos.`);
  for (const p of planBatch(s.perDay, s)) console.log(`  · ${p.idea.series}: ${p.idea.idea.slice(0, 90)}`);
  return e.length ? 1 : 0;
});

command('reject', 'reject <producción> --reason "…" [--by nombre]  Rechaza y archiva una producción (no borra nada).', async (args) => {
  const { reject } = await import('./lib/production');
  const st = reject(args[0], flag(args, 'by') ?? 'cli', flag(args, 'reason') ?? '');
  if (st.brief.ideaId) (await import('./lib/batch')).setIdeaStatus(st.brief.ideaId, 'discarded');
  console.log(`${st.id} rechazada y archivada.`);
  return 0;
});

command('revise', 'revise <producción> --notes "…" [--by nombre]  El guionista corrige el guion con tus notas y se reabren las etapas.', async (args) => {
  const { revise } = await import('./lib/production');
  const r = await revise(args[0], flag(args, 'by') ?? 'cli', flag(args, 'notes') ?? '');
  for (const e of r.errors) console.log(`  ✖ ${e}`);
  console.log(r.ok ? `Guion corregido (${r.usd.toFixed(4)} USD). Continúa con: npm run -s factory -- run ${args[0]}` : 'No se pudo corregir el guion.');
  return r.ok ? 0 : 1;
});

command('memory', 'memory <serie> [--json] | memory add <serie> <tipo> \'{json}\' [--by nombre]  Memoria narrativa (canon, borradores, hipótesis) o añade un hecho manual.', async (args) => {
  const { buildMemory, memoryForPrompt, upsertManual, FACT_KEYS } = await import('./lib/memory');
  if (args[0] === 'add') {
    const [, series, key, json] = args;
    if (!FACT_KEYS.includes(key as (typeof FACT_KEYS)[number])) throw new Error(`Tipo: ${FACT_KEYS.join(', ')}`);
    upsertManual(series, key as (typeof FACT_KEYS)[number], { ...JSON.parse(json), by: flag(args, 'by') ?? 'cli' });
    console.log(`Hecho manual añadido a ${series}/${key}.`);
    return 0;
  }
  const m = buildMemory(args[0]);
  console.log(args.includes('--json') ? JSON.stringify(m, null, 2) : memoryForPrompt(m, { includeDraft: true }));
  return 0;
});

command('repetition', 'repetition <guion.script.json>  Compara un guion con los episodios anteriores de su serie (sin costo).', async (args) => {
  const { loadScripts } = await import('./lib/continuity');
  const { buildMemory } = await import('./lib/memory');
  const { repetitionAgainst, repetitionSummary } = await import('./lib/repetition');
  const s = readJson<import('./lib/script').ScriptDef>(path.resolve(ROOT, args[0]));
  const series = readJson<import('../src/engine/types').SeriesDef>(path.join(ROOT, 'series', s.series, 'series.json'));
  const reps = repetitionAgainst(s, loadScripts(s.series), { series, signature: buildMemory(s.series).signatureMotifs });
  if (!reps.length) console.log('No hay episodios anteriores con guion estructurado.');
  for (const r of reps) console.log(repetitionSummary(r));
  return reps.some((r) => r.level === 'alta') ? 2 : 0;
});

command('critique', 'critique <guion.script.json> [--force] [--json]  Crítico narrativo independiente (gasta solo si config/agents.json lo autoriza). Sin presupuesto, muestra las comprobaciones gratuitas.', async (args) => {
  const { critiqueScript } = await import('./lib/critic');
  const r = await critiqueScript(args[0], { force: args.includes('--force'), log: (m) => console.log(m) });
  if (args.includes('--json')) {
    console.log(JSON.stringify(r, null, 2));
    return 0;
  }
  for (const d of r.deterministic) console.log(`[${d.severity}] ${d.code}: ${d.text}`);
  if (!r.critique) {
    console.log(`Crítico no ejecutado: ${r.skipped}`);
    return r.deterministic.some((d) => d.severity === 'blocking') ? 1 : 0;
  }
  const c = r.critique;
  console.log(`\n${c.total}/100 → ${c.verdict.toUpperCase()} · ${c.reasons.join(' ')}`);
  for (const [k, v] of Object.entries(c.scores)) console.log(`  ${k}: ${v.score}/${v.max}`);
  for (const f of c.findings) console.log(`  [${f.severity}] ${f.scenes.join(',')} ${f.evidence} → ${f.fix}`);
  return c.verdict === 'aprobado' ? 0 : 1;
});

command('review', 'review <guion.script.json> [--production id] [--no-correct]  Crítico + correcciones automáticas (máx. config/agents.json → review.maxCorrectionCycles).', async (args) => {
  const { reviewAndCorrect } = await import('./lib/review');
  const run = await reviewAndCorrect(args[0], { production: flag(args, 'production'), allowCorrections: !args.includes('--no-correct'), log: (m) => console.log(m) });
  console.log(`Resultado: ${run.outcome} — ${run.note}`);
  return run.outcome === 'aprobado' ? 0 : 1;
});

command('issues', 'issues <guion.script.json> [--production id] [--json]  Seguimiento de hallazgos: problema, escenas, corrección aplicada, evidencia y estado.', async (args) => {
  const { loadReview, listVersions } = await import('./lib/review');
  const r = loadReview(args[0], flag(args, 'production'));
  const issues = r.issues ?? [];
  if (args.includes('--json')) {
    console.log(JSON.stringify({ issues, versions: listVersions(args[0]) }, null, 2));
    return 0;
  }
  if (!issues.length) console.log('Sin hallazgos con seguimiento (se crean al ejecutar «review»).');
  for (const i of issues)
    console.log(`${i.status === 'resuelto' ? '✓' : '•'} ${i.id} [${i.severity} · ${i.source}] ${i.scenes.join(',') || 'general'} — ${i.problem.slice(0, 200)}\n    corrección: ${i.appliedFix ?? '—'}\n    evidencia: ${i.evidence ?? '—'}${i.reopened ? `\n    reapareció ${i.reopened} vez/veces` : ''}`);
  const v = listVersions(args[0]);
  if (v.length) console.log(`\nVersiones: ${v.map((x) => `v${x.n}${x.critique ? ` ${x.critique.total}/100${x.critique.blocking ? ' (bloq.)' : ''}` : ''}`).join(' · ')}`);
  return 0;
});

command('restore-version', 'restore-version <guion.script.json> <vN | ruta del historial> --by nombre  Recupera una versión archivada (guion y memoria); su evaluación sale de la caché.', async (args) => {
  const { restoreScriptVersion, listVersions } = await import('./lib/review');
  const want = args[1] ?? '';
  const v = /^v?\d+$/.test(want) ? listVersions(args[0]).find((x) => x.n === Number(want.replace('v', '')))?.file : want;
  if (!v) throw new Error(`No existe la versión ${want}.`);
  const { listProductions, restoreVersionInProduction } = await import('./lib/production');
  const file = path.relative(ROOT, path.resolve(args[0] ?? '')).split(path.sep).join('/');
  const prod = listProductions().find((p) => p.files.script === file && !p.rejected);
  const r = prod ? await restoreVersionInProduction(prod.id, v, flag(args, 'by') ?? '') : await restoreScriptVersion(args[0], v, flag(args, 'by') ?? '');
  console.log(`Recuperada ${r.restored}. La versión que había quedó archivada en ${r.archivedCurrent}.${prod ? ` Producción ${prod.id}: etapas reabiertas desde la revisión.` : ''}`);
  return 0;
});

command('produce-script', 'produce-script <guion.script.json> [--by nombre] [--run]  «Producir video» con un guion existente: crea (o reutiliza) su producción sin volver a escribirlo ni cobrar por ello.', async (args) => {
  const { productionForScript, runProduction } = await import('./lib/production');
  const { st, created } = productionForScript(args[0], flag(args, 'by') ?? 'cli');
  console.log(`${created ? 'Producción creada' : 'Ya existía la producción'}: ${st.id}`);
  if (args.includes('--run')) {
    const r = await runProduction(st.id);
    console.log(`Estado: ${r.status} · etapa ${r.currentStage ?? '—'}: ${r.currentStage ? r.stages[r.currentStage].note ?? '' : ''}`);
  }
  return 0;
});

// ---------------------------------------------------------------------------
// Estudio narrativo, etapa B: director creativo, director audiovisual, género, veracidad, audiencia
// ---------------------------------------------------------------------------

const printFindings = (fs_: { severity: string; code: string; text: string }[]) => {
  for (const f of fs_) console.log(`[${f.severity}] ${f.code}: ${f.text}`);
  if (!fs_.length) console.log('Sin observaciones.');
};

command('av-review', 'av-review <guion.script.json> [--json]  Director audiovisual (gratis): planos, ritmo, movimiento, expresiones, narración↔imagen, silencios, sonido, subtítulos, estética y recursos que faltan.', async (args) => {
  const { avReviewFile } = await import('./lib/av-director');
  const r = avReviewFile(args[0]);
  if (args.includes('--json')) console.log(JSON.stringify(r, null, 2));
  else {
    console.log(`Planos: ${r.stats.shots} · ~${r.stats.estDuration} s estimados · plano medio ${r.stats.avgShot} s · silencios ${r.stats.silences}`);
    printFindings(r.findings);
  }
  return r.findings.some((f) => f.severity === 'blocking') ? 1 : 0;
});

command('genre', 'genre <serie> | genre check <guion.script.json>  Criterios de retención del género de la serie (config/generos.json) o su comprobación sobre un guion (gratis).', async (args) => {
  const { genreOf, genreForPrompt, retentionCheck } = await import('./lib/genres');
  if (args[0] === 'check') {
    const { loadScripts } = await import('./lib/continuity');
    const s = readJson<import('./lib/script').ScriptDef>(path.resolve(ROOT, args[1]));
    const prev = loadScripts(s.series).filter((p) => p.id !== s.id && (p.number ?? 0) < (s.number ?? 1e9));
    const f = retentionCheck(s, prev, genreOf(s.series));
    console.log(`Género: ${genreOf(s.series).id}`);
    printFindings(f);
    return f.some((x) => x.severity === 'blocking') ? 1 : 0;
  }
  console.log(genreForPrompt(args[0]));
  return 0;
});

command('claims', 'claims check <guion.script.json> | claims verify <guion.script.json> <id> --by nombre [--note "…"]  Revisión factual: afirmaciones, tipos y fuentes (la fábrica no lee fuentes externas: verifica una persona).', async (args) => {
  const { factualCheck, verifyClaim, needsFactual } = await import('./lib/factual');
  if (args[0] === 'verify') {
    const s = verifyClaim(args[1], args[2], flag(args, 'by') ?? '', flag(args, 'note'));
    console.log(`Afirmación ${args[2]} verificada por ${flag(args, 'by')}. Pendientes: ${(s.claims ?? []).filter((c) => c.kind === 'hecho' && !c.verifiedBy).length}.`);
    return 0;
  }
  const s = readJson<import('./lib/script').ScriptDef>(path.resolve(ROOT, args[1] ?? args[0]));
  console.log(`Revisión factual ${needsFactual(s) ? 'obligatoria' : 'no obligatoria (ficción)'} · ${s.claims?.length ?? 0} afirmación(es), ${s.sources?.length ?? 0} fuente(s).`);
  for (const c of s.claims ?? []) console.log(`  ${c.id} [${c.kind}${c.verifiedBy ? ', verificada por ' + c.verifiedBy : ''}] ${c.text}`);
  const f = factualCheck(s);
  printFindings(f);
  return f.some((x) => x.severity === 'blocking') ? 1 : 0;
});

command('plan', 'plan <serie> [--json] | plan check <serie> <temporada> | plan draft <serie> --season N --episodes 6 [--idea "…"] --by nombre | plan approve <serie> <temporada> --by nombre | plan import <serie> <archivo.json> --season N --by nombre  Director creativo: planes de temporada (el borrador con la API gasta solo si el director está activado).', async (args) => {
  const d = await import('./lib/director');
  const sub = args[0];
  if (sub === 'check') {
    const p = d.loadPlan(args[1], Number(args[2]));
    if (!p) throw new Error('No existe ese plan.');
    const f = d.checkSeasonPlan(p);
    printFindings(f);
    return f.some((x) => x.severity === 'blocking') ? 1 : 0;
  }
  if (sub === 'draft') {
    const r = await d.draftSeasonPlan(args[1], { season: Number(flag(args, 'season') ?? 1), episodes: Number(flag(args, 'episodes') ?? 6), idea: flag(args, 'idea'), by: flag(args, 'by') ?? 'cli', log: (m) => console.log(m) });
    printFindings(r.findings);
    console.log(`Borrador: ${r.file} · ${r.usd.toFixed(4)} USD. Revísalo y apruébalo con "factory plan approve ${args[1]} ${r.plan.season} --by <nombre>".`);
    return 0;
  }
  if (sub === 'approve') {
    const p = d.approvePlan(args[1], Number(args[2]), flag(args, 'by') ?? '', flag(args, 'note'));
    console.log(`Plan de la temporada ${p.season} aprobado por ${p.approvedBy}.`);
    return 0;
  }
  if (sub === 'import') {
    const raw = readJson<Record<string, unknown>>(path.resolve(ROOT, args[2]));
    const p = d.normalizePlan(raw, args[1], Number(flag(args, 'season') ?? raw.season ?? 1), 'manual');
    p.createdBy = flag(args, 'by') ?? 'cli';
    const file = d.savePlan(p);
    printFindings(d.checkSeasonPlan(p));
    console.log(`Plan guardado como borrador en ${file}.`);
    return 0;
  }
  const plans = d.listPlans(sub);
  if (args.includes('--json')) console.log(JSON.stringify(plans, null, 2));
  else if (!plans.length) console.log('Sin planes de temporada.');
  for (const p of args.includes('--json') ? [] : plans) {
    console.log(`T${p.season} «${p.title}» · ${p.status}${p.approvedBy ? ' por ' + p.approvedBy : ''} · ${p.episodes.length} episodios · ${p.mysteries.length} misterios`);
    for (const e of p.episodes) console.log(`  ep ${e.number} ${e.title}: ${e.purpose}`);
  }
  return 0;
});

command('idea-check', 'idea-check <serie> "idea"  ¿La idea repite algo ya contado o en cola? (gratis, antes de pagar al guionista)', async (args) => {
  const { ideaSimilarity } = await import('./lib/director');
  const r = ideaSimilarity(args[0], args[1] ?? '');
  console.log(`Idea ${r.level.toUpperCase()}`);
  for (const m of r.matches) console.log(`  ${Math.round(m.score * 100)} % · ${m.kind} ${m.against}: ${m.text.slice(0, 120)}`);
  return r.level === 'repetida' ? 2 : 0;
});

command('allow-repeat', 'allow-repeat <producción> --by nombre  Autoriza escribir una idea parecida a otra ya contada (variación deliberada).', async (args) => {
  const { allowRepeat } = await import('./lib/production');
  allowRepeat(args[0], flag(args, 'by') ?? '');
  console.log('Autorizado. Reanuda con "factory run".');
  return 0;
});

command('audience', 'audience <serie> [--json]  Métricas reales importadas de la serie, por plataforma, y mayores caídas de retención (sin inventar ni atribuir causas).', async (args) => {
  const { audienceInsights, audienceForPrompt } = await import('./lib/director');
  console.log(args.includes('--json') ? JSON.stringify(audienceInsights(args[0]), null, 2) : audienceForPrompt(args[0]));
  return 0;
});

command('agents', 'agents [--json]  Agentes de pago (director, crítico, correcciones): activación, modelo, presupuesto compartido y gasto real.', async (args) => {
  const { loadAgentsConfig, agentSpend, canSpend, PAID_AGENTS, AGENT_LABELS } = await import('./lib/agents');
  const cfg = loadAgentsConfig();
  const sp = agentSpend();
  if (args.includes('--json')) {
    console.log(JSON.stringify({ cfg, spend: sp }, null, 2));
    return 0;
  }
  console.log(`Presupuesto compartido: ${cfg.shared.maxUsdPerDay} USD/día, ${cfg.shared.maxUsdPerMonth} USD/mes · gastado hoy ${sp.totalToday.toFixed(4)}, este mes ${sp.totalMonth.toFixed(4)} (todos los agentes).`);
  console.log(`Revisión: mínimo ${cfg.review.minScore}/100, máx. ${cfg.review.maxCorrectionCycles} ciclos de corrección.`);
  for (const a of PAID_AGENTS) console.log(`  ${AGENT_LABELS[a]}: ${cfg.agents[a].enabled ? 'activo' : 'desactivado'} · ${cfg.agents[a].model} · tope ${cfg.agents[a].maxUsdPerCall} USD/llamada · ${canSpend(a, cfg) ?? 'puede gastar'}`);
  return 0;
});

command('prueba-integral', 'prueba-integral [--panel http://127.0.0.1:4310] [--tests]  Prueba posterior al despliegue, sin gasto: doctor, episodios, estimación sin red, comprobaciones gratuitas de cada guion, rutas del panel y (con --tests) npm test. Informe en data/logs/.', async (args) => {
  const { pruebaIntegral } = await import('./lib/prueba-integral');
  const r = await pruebaIntegral({ panel: flag(args, 'panel'), tests: args.includes('--tests'), log: (m) => console.log(m) });
  console.log(`\n${r.ok ? 'TODO CORRECTO' : 'HAY FALLOS'} · informe: ${r.file}`);
  return r.ok ? 0 : 1;
});

command('structure', 'structure list <serie> | show <archivo> | approve <archivo> --by nombre | check <guion.script.json>  Estructuras narrativas previas al guion (data/estructuras/): ver, aprobar a mano o comprobar la de un guion. Gratis.', async (args) => {
  const { loadStructure, approveStructure, structureDir } = await import('./lib/writer');
  const { checkOutline, outlineForReview, scriptFollowsOutline } = await import('./lib/outline');
  const [sub, target] = args;
  const show = (f: { code: string; severity: string; text: string }[]) => f.forEach((x) => console.log(`  ${x.severity === 'blocking' ? '✖' : x.severity === 'major' ? '⚠' : '·'} ${x.code}: ${x.text}`));
  if (sub === 'list') {
    const dir = structureDir(target ?? '');
    if (!fs.existsSync(dir)) return console.log('Sin estructuras guardadas.'), 0;
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json'))) {
      const st = loadStructure(path.join(dir, f))!;
      console.log(`${path.relative(ROOT, path.join(dir, f)).split(path.sep).join('/')} · ${st.approved ? `aprobada${st.approvedBy ? ` por ${st.approvedBy}` : ''}` : 'SIN APROBAR'} · ${st.critique ? `${st.critique.total}/100 ${st.critique.verdict}` : st.skipped ?? 'sin crítico'} · ${st.idea.slice(0, 60)}`);
    }
    return 0;
  }
  if (sub === 'show' || sub === 'approve') {
    const file = path.resolve(ROOT, target ?? '');
    if (sub === 'approve') {
      const st = approveStructure(path.relative(ROOT, file), flag(args, 'by') ?? '');
      console.log(`Estructura aprobada por ${st.approvedBy}. Al continuar la producción se escribe el guion con ella, sin volver a pagarla.`);
      return 0;
    }
    const st = loadStructure(file);
    if (!st) throw new Error(`No existe ${target}.`);
    console.log(outlineForReview(st.outline));
    show(checkOutline(st.outline, { series: st.series }));
    if (st.critique) console.log(`Crítico: ${st.critique.total}/100 ${st.critique.verdict}. ${st.critique.summary}`), st.critique.findings.forEach((x) => console.log(`  [${x.severity} · ${x.kind}] ${x.evidence} → ${x.fix}`));
    return 0;
  }
  if (sub === 'check') {
    const s = readJson<ScriptDef>(path.resolve(ROOT, target ?? ''));
    if (!s.outline) return console.log('Este guion no tiene estructura narrativa (guiones anteriores a la V1.0 o escritos a mano).'), 0;
    console.log(outlineForReview(s.outline));
    const f = [...checkOutline(s.outline, { series: s.series }), ...scriptFollowsOutline(s)];
    show(f);
    console.log(f.some((x) => x.severity === 'blocking') ? 'Con contradicciones bloqueantes.' : 'Sin contradicciones bloqueantes.');
    return f.some((x) => x.severity === 'blocking') ? 2 : 0;
  }
  throw new Error('Uso: structure list <serie> | show <archivo> | approve <archivo> --by nombre | check <guion>');
});
