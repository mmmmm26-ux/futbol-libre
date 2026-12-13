/** Resuelve episodio + audios reales -> public/generated/<ep>/timeline.json */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildTimeline } from './lib/build-timeline';
import { loadManifest, loadProject } from './lib/project';

export function writeTimeline(episodeArg?: string) {
  const p = loadProject(episodeArg);
  const tl = buildTimeline(p.series, p.episode, loadManifest(p));
  const out = path.join(p.genAbs, 'timeline.json');
  fs.writeFileSync(out, JSON.stringify(tl));
  console.log(`Timeline: ${tl.duration.toFixed(2)}s, ${tl.durationInFrames} frames, ${tl.shots.length} planos`);
  for (const s of tl.scenes) console.log(`  ${s.id.padEnd(16)} ${s.start.toFixed(2).padStart(6)} -> ${s.end.toFixed(2)}`);
  const t = p.episode.targetDuration;
  if (t && (tl.duration < t.min || tl.duration > t.max)) {
    console.warn(`  ATENCIÓN: duración ${tl.duration.toFixed(1)}s fuera del objetivo ${t.min}-${t.max}s`);
  }
  // índice de episodios disponibles para Remotion
  const idxPath = path.join(p.genAbs, '..', 'index.json');
  const idx: Record<string, string> = fs.existsSync(idxPath) ? JSON.parse(fs.readFileSync(idxPath, 'utf8')) : {};
  idx[p.episode.id] = `${p.genRel}/timeline.json`;
  fs.writeFileSync(idxPath, JSON.stringify(idx, null, 2));
  return { p, tl };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  writeTimeline(process.argv[2]);
}
