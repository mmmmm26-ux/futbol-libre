import type {
  AudioManifest,
  CharTiming,
  EpisodeDef,
  ResolvedActor,
  ResolvedObject,
  ResolvedLine,
  ResolvedSet,
  ResolvedShot,
  ResolvedSound,
  SeriesDef,
  TimeExpr,
  Timeline,
  Viseme,
  Word,
} from '../../src/engine/types';

type Span = { start: number; end: number };

class Anchors {
  private map = new Map<string, Span>();
  set(id: string, span: Span) {
    if (this.map.has(id) && !id.startsWith('shot') && !id.startsWith('scene')) {
      // los ids deben ser únicos para que las referencias sean inequívocas
    }
    this.map.set(id, span);
  }
  get(id: string): Span | undefined {
    return this.map.get(id);
  }
}

class Unresolved extends Error {}

export const EXPR = /^\s*([A-Za-z_][\w-]*(?:\[[^\]]+\])?)\.(start|end|mid)\s*(?:([+-])\s*(\d+(?:\.\d+)?))?\s*$/;

/** Normaliza una palabra para usarla como ancla: "¿Mamá?" -> "mama" */
export const normWord = (w: string) =>
  w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ]/g, '');

/**
 * Resuelve una expresión de tiempo.
 *  - número  -> base + número
 *  - "1.5"   -> base + 1.5
 *  - "n1.end+0.3" -> fin real del audio n1 + 0.3 (absoluto)
 *  - ancla local: "shot.end-1", "scene.start+2"
 */
export function resolveTime(
  expr: TimeExpr,
  base: number,
  anchors: Anchors,
  local: Record<string, Span | undefined> = {},
): number {
  if (typeof expr === 'number') return base + expr;
  const trimmed = expr.trim();
  if (/^[+-]?\d+(\.\d+)?$/.test(trimmed)) return base + parseFloat(trimmed);
  const m = EXPR.exec(trimmed);
  if (!m) throw new Error(`Expresión de tiempo inválida: "${expr}"`);
  const [, rawId, edge, sign, num] = m;
  const id = rawId.replace(/\[([^\]]+)\]/, (_, w: string) => `[${normWord(w)}]`);
  const span = local[id] ?? anchors.get(id);
  if (!span) throw new Unresolved(`Ancla desconocida "${id}" en "${expr}"`);
  const v = edge === 'start' ? span.start : edge === 'end' ? span.end : (span.start + span.end) / 2;
  if (Number.isNaN(v)) throw new Unresolved(`Ancla "${id}" aún sin resolver`);
  const off = num ? parseFloat(num) * (sign === '-' ? -1 : 1) : 0;
  return v + off;
}

// ---------------------------------------------------------------------------
// Subtítulos y visemas a partir del alineamiento de caracteres de ElevenLabs
// ---------------------------------------------------------------------------

/** Quita las etiquetas de interpretación de eleven_v3 ("[whispers]") del alineamiento. */
export function stripTags(chars: CharTiming[]): CharTiming[] {
  const out: CharTiming[] = [];
  let depth = 0;
  for (const ch of chars) {
    if (ch.c === '[') { depth++; continue; }
    if (ch.c === ']') { depth = Math.max(0, depth - 1); continue; }
    if (depth === 0) out.push(ch);
  }
  // quitar espacios iniciales sobrantes
  while (out.length && /\s/.test(out[0].c)) out.shift();
  return out;
}

export function wordsFromChars(chars: CharTiming[], offset: number): Word[] {
  const words: Word[] = [];
  let cur: Word | null = null;
  for (const ch of chars) {
    if (/\s/.test(ch.c)) {
      if (cur) words.push(cur);
      cur = null;
      continue;
    }
    if (!cur) cur = { text: '', start: offset + ch.s, end: offset + ch.e };
    cur.text += ch.c;
    cur.end = offset + ch.e;
  }
  if (cur) words.push(cur);
  return words;
}

