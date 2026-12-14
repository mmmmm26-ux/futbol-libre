/** Renderiza fotogramas sueltos para revisión rápida: npm run still -- 3.5 12 40 (segundos) */
import path from 'node:path';
import { bundle } from '@remotion/bundler';
import { renderStill, selectComposition } from '@remotion/renderer';
import { ROOT } from './lib/project';
import { browserExecutable } from './lib/browser';
import { syncDataRegistries } from './lib/registries';

const args = process.argv.slice(2);
const outDir = process.env.STILL_DIR ?? path.join(ROOT, 'out', 'stills');
const episodeId = process.env.EPISODE_ID ?? 'dona-tere-ep01';
await syncDataRegistries();
const serveUrl = await bundle({ entryPoint: path.join(ROOT, 'src/index.ts') });
const inputProps = { episodeId, timeline: null };
const comp = await selectComposition({ serveUrl, id: process.env.COMPOSITION ?? 'Episode', inputProps, browserExecutable: browserExecutable() });
for (const a of args) {
  const frame = Math.min(comp.durationInFrames - 1, Math.round(parseFloat(a) * comp.fps));
  const output = path.join(outDir, `f${String(frame).padStart(5, '0')}.png`);
  await renderStill({ composition: comp, serveUrl, frame, output, inputProps: comp.props, browserExecutable: browserExecutable(), scale: Number(process.env.SCALE ?? 0.5) });
  console.log(output);
}
