/**
 * Previsualización sin costo: construye un timeline con duraciones estimadas para las voces
 * que todavía no existen (sin llamar a ElevenLabs), lo guarda como "<id>__preview" y permite
 * renderizar un animatic de baja resolución y una hoja de storyboard (un cuadro por plano).
 * Los audios que ya existen (caché) se usan tal cual; lo que falta queda en silencio.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { AudioManifest, CharTiming, Timeline } from '../../src/engine/types';
import { buildTimeline, musicCueSpans } from '../../pipeline/lib/build-timeline';
import { lineJob } from '../../pipeline/lib/audio-plan';
import { loadManifest, PUBLIC, ROOT, type Project } from '../../pipeline/lib/project';
import { SPANISH_CHARS_PER_SEC } from './validate';

const TAG = /\[[^\]]*\]/g;

/** Tiempos por carácter sintéticos: ritmo medio del español con pausas en puntuación. */
export function syntheticChars(text: string, tempo = 1): CharTiming[] {
  const clean = text.replace(TAG, '').replace(/\s+/g, ' ').trim();
  const per = 1 / (SPANISH_CHARS_PER_SEC * tempo);
  const out: CharTiming[] = [];
  let t = 0.05;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    out.push({ c, s: t, e: t + per });
    t += per;
    if (/[.!?…]/.test(c)) t += 0.35 / tempo;
    else if (/[,;:]/.test(c)) t += 0.15 / tempo;
  }
  return out;
}

export function previewManifest(p: Project): { manifest: AudioManifest; synthetic: string[] } {
  const real = loadManifest(p);
  const m: AudioManifest = { episode: p.episode.id, lines: {}, sfx: {}, music: {} };
  const synthetic: string[] = [];
  for (const [id, line] of Object.entries(p.episode.lines)) {
    const job = lineJob(p, id, line);
    const prev = real.lines[id];
    if (prev && (prev.hash === job.hash || job.legacyHashes.includes(prev.hash)) && fs.existsSync(path.join(PUBLIC, prev.file))) {
      m.lines[id] = prev;
      continue;
    }
    const chars = syntheticChars(line.ttsText ?? line.text, job.tempo);
    m.lines[id] = { file: '', duration: (chars.at(-1)?.e ?? 1) + 0.15, hash: 'preview', chars };
    synthetic.push(`lines:${id}`);
  }
  for (const [id, sfx] of Object.entries(p.episode.sfx ?? {})) {
    const prev = real.sfx[id];
    if (prev && fs.existsSync(path.join(PUBLIC, prev.file))) m.sfx[id] = prev;
    else {
      m.sfx[id] = { file: '', duration: sfx.duration ?? 3, hash: 'preview' };
      synthetic.push(`sfx:${id}`);
    }
  }
  for (const [id, mu] of Object.entries(real.music)) if (fs.existsSync(path.join(PUBLIC, mu.file))) m.music[id] = mu;
  return { manifest: m, synthetic };
}

export function previewId(p: Project) {
  return `${p.episode.id}__preview`;
}

/** Escribe public/generated/<id>__preview/timeline.json y lo registra en el índice. */
export function writePreviewTimeline(p: Project): { timeline: Timeline; synthetic: string[]; dir: string } {
  const { manifest, synthetic } = previewManifest(p);
  const { cues } = musicCueSpans(p.series, p.episode, manifest);
  const timeline = buildTimeline(p.series, p.episode, manifest, {
    allowMissingMusic: true,
    musicSpans: cues.map((c) => ({ id: c.id, prompt: c.prompt, from: c.from, to: c.to })),
  });
  const id = previewId(p);
  const dir = path.join(PUBLIC, 'generated', id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'timeline.json'), JSON.stringify(timeline));
  return { timeline, synthetic, dir };
}

/** Momentos representativos de cada plano (centro), para storyboard y control de calidad. */
export function shotSamples(tl: Timeline): { shot: string; scene: string; t: number }[] {
  return tl.shots.map((s) => ({ shot: s.id, scene: s.scene, t: Math.min(s.end - 0.05, s.start + Math.max(0.15, (s.end - s.start) * 0.55)) }));
}

/** Renderiza fotogramas sueltos de una composición Episode (un solo bundle). */
export async function renderStills(timelineId: string, times: number[], outDir: string, scale = 0.25): Promise<string[]> {
  const { bundle } = await import('@remotion/bundler');
  const { renderStill, selectComposition } = await import('@remotion/renderer');
  const { browserExecutable } = await import('../../pipeline/lib/browser');
  fs.mkdirSync(outDir, { recursive: true });
  await (await import('../../pipeline/lib/registries')).syncDataRegistries();
  const serveUrl = await bundle({ entryPoint: path.join(ROOT, 'src/index.ts') });
  const inputProps = { episodeId: timelineId, timeline: null };
  const comp = await selectComposition({ serveUrl, id: 'Episode', inputProps, browserExecutable: browserExecutable() });
  const files: string[] = [];
  for (const [i, t] of times.entries()) {
    const frame = Math.max(0, Math.min(comp.durationInFrames - 1, Math.round(t * comp.fps)));
    const output = path.join(outDir, `s${String(i + 1).padStart(3, '0')}.png`);
    await renderStill({ composition: comp, serveUrl, frame, output, inputProps: comp.props, browserExecutable: browserExecutable(), scale });
    files.push(output);
  }
  return files;
}
