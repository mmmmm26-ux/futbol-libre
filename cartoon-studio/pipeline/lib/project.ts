import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import type { AudioManifest, EpisodeDef, SeriesDef } from '../../src/engine/types';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const PUBLIC = path.join(ROOT, 'public');

export interface Project {
  episodePath: string;
  series: SeriesDef;
  episode: EpisodeDef;
  /** Carpeta de recursos generados, relativa a public/ */
  genRel: string;
  genAbs: string;
}

export function loadProject(episodeArg?: string): Project {
  const episodePath = path.resolve(
    ROOT,
    episodeArg ?? process.env.EPISODE ?? 'series/dona-tere/episodes/ep01-dos-de-queso.json',
  );
  const episode = JSON.parse(fs.readFileSync(episodePath, 'utf8')) as EpisodeDef;
  // la serie está junto al episodio (series/<id>/episodes/..) o se busca por su id
  const besides = path.join(path.dirname(episodePath), '..', 'series.json');
  const seriesPath = fs.existsSync(besides) ? besides : path.join(ROOT, 'series', episode.series, 'series.json');
  const series = JSON.parse(fs.readFileSync(seriesPath, 'utf8')) as SeriesDef;
  if (episode.series !== series.id) {
    throw new Error(`El episodio pertenece a "${episode.series}" pero la serie es "${series.id}"`);
  }
  const genRel = `generated/${episode.id}`;
  const genAbs = path.join(PUBLIC, genRel);
  fs.mkdirSync(genAbs, { recursive: true });
  return { episodePath, series, episode, genRel, genAbs };
}

export function manifestPath(p: Project) {
  return path.join(p.genAbs, 'manifest.json');
}

export function loadManifest(p: Project): AudioManifest {
  const f = manifestPath(p);
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8'));
  return { episode: p.episode.id, lines: {}, sfx: {}, music: {} };
}

export function saveManifest(p: Project, m: AudioManifest) {
  fs.writeFileSync(manifestPath(p), JSON.stringify(m, null, 2));
}

export function hashOf(value: unknown): string {
  return crypto.createHash('sha1').update(JSON.stringify(value)).digest('hex').slice(0, 10);
}