function visemeFor(c: string, next: string | undefined): string | null {
  const ch = c.toLowerCase();
  if ('aá'.includes(ch)) return 'A';
  if ('eé'.includes(ch)) return 'E';
  if ('ií'.includes(ch)) return 'I';
  if ('oó'.includes(ch)) return 'O';
  if ('uúü'.includes(ch)) return 'U';
  if (ch === 'y') return next && /[aeiouáéíóú]/i.test(next) ? 'C' : 'I';
  if ('mbpv'.includes(ch)) return 'M';
  if (ch === 'f') return 'F';
  if (ch === 'h') return null; // muda en español
  if (/[a-zñ]/.test(ch)) return 'C';
  if (/[.,;:!?¡¿…—-]/.test(ch)) return 'X';
  return null;
}

export function visemesFromChars(chars: CharTiming[], offset: number): Viseme[] {
  const out: Viseme[] = [];
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (/\s/.test(ch.c)) {
      // pausa larga entre palabras -> boca en reposo
      if (ch.e - ch.s > 0.14) out.push({ t: offset + ch.s, v: 'X' });
      continue;
    }
    const v = visemeFor(ch.c, chars[i + 1]?.c);
    if (!v) continue;
    const last = out[out.length - 1];
    if (last && last.v === v && v !== 'M') continue;
    out.push({ t: offset + ch.s, v });
  }
  const end = chars.length ? chars[chars.length - 1].e : 0;
  out.push({ t: offset + end, v: 'X' });
  return out;
}

function speechEnd(chars: CharTiming[] | undefined, fallback: number): number {
  if (!chars || chars.length === 0) return fallback;
  for (let i = chars.length - 1; i >= 0; i--) {
    if (!/\s/.test(chars[i].c)) return chars[i].e;
  }
  return fallback;
}

// ---------------------------------------------------------------------------

