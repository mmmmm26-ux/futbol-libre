/**
 * Renderiza el episodio con Remotion y masteriza con FFmpeg:
 *   1. Remotion -> MP4 H.264 + AAC (mezcla de voces, efectos y música)
 *   2. FFmpeg  -> normalización de sonoridad a -14 LUFS (redes sociales), faststart
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { bundle } from '@remotion/bundler';
import { renderMedia, selectComposition } from '@remotion/renderer';
import { ffmpeg, ffprobeDuration } from './lib/ffmpeg';
import { browserExecutable } from './lib/browser';
import { ROOT, loadProject } from './lib/project';

export async function renderEpisode(episodeArg?: string) {
  const p = loadProject(episodeArg);
  const outDir = path.join(ROOT, 'out');
  fs.mkdirSync(outDir, { recursive: true });
  const raw = path.join(outDir, `${p.episode.id}.raw.mp4`);
  const final = path.join(outDir, `${p.episode.id}.mp4`);

  console.log('Empaquetando proyecto Remotion...');
  const serveUrl = await bundle({ entryPoint: path.join(ROOT, 'src/index.ts') });
  const inputProps = { episodeId: p.episode.id, timeline: null };
  const composition = await selectComposition({ serveUrl, id: 'Episode', inputProps, browserExecutable: browserExecutable() });
  console.log(`Renderizando ${composition.durationInFrames} frames (${(composition.durationInFrames / composition.fps).toFixed(1)}s) a ${composition.width}x${composition.height}...`);
  let last = -1;
  await renderMedia({
    composition,
    serveUrl,
    codec: 'h264',
    crf: 18,
    pixelFormat: 'yuv420p',
    audioCodec: 'aac',
    audioBitrate: '256k',
    outputLocation: raw,
    inputProps: composition.props,
    browserExecutable: browserExecutable(),
    concurrency: Number(process.env.CONCURRENCY ?? Math.max(1, os.cpus().length)),
    imageFormat: 'jpeg',
    jpegQuality: 92,
    onProgress: ({ progress }) => {
      const pct = Math.floor(progress * 100);
      if (pct % 5 === 0 && pct !== last) {
        last = pct;
        console.log(`  ${pct}%`);
      }
    },
  });

  console.log('Masterizando audio con FFmpeg (loudnorm -14 LUFS)...');
  ffmpeg([
    '-i', raw,
    '-c:v', 'copy',
    '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000',
    '-c:a', 'aac', '-b:a', '256k',
    '-movflags', '+faststart',
    final,
  ]);
  fs.rmSync(raw);
  console.log(`Listo: ${final} (${ffprobeDuration(final).toFixed(2)}s)`);
  return final;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  renderEpisode(process.argv[2]).catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
