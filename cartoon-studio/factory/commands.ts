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
