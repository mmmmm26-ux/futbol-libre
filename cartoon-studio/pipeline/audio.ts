/**
 * Genera todo el audio de un episodio con ElevenLabs y lo procesa con FFmpeg:
 *   - voces (TTS con marcas de tiempo por carácter -> subtítulos + lip-sync)
 *   - efectos de sonido
 *   - música de suspenso a la medida exacta de cada cue del timeline
 * Usa caché por hash: solo regenera lo que cambió en el JSON.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { music, soundEffect, textToSpeech } from './lib/elevenlabs';
import { ffprobeDuration, processAudio } from './lib/ffmpeg';
import { loadManifest, loadProject, saveManifest, type Project } from './lib/project';
import { musicCueSpans } from './lib/build-timeline';
import type { AudioManifest } from '../src/engine/types';

import { appendLedger } from './lib/ledger';
import { loadLocalSecrets } from './lib/secrets';
import { estimateCredits, loadPricing } from './lib/pricing';
import { lineJob, MIN_MUSIC_MS, musicHash, planAudio, sfxHash, type PlanItem } from './lib/audio-plan';
import { onUsage, type UsageMeta } from './lib/elevenlabs';
import { PUBLIC } from './lib/project';
import { requireActiveSeries } from './lib/series-archive';

let lastUsage: UsageMeta | null = null;
onUsage((u) => (lastUsage = u));

/** Copia un audio ya pagado de otro episodio (mismo hash) en vez de regenerarlo. */
function reuse(p: Project, m: AudioManifest, item: PlanItem): boolean {
  if (item.status !== 'reuse' || !item.reuseFrom) return false;
  const [ep, file] = item.reuseFrom.split('/');
  const src = path.join(PUBLIC, 'generated', ep, item.kind === 'lines' ? 'voice' : item.kind, file);
  const other = JSON.parse(fs.readFileSync(path.join(PUBLIC, 'generated', ep, 'manifest.json'), 'utf8')) as AudioManifest;
  const prev = Object.values(other[item.kind]).find((a) => a.hash === item.hash);
  if (!prev || !fs.existsSync(src)) return false;
  const dir = path.join(p.genAbs, item.kind === 'lines' ? 'voice' : item.kind);
  fs.mkdirSync(dir, { recursive: true });
  const out = path.join(dir, `${item.id}-${item.hash}.wav`);
  fs.copyFileSync(src, out);
  m[item.kind][item.id] = { ...prev, file: `${p.genRel}/${path.basename(dir)}/${path.basename(out)}` };
  appendLedger({ provider: 'local', episode: p.episode.id, kind: item.kind, item: item.id, action: 'reuse', units: item.units, unitType: item.unitType });
  console.log(`  ${item.kind} ${item.id}: reutilizado de ${item.reuseFrom} (sin costo)`);
  return true;
}

function record(p: Project, item: PlanItem, model?: string) {
  const pricing = loadPricing();
  appendLedger({
    provider: 'elevenlabs',
    episode: p.episode.id,
    kind: item.kind,
    item: item.id,
    action: 'generate',
    units: item.units,
    unitType: item.unitType,
    model,
    apiHeaders: lastUsage?.headers,
    estimatedCredits: estimateCredits(pricing, item),
  });
  lastUsage = null;
}

/**
 * Límite de gasto: si FACTORY_MAX_CREDITS está definido y lo pendiente lo supera,
 * no se hace ninguna llamada de pago.
 */
function enforceBudget(p: Project, plan: PlanItem[], kinds: string[]) {
  const max = process.env.FACTORY_MAX_CREDITS ? Number(process.env.FACTORY_MAX_CREDITS) : null;
  const pricing = loadPricing();
  const pending = plan.filter((i) => i.status === 'generate' && kinds.includes(i.kind));
  const credits = pending.reduce((a, i) => a + estimateCredits(pricing, i), 0);
  if (pending.length) console.log(`  pendiente de generar: ${pending.length} audios, ~${Math.round(credits)} créditos estimados`);
  if (max !== null && credits > max) {
    throw new Error(
      `Presupuesto excedido: se necesitan ~${Math.round(credits)} créditos y el límite aprobado es ${max}. ` +
        'No se hizo ninguna llamada de pago. Aprueba más presupuesto o recorta el episodio.',
    );
  }
}

