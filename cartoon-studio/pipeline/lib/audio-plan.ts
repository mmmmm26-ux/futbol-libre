/**
 * Plan de audio de un episodio: qué voces, efectos y música hacen falta, cuáles ya están
 * en caché (por hash) y cuáles se pueden reutilizar de otro episodio sin pagar de nuevo.
 * Lo usan audio.ts (para generar) y la fábrica (para estimar costos antes de gastar).
 */
import fs from 'node:fs';
import path from 'node:path';
import type { AudioManifest, LineDef, SfxDef } from '../../src/engine/types';
import { VOICE_FX } from './ffmpeg';
import { hashOf, PUBLIC, type Project } from './project';
import { musicCueSpans } from './build-timeline';

export const MIN_MUSIC_MS = 10_000;
const TAG = /\[[^\]]*\]/g;

export function lineJob(p: Project, id: string, line: LineDef) {
  const cast = p.series.cast[line.speaker];
  if (!cast) throw new Error(`Hablante desconocido: ${line.speaker}`);
  const fx = line.fx ?? cast.fx ?? 'clean';
  const req = {
    voiceId: cast.voice.voiceId,
    model: cast.voice.model ?? 'eleven_multilingual_v2',
    settings: { ...cast.voice.settings, ...line.settings },
    text: line.ttsText ?? line.text,
  };
  const tempo = line.tempo ?? cast.tempo ?? 1;
  const chain = [tempo !== 1 ? `atempo=${tempo}` : '', VOICE_FX[fx] ?? ''].filter(Boolean).join(',');
  const hash = hashOf({ req, fx: VOICE_FX[fx], tempo });
  // Hash anterior (sin tempo) de los audios generados antes de existir "tempo": siguen siendo válidos si tempo = 1.
  const legacyHashes = tempo === 1 ? [hashOf({ req, fx: VOICE_FX[fx] })] : [];
  // ElevenLabs cobra los caracteres enviados (las etiquetas v3 incluidas).
  return { id, req, fx, tempo, chain, hash, legacyHashes, characters: req.text.length, spokenCharacters: req.text.replace(TAG, '').length };
}

export const sfxHash = (sfx: SfxDef) => hashOf(sfx);
export const musicHash = (prompt: string, lengthMs: number) => hashOf({ prompt, lengthMs: Math.round(lengthMs / 500) });

const exists = (rel: string) => fs.existsSync(path.join(PUBLIC, rel));

/** Índice global de audios ya generados en cualquier episodio: hash -> archivo (para no pagar dos veces). */
export function globalAudioIndex(): Map<string, { file: string; duration: number; chars?: unknown; episode: string; kind: string }> {
  const idx = new Map();
  const gen = path.join(PUBLIC, 'generated');
  if (!fs.existsSync(gen)) return idx;
  for (const ep of fs.readdirSync(gen)) {
    const mf = path.join(gen, ep, 'manifest.json');
    if (!fs.existsSync(mf)) continue;
    const m = JSON.parse(fs.readFileSync(mf, 'utf8')) as AudioManifest;
    for (const kind of ['lines', 'sfx', 'music'] as const) {
      for (const a of Object.values(m[kind] ?? {})) {
        const key = `${kind}:${a.hash}`;
        if (a.hash && exists(a.file) && !idx.has(key)) idx.set(key, { ...a, episode: ep, kind });
      }
    }
  }
  return idx;
}

export type PlanStatus = 'cached' | 'reuse' | 'generate';
export interface PlanItem {
  kind: 'lines' | 'sfx' | 'music';
  id: string;
  hash: string;
  status: PlanStatus;
  /** Unidades facturables: caracteres (voz) o segundos (efectos y música). */
  units: number;
  unitType: 'characters' | 'seconds';
  model?: string;
  reuseFrom?: string;
  estimatedOnly?: boolean;
  label: string;
}

export function planAudio(p: Project, m: AudioManifest): PlanItem[] {
  const idx = globalAudioIndex();
  const items: PlanItem[] = [];
  const status = (kind: PlanItem['kind'], id: string, hash: string, legacy: string[] = []): { status: PlanStatus; reuseFrom?: string } => {
    const prev = m[kind][id];
    if (prev && (prev.hash === hash || legacy.includes(prev.hash)) && exists(prev.file)) return { status: 'cached' };
    const g = idx.get(`${kind}:${hash}`);
    if (g) return { status: 'reuse', reuseFrom: `${g.episode}/${path.basename(g.file)}` };
    return { status: 'generate' };
  };
  for (const [id, line] of Object.entries(p.episode.lines)) {
    const j = lineJob(p, id, line);
    items.push({ kind: 'lines', id, hash: j.hash, ...status('lines', id, j.hash, j.legacyHashes), units: j.characters, unitType: 'characters', model: j.req.model, label: line.text.slice(0, 60) });
  }
  for (const [id, sfx] of Object.entries(p.episode.sfx ?? {})) {
    const h = sfxHash(sfx);
    items.push({ kind: 'sfx', id, hash: h, ...status('sfx', id, h), units: sfx.duration ?? 5, unitType: 'seconds', label: sfx.prompt.slice(0, 60) });
  }
  // La música se compone a la medida del timeline real; sin voces aún, se estima.
  const voicesReady = Object.keys(p.episode.lines).every((id) => m.lines[id]);
  if (voicesReady) {
    const { cues } = musicCueSpans(p.series, p.episode, m);
    for (const cue of cues) {
      const lengthMs = Math.max(MIN_MUSIC_MS, Math.round((cue.to - cue.from + 1.5) * 1000));
      const h = musicHash(cue.prompt, lengthMs);
      items.push({ kind: 'music', id: cue.id, hash: h, ...status('music', cue.id, h), units: lengthMs / 1000, unitType: 'seconds', label: cue.prompt.slice(0, 60) });
    }
  } else {
    const total = p.episode.targetDuration?.max ?? 60;
    const n = p.episode.music?.length ?? 0;
    for (const cue of p.episode.music ?? []) {
      const secs = Math.max(MIN_MUSIC_MS / 1000, total / Math.max(1, n) + 1.5);
      items.push({ kind: 'music', id: cue.id, hash: '', status: m.music[cue.id] ? 'cached' : 'generate', units: secs, unitType: 'seconds', estimatedOnly: true, label: cue.prompt.slice(0, 60) });
    }
  }
  return items;
}