export function buildTimeline(
  series: SeriesDef,
  ep: EpisodeDef,
  manifest: AudioManifest,
  opts: {
    allowMissingMusic?: boolean;
    musicSpans?: { id: string; prompt: string; from: number; to: number }[];
  } = {},
): Timeline {
  const anchors = new Anchors();
  const lines: ResolvedLine[] = [];
  const sounds: ResolvedSound[] = [];
  const shots: ResolvedShot[] = [];
  const scenes: { id: string; start: number; end: number }[] = [];

  let cursor = 0;
  const deferredSfx: (() => void)[] = [];
  for (const scene of ep.scenes) {
    const start = cursor;
    const sceneSpan: Span = { start, end: NaN };
    anchors.set(scene.id, sceneSpan);
    const local = { scene: sceneSpan };

    // 1. Audios de diálogo (determinan la duración de la escena)
    let lastEnd = start;
    let audioEnd = start;
    for (const ref of scene.lines ?? []) {
      const def = ep.lines[ref.line];
      if (!def) throw new Error(`Línea "${ref.line}" no definida`);
      const audio = manifest.lines[ref.line];
      if (!audio) throw new Error(`Falta el audio de "${ref.line}". Ejecuta "npm run audio".`);
      const st =
        ref.at !== undefined ? resolveTime(ref.at, start, anchors, local) : lastEnd + 0.25;
      const chars = stripTags(audio.chars ?? []);
      const spoken = speechEnd(chars, audio.duration);
      const span = { start: st, end: st + spoken };
      anchors.set(ref.line, span);
      // anclas por palabra: "v1[mamá].start", "v1[3].end" (índice desde 0)
      const words = wordsFromChars(chars, st);
      words.forEach((w, wi) => {
        const key = `${ref.line}[${normWord(w.text)}]`;
        if (!anchors.get(key)) anchors.set(key, { start: w.start, end: w.end });
        anchors.set(`${ref.line}[${wi}]`, { start: w.start, end: w.end });
      });
      lastEnd = span.end;
      audioEnd = Math.max(audioEnd, span.end);
      const cast = series.cast[def.speaker];
      if (!cast) throw new Error(`Hablante "${def.speaker}" no está en el reparto`);
      lines.push({
        id: ref.line,
        speaker: def.speaker,
        character: cast.character,
        text: def.text,
        start: st,
        end: span.end,
        src: audio.file,
        volume: ref.volume ?? 1,
        words,
        visemes: visemesFromChars(chars, st),
        color: cast.subtitleColor,
        style: cast.subtitleStyle ?? 'normal',
        subtitle: def.subtitle !== false,
        emphasis: (def.emphasis ?? []).map(normWord),
      });
    }

    // 2. Efectos con inicio resoluble (pueden servir de ancla para el fin de escena)
    const pendingSfx: typeof scene.sfx = [];
    const placeSfx = (ref: NonNullable<typeof scene.sfx>[number]) => {
      const audio = manifest.sfx[ref.sound];
      if (!audio) throw new Error(`Falta el efecto "${ref.sound}". Ejecuta "npm run audio".`);
      const st = resolveTime(ref.at, start, anchors, local);
      const rate = ref.playbackRate ?? 1;
      const natural = st + audio.duration / rate;
      const en = ref.until !== undefined ? resolveTime(ref.until, start, anchors, local) : natural;
      const id = `${scene.id}:${ref.sound}@${st.toFixed(2)}`;
      sounds.push({
        id,
        src: audio.file,
        start: st,
        end: ref.loop ? en : Math.min(en, natural),
        volume: ref.volume ?? 1,
        fadeIn: ref.fadeIn ?? 0,
        fadeOut: ref.fadeOut ?? 0,
        loop: ref.loop ?? false,
        playbackRate: rate,
        srcDuration: audio.duration,
        kind: 'sfx',
      });
      if (!anchors.get(ref.sound)) anchors.set(ref.sound, { start: st, end: natural });
      anchors.set(`${ref.sound}_${scene.id}`, { start: st, end: natural });
      return natural;
    };
    for (const ref of scene.sfx ?? []) {
      try {
        placeSfx(ref);
      } catch (e) {
        if (e instanceof Unresolved) pendingSfx.push(ref);
        else throw e;
      }
    }

    // 3. Fin de escena
    let end = audioEnd + (scene.pad ?? 0.6);
    if (scene.end !== undefined) end = resolveTime(scene.end, start, anchors, local);
    if (scene.minDuration) end = Math.max(end, start + scene.minDuration);
    sceneSpan.end = end;
    for (const ref of pendingSfx) {
      try {
        placeSfx(ref);
      } catch (e) {
        // referencias a escenas posteriores ("until": "s5.start"): se resuelven al final
        if (e instanceof Unresolved) deferredSfx.push(() => placeSfx(ref));
        else throw e;
      }
    }
    scenes.push({ id: scene.id, start, end });

    // 4. Planos
    const starts = scene.shots.map((s) => resolveTime(s.at, start, anchors, local));
    scene.shots.forEach((shot, i) => {
      const sStart = starts[i];
      const sEnd = i + 1 < scene.shots.length ? starts[i + 1] : end;
      if (sEnd <= sStart) throw new Error(`Plano ${shot.id ?? i} de ${scene.id} tiene duración <= 0`);
      const id = shot.id ?? `${scene.id}_shot${i + 1}`;
      const shotSpan = { start: sStart, end: sEnd };
      anchors.set(id, shotSpan);
      const sl = { scene: sceneSpan, shot: shotSpan };
      const rt = (e: TimeExpr) => resolveTime(e, sStart, anchors, sl);
      shots.push({
        id,
        scene: scene.id,
        set: shot.set,
        start: sStart,
        end: sEnd,
        camera: shot.camera
          .map((k) => ({ t: rt(k.at), x: k.x, y: k.y, zoom: k.zoom, rot: k.rot ?? 0, ease: k.ease ?? 'inOut' }))
          .sort((a, b) => a.t - b.t),
        shake: (shot.shake ?? []).map((s) => ({ t: rt(s.at), intensity: s.intensity, duration: s.duration })),
        transitionIn: { type: shot.transitionIn?.type ?? 'cut', duration: shot.transitionIn?.duration ?? 0.4 },
        transitionOut: { type: shot.transitionOut?.type ?? 'cut', duration: shot.transitionOut?.duration ?? 0.4 },
        grade: shot.grade ?? 'none',
        freezeAt: shot.freezeAt !== undefined ? rt(shot.freezeAt) : null,
        overlays: (shot.overlays ?? []).map((o) => ({
          type: o.type,
          start: o.at !== undefined ? rt(o.at) : sStart,
          end: o.until !== undefined ? rt(o.until) : sEnd,
          // las props terminadas en "Time" son expresiones de tiempo: se resuelven a segundos absolutos
          props: Object.fromEntries(
            Object.entries(o.props ?? {}).map(([k, v]) =>
              k.endsWith('Time') && (typeof v === 'string' || typeof v === 'number') ? [k, rt(v)] : [k, v],
            ),
          ),
        })),
        subtitles: shot.subtitles ?? 'bottom',
        motionBlur: shot.motionBlur ?? 0,
      });
    });
    cursor = end;
  }
  for (const place of deferredSfx) place();
  const duration = cursor;

  // 5. Sets: estado y actores (tiempos absolutos, pueden usar cualquier ancla)
  const sets: Record<string, ResolvedSet> = {};
  for (const set of ep.sets) {
    const state = (set.state ?? []).map((k) => {
      const { at, blend, ease, ...values } = k;
      return {
        t: resolveTime(at, 0, anchors),
        blend: blend ?? 0,
        ease: ease ?? 'inOut',
        values: values as Record<string, number | string | boolean>,
      };
    });
    state.sort((a, b) => a.t - b.t);
    const actors: ResolvedActor[] = (set.actors ?? []).map((a) => ({
      ...a,
      scale: a.scale ?? 1,
      facing: a.facing ?? 1,
      z: a.z ?? 20,
      track: a.track
        .map((it) => {
          const { at, until, ...rest } = it;
          return {
            ...rest,
            t: resolveTime(at, 0, anchors),
            until: until !== undefined ? resolveTime(until, 0, anchors) : null,
          };
        })
        .sort((x, y) => x.t - y.t),
    }));
    const objects: ResolvedObject[] = (set.objects ?? []).map((o) => ({
      id: o.id,
      object: o.object,
      x: o.x,
      y: o.y,
      scale: o.scale ?? 1,
      rot: o.rot ?? 0,
      z: o.z ?? 15,
      state: o.state ?? null,
      visible: o.visible ?? true,
      ...(o.vars ? { vars: o.vars } : {}),
      track: (o.track ?? [])
        .map((k) => {
          const { at, ...rest } = k;
          return { ...rest, t: resolveTime(at, 0, anchors) };
        })
        .sort((x, y) => x.t - y.t),
    }));
    sets[set.id] = { id: set.id, type: set.type, state, actors, ...(objects.length ? { objects } : {}) };
  }

  // 6. Música
  for (const cue of ep.music ?? []) {
    const audio = manifest.music[cue.id];
    const from = resolveTime(cue.from, 0, anchors);
    const to = resolveTime(cue.to, 0, anchors);
    opts.musicSpans?.push({ id: cue.id, prompt: cue.prompt, from, to });
    if (!audio) {
      if (opts.allowMissingMusic) continue;
      throw new Error(`Falta la música "${cue.id}". Ejecuta "npm run audio".`);
    }
    sounds.push({
      id: `music:${cue.id}`,
      src: audio.file,
      start: from,
      end: Math.min(to, from + audio.duration),
      volume: cue.volume ?? 0.5,
      fadeIn: cue.fadeIn ?? 1,
      fadeOut: cue.fadeOut ?? 1.5,
      loop: false,
      playbackRate: 1,
      srcDuration: audio.duration,
      kind: 'music',
    });
  }

  return {
    series: { id: series.id, title: series.title, subtitle: series.subtitle, style: series.style ?? {} },
    episode: { id: ep.id, number: ep.number, title: ep.title },
    fps: series.fps,
    width: series.width,
    height: series.height,
    duration,
    durationInFrames: Math.ceil(duration * series.fps),
    scenes,
    shots,
    lines,
    sounds,
    sets,
    decision: ep.decision,
  };
}

/** Duraciones de cada cue de música (para generarla a medida). */
export function musicCueSpans(series: SeriesDef, ep: EpisodeDef, manifest: AudioManifest) {
  const musicSpans: { id: string; prompt: string; from: number; to: number }[] = [];
  const timeline = buildTimeline(series, ep, { ...manifest, music: {} }, { allowMissingMusic: true, musicSpans });
  return { timeline, cues: musicSpans };
}