async function generateLines(p: Project, m: AudioManifest, plan: PlanItem[]) {
  const dir = path.join(p.genAbs, 'voice');
  fs.mkdirSync(dir, { recursive: true });
  for (const item of plan.filter((i) => i.kind === 'lines')) {
    const line = p.episode.lines[item.id];
    const j = lineJob(p, item.id, line);
    if (item.status === 'cached') {
      console.log(`  voz ${item.id}: en caché (${m.lines[item.id].duration.toFixed(2)}s)`);
      continue;
    }
    if (reuse(p, m, item)) continue;
    console.log(`  voz ${item.id}: generando con ElevenLabs (${p.series.cast[line.speaker].name})...`);
    const { audio, chars } = await textToSpeech(j.req);
    record(p, item, j.req.model);
    const raw = path.join(dir, `${item.id}.raw.mp3`);
    fs.writeFileSync(raw, audio);
    const out = path.join(dir, `${item.id}-${j.hash}.wav`);
    processAudio({
      input: raw,
      output: out,
      chain: j.chain,
      lufs: -16,
      padEnd: j.fx === 'phone_ghost' || j.fx === 'tomb_voice' ? 1.0 : j.fx === 'field_phone' ? 0.4 : 0,
    });
    const duration = ffprobeDuration(out);
    const scaled = j.tempo === 1 ? chars : chars.map((c) => ({ ...c, s: c.s / j.tempo, e: c.e / j.tempo }));
    m.lines[item.id] = { file: `${p.genRel}/voice/${path.basename(out)}`, duration, hash: j.hash, chars: scaled };
    console.log(`    -> ${duration.toFixed(2)}s`);
    saveManifest(p, m);
  }
}

async function generateSfx(p: Project, m: AudioManifest, plan: PlanItem[]) {
  const dir = path.join(p.genAbs, 'sfx');
  fs.mkdirSync(dir, { recursive: true });
  for (const item of plan.filter((i) => i.kind === 'sfx')) {
    const sfx = p.episode.sfx[item.id];
    const hash = sfxHash(sfx);
    if (item.status === 'cached') {
      console.log(`  sfx ${item.id}: en caché`);
      continue;
    }
    if (reuse(p, m, item)) continue;
    console.log(`  sfx ${item.id}: generando...`);
    const buf = await soundEffect({ prompt: sfx.prompt, duration: sfx.duration, promptInfluence: sfx.promptInfluence });
    record(p, item);
    const raw = path.join(dir, `${item.id}.raw.mp3`);
    fs.writeFileSync(raw, buf);
    const out = path.join(dir, `${item.id}-${hash}.wav`);
    processAudio({ input: raw, output: out, chain: sfx.ffmpeg, lufs: -20 });
    m.sfx[item.id] = { file: `${p.genRel}/sfx/${path.basename(out)}`, duration: ffprobeDuration(out), hash };
    saveManifest(p, m);
  }
}

async function generateMusic(p: Project, m: AudioManifest) {
  const dir = path.join(p.genAbs, 'music');
  fs.mkdirSync(dir, { recursive: true });
  const { cues, timeline } = musicCueSpans(p.series, p.episode, m);
  console.log(`  duración del episodio según audios reales: ${timeline.duration.toFixed(2)}s`);
  const plan = planAudio(p, m).filter((i) => i.kind === 'music');
  enforceBudget(p, plan, ['music']);
  for (const cue of cues) {
    // 1.5 s extra de cola para el fundido de salida
    const lengthMs = Math.max(MIN_MUSIC_MS, Math.round((cue.to - cue.from + 1.5) * 1000));
    const hash = musicHash(cue.prompt, lengthMs);
    const item = plan.find((i) => i.id === cue.id)!;
    if (item.status === 'cached') {
      console.log(`  música ${cue.id}: en caché`);
      continue;
    }
    if (reuse(p, m, item)) continue;
    console.log(`  música ${cue.id}: componiendo ${(lengthMs / 1000).toFixed(1)}s...`);
    const buf = await music({ prompt: cue.prompt, lengthMs });
    record(p, item);
    const raw = path.join(dir, `${cue.id}.raw.mp3`);
    fs.writeFileSync(raw, buf);
    const out = path.join(dir, `${cue.id}-${hash}.wav`);
    processAudio({ input: raw, output: out, lufs: -18 });
    m.music[cue.id] = { file: `${p.genRel}/music/${path.basename(out)}`, duration: ffprobeDuration(out), hash };
    saveManifest(p, m);
  }
}

export async function generateAudio(episodeArg?: string, only?: string[]) {
  const p = loadProject(episodeArg);
  requireActiveSeries(p.series.id, 'generar audio');
  const m = loadManifest(p);
  console.log(`Audio de "${p.episode.title}"`);
  const want = (k: string) => !only || only.length === 0 || only.includes(k);
  const plan = planAudio(p, m);
  enforceBudget(p, plan, [want('voices') ? 'lines' : '', want('sfx') ? 'sfx' : ''].filter(Boolean));
  if (want('voices')) await generateLines(p, m, plan);
  saveManifest(p, m);
  if (want('sfx')) await generateSfx(p, m, plan);
  saveManifest(p, m);
  if (want('music')) await generateMusic(p, m);
  saveManifest(p, m);
  // limpiar crudos
  for (const sub of ['voice', 'sfx', 'music']) {
    const d = path.join(p.genAbs, sub);
    if (!fs.existsSync(d)) continue;
    for (const f of fs.readdirSync(d)) if (f.endsWith('.raw.mp3')) fs.rmSync(path.join(d, f));
  }
  return p;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  loadLocalSecrets();
  const args = process.argv.slice(2);
  const ep = args.find((a) => a.endsWith('.json'));
  const only = args.filter((a) => !a.endsWith('.json'));
  generateAudio(ep, only).catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
