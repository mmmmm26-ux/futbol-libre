/**
 * Genera todo el audio de un episodio con ElevenLabs y lo procesa con FFmpeg:
 *   - voces (TTS con marcas de tiempo por carácter -> subtítulos + lip-sync)
 *   - efectos de sonido
 *   - música de suspenso a la medida exacta de cada cue del timeline
 * Usa caché por hash: solo regenera lo que cambió en el JSON.
 */
import fs from 'node:fs';
import path from 'node:path';
import { music, soundEffect, textToSpeech } from './lib/elevenlabs';
import { VOICE_FX, ffprobeDuration, processAudio } from './lib/ffmpeg';
import { hashOf, loadManifest, loadProject, saveManifest, type Project } from './lib/project';
import { musicCueSpans } from './lib/build-timeline';
import type { AudioManifest } from '../src/engine/types';

const MIN_MUSIC_MS = 10_000;

async function generateLines(p: Project, m: AudioManifest) {
  const dir = path.join(p.genAbs, 'voice');
  fs.mkdirSync(dir, { recursive: true });
  for (const [id, line] of Object.entries(p.episode.lines)) {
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
    const prev = m.lines[id];
    if (prev && prev.hash === hash && fs.existsSync(path.join(p.genAbs, '..', '..', prev.file))) {
      console.log(`  voz ${id}: en caché (${prev.duration.toFixed(2)}s)`);
      continue;
    }
    console.log(`  voz ${id}: generando con ElevenLabs (${cast.name})...`);
    const { audio, chars } = await textToSpeech(req);
    const raw = path.join(dir, `${id}.raw.mp3`);
    fs.writeFileSync(raw, audio);
    const out = path.join(dir, `${id}-${hash}.wav`);
    processAudio({
      input: raw,
      output: out,
      chain,
      lufs: -16,
      padEnd: fx === 'phone_ghost' || fx === 'tomb_voice' ? 1.0 : fx === 'field_phone' ? 0.4 : 0,
    });
    const duration = ffprobeDuration(out);
    const scaled = tempo === 1 ? chars : chars.map((c) => ({ ...c, s: c.s / tempo, e: c.e / tempo }));
    m.lines[id] = { file: `${p.genRel}/voice/${path.basename(out)}`, duration, hash, chars: scaled };
    console.log(`    -> ${duration.toFixed(2)}s`);
  }
}

async function generateSfx(p: Project, m: AudioManifest) {
  const dir = path.join(p.genAbs, 'sfx');
  fs.mkdirSync(dir, { recursive: true });
  for (const [id, sfx] of Object.entries(p.episode.sfx)) {
    const hash = hashOf(sfx);
    const prev = m.sfx[id];
    if (prev && prev.hash === hash && fs.existsSync(path.join(p.genAbs, '..', '..', prev.file))) {
      console.log(`  sfx ${id}: en caché`);
      continue;
    }
    console.log(`  sfx ${id}: generando...`);
    const buf = await soundEffect({
      prompt: sfx.prompt,
      duration: sfx.duration,
      promptInfluence: sfx.promptInfluence,
    });
    const raw = path.join(dir, `${id}.raw.mp3`);
    fs.writeFileSync(raw, buf);
    const out = path.join(dir, `${id}-${hash}.wav`);
    processAudio({ input: raw, output: out, chain: sfx.ffmpeg, lufs: -20 });
    m.sfx[id] = { file: `${p.genRel}/sfx/${path.basename(out)}`, duration: ffprobeDuration(out), hash };
  }
}

async function generateMusic(p: Project, m: AudioManifest) {
  const dir = path.join(p.genAbs, 'music');
  fs.mkdirSync(dir, { recursive: true });
  const { cues, timeline } = musicCueSpans(p.series, p.episode, m);
  console.log(`  duración del episodio según audios reales: ${timeline.duration.toFixed(2)}s`);
  for (const cue of cues) {
    // 1.5 s extra de cola para el fundido de salida
    const lengthMs = Math.max(MIN_MUSIC_MS, Math.round((cue.to - cue.from + 1.5) * 1000));
    const hash = hashOf({ prompt: cue.prompt, lengthMs: Math.round(lengthMs / 500) });
    const prev = m.music[cue.id];
    if (prev && prev.hash === hash && fs.existsSync(path.join(p.genAbs, '..', '..', prev.file))) {
      console.log(`  música ${cue.id}: en caché`);
      continue;
    }
    console.log(`  música ${cue.id}: componiendo ${(lengthMs / 1000).toFixed(1)}s...`);
    const buf = await music({ prompt: cue.prompt, lengthMs });
    const raw = path.join(dir, `${cue.id}.raw.mp3`);
    fs.writeFileSync(raw, buf);
    const out = path.join(dir, `${cue.id}-${hash}.wav`);
    processAudio({ input: raw, output: out, lufs: -18 });
    m.music[cue.id] = { file: `${p.genRel}/music/${path.basename(out)}`, duration: ffprobeDuration(out), hash };
  }
}

export async function generateAudio(episodeArg?: string, only?: string[]) {
  const p = loadProject(episodeArg);
  const m = loadManifest(p);
  console.log(`Audio de "${p.episode.title}"`);
  const want = (k: string) => !only || only.length === 0 || only.includes(k);
  if (want('voices')) await generateLines(p, m);
  saveManifest(p, m);
  if (want('sfx')) await generateSfx(p, m);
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

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const ep = args.find((a) => a.endsWith('.json'));
  const only = args.filter((a) => !a.endsWith('.json'));
  generateAudio(ep, only).catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
