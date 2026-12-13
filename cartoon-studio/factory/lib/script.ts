/**
 * Guion estructurado -> episodio JSON del motor.
 *
 * El guion describe la historia como la piensa un equipo creativo (función narrativa,
 * emoción, narración, diálogo, bloqueo de personajes, encuadres, sonido) y el compilador
 * calcula lo mecánico: ids, anclas de tiempo, cámaras a partir de la posición real de los
 * personajes, pistas de animación y estado de los sets. El resultado se valida con
 * validate.ts como cualquier episodio escrito a mano.
 */
import type { StoryOutline } from './outline';
import type {
  CameraKey,
  DecisionDef,
  EpisodeDef,
  LineDef,
  MusicCueDef,
  OverlayDef,
  SceneDef,
  SeriesDef,
  SetInstanceDef,
  ShotDef,
  SfxDef,
  StateKey,
  TimeExpr,
  TrackItem,
} from '../../src/engine/types';
import { CHARACTER_META, SETS } from '../../src/engine/registry';

// ---------------------------------------------------------------------------
// Formato del guion
// ---------------------------------------------------------------------------

export type ContentType = 'ficcion_original' | 'adaptacion_literaria' | 'hecho_historico' | 'leyenda' | 'divulgacion';

export interface SourceRef {
  title: string;
  author?: string;
  year?: number | string;
  url?: string;
  /** Situación de derechos: "dominio_publico", "cc-by-4.0", "propio", "hecho_historico"... */
  rights: string;
  notes?: string;
}

export interface ScriptLine {
  id?: string;
  speaker: string;
  text: string;
  /** Texto para el TTS (pausas "...", etiquetas v3 como [whispers]); por defecto = text. */
  tts?: string;
  emphasis?: string[];
  fx?: string;
  tempo?: number;
  /** Segundos de pausa antes de esta línea (por defecto 0.3; la primera de la escena 0.3). */
  gap?: number;
}

export type Framing = 'establishing' | 'wide' | 'medium' | 'closeup' | 'extreme' | 'set';
export type Move = 'static' | 'pushIn' | 'pushInFast' | 'pullOut' | 'panLeft' | 'panRight' | 'tiltUp' | 'tiltDown' | 'drift';

export interface ScriptShot {
  /** Cuándo empieza: "linea[palabra]", "linea", "linea.end+0.2" o segundos desde el inicio de la escena. */
  at?: TimeExpr;
  framing: Framing;
  /** Actor (id), marca del set o, con framing "set", nombre de un encuadre del set. */
  subject?: string;
  move?: Move;
  /** Inclinación holandesa en grados. */
  dutch?: number;
  /** Set del plano si difiere del de la escena (insertos, punto de vista). */
  set?: string;
  transitionIn?: string;
  transitionOut?: string;
  grade?: string;
  /** Con grade "freeze": instante en que la imagen se congela (p. ej. "n9.end"). */
  freezeAt?: TimeExpr;
  shake?: number;
  subtitles?: 'bottom' | 'top' | 'center' | 'none';
  overlays?: OverlayDef[];
  note?: string;
}

export interface Blocking {
  mark?: string;
  x?: number;
  y?: number;
  action?: string;
  params?: Record<string, number | string | boolean>;
  expression?: string;
  hold?: string | null;
  facing?: 1 | -1;
  look?: [number, number] | 'camera' | string | null;
  offstage?: boolean;
}

export interface Beat {
  at: TimeExpr;
  actor?: string;
  action?: string;
  params?: Record<string, number | string | boolean>;
  expression?: string;
  hold?: string | null;
  look?: [number, number] | 'camera' | string | null;
  moveTo?: string | { x: number; y: number };
  duration?: number;
  facing?: 1 | -1;
  /** Cambios de estado del set en este instante (con "blend" opcional). */
  state?: Record<string, number | string | boolean>;
  set?: string;
}

export interface ScriptScene {
  id: string;
  /** Función narrativa: gancho, contexto, conflicto, escalada, clímax, revelación, decisión... */
  function: string;
  /** Emoción buscada en el espectador. */
  emotion: string;
  durationTarget?: number;
  set: string;
  /** Descripción de la iluminación (para el equipo); el efecto real va en "state". */
  lighting?: string;
  state?: Record<string, number | string | boolean>;
  lines: ScriptLine[];
  blocking?: Record<string, Blocking>;
  beats?: Beat[];
  shots: ScriptShot[];
  sfx?: { sound: string; at?: TimeExpr; until?: TimeExpr; loop?: boolean; volume?: number; fadeIn?: number; fadeOut?: number }[];
  subtitles?: 'bottom' | 'top' | 'center' | 'none';
  /** Pausa tras la última línea (silencio) antes de cortar a la siguiente escena. */
  endPad?: number;
  /** Acontecimientos de la estructura narrativa aprobada que cuenta esta escena (ids "b1", "b2"…), en orden. */
  story?: string[];
  /** Activa la pantalla de decisión del público durante toda la escena. */
  choice?: { ctaLine?: string; ctaWord?: string; likeWord?: string; /** Texto del botón de like; false lo oculta. */ like?: string | false };
}

export interface ScriptDef {
  id: string;
  series: string;
  number?: number;
  workingTitle: string;
  contentType: ContentType;
  sources?: SourceRef[];
  targetDuration: number;
  logline: string;
  structure: {
    hook: string;
    premise: string;
    context: string;
    conflict: string;
    development: string;
    escalation: string;
    climax: string;
    reveal: string;
    resolution: string;
    cta?: string;
    continuation?: string;
  };
  hookVariants?: { id: string; technique: string; text: string }[];
  /**
   * Afirmaciones verificables (obligatorio en historia, leyenda, divulgación y filosofía).
   * kind: hecho comprobado (necesita fuente y una persona que la revise), hipótesis, leyenda, ficción u opinión.
   * sources: índices (0…) en `sources`. verifiedBy: la PERSONA que comprobó que la fuente dice eso.
   */
  claims?: { id: string; text: string; kind: 'hecho' | 'hipotesis' | 'leyenda' | 'ficcion' | 'opinion'; sources?: number[]; verifiedBy?: string; verifiedAt?: string; note?: string }[];
  sets: { id: string; type: string; state?: Record<string, number | string | boolean> }[];
  actors: { id: string; character: string; set: string; mark?: string; x?: number; y?: number; scale?: number; facing?: 1 | -1; z?: number }[];
  sfx?: Record<string, SfxDef>;
  music?: { id: string; prompt: string; from: TimeExpr; to: TimeExpr; volume?: number; fadeIn?: number; fadeOut?: number }[];
  scenes: ScriptScene[];
  decision?: DecisionDef;
  /**
   * Qué cambia en la historia con cada opción de la decisión (una entrada por opción, con su key).
   * Obligatorio si hay decisión: dos opciones deben llevar a consecuencias distintas y significativas.
   * El episodio siguiente se comprueba contra la consecuencia de la opción registrada.
   */
  decisionConsequences?: { key: string; consequence: string }[];
  /** Estructura narrativa aprobada antes del guion (la añade la fábrica; ver factory/lib/outline.ts). */
  outline?: StoryOutline;
  /** Huella del resultado público real (la fija el código, no el modelo). */
  audienceBasis?: string;
}

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

const r = (n: number) => Math.round(n);
const isNum = (v: unknown): v is number => typeof v === 'number';

/** "linea[palabra]" -> "linea[palabra].start-0.1"; "linea" -> "linea.start-0.1"; números quedan igual. */
export function shotAt(at: TimeExpr | undefined, lineIds: Set<string>, lead = 0.1): TimeExpr | undefined {
  if (at === undefined || isNum(at)) return at;
  if (/\.(start|end|mid)/.test(at)) return at;
  const base = at.replace(/\[.*\]$/, '');
  if (lineIds.has(base)) return `${at}.start${lead ? `-${lead}` : ''}`;
  return at;
}

function sceneExpr(sceneId: string, at: TimeExpr | undefined, lineIds: Set<string>, lead = 0): TimeExpr {
  if (at === undefined) return `${sceneId}.start`;
  if (isNum(at)) return `${sceneId}.start+${at}`;
  return shotAt(at, lineIds, lead) as string;
}

interface Pos {
  x: number;
  y: number;
}

// ---------------------------------------------------------------------------
// Cámara: encuadres calculados desde la posición real de los personajes
// ---------------------------------------------------------------------------

/** Fracción de la altura del personaje que debe verse en cada tamaño de plano. */
const FRAMING_HEIGHT: Record<Exclude<Framing, 'set'>, number> = {
  extreme: 0.26,
  closeup: 0.46,
  medium: 0.8,
  wide: 1.6,
  establishing: 3.2,
};

export function frameActor(
  framing: Exclude<Framing, 'set'>,
  pos: Pos,
  scale: number,
  character: string,
  facing: 1 | -1,
): { x: number; y: number; zoom: number } {
  const meta = CHARACTER_META[character] ?? { headY: -1000, height: 1300 };
  const H = meta.height * scale;
  const eyeY = pos.y + meta.headY * scale;
  const visible = FRAMING_HEIGHT[framing] * H;
  const zoom = 1920 / visible;
  const visW = 1080 / zoom;
  let y: number;
  if (framing === 'extreme') y = eyeY + visible * 0.05;
  else if (framing === 'closeup') y = eyeY + visible * 0.12;
  else if (framing === 'medium') y = eyeY + visible * 0.2;
  else y = pos.y - visible * 0.3; // pies al 80 % de la altura del cuadro
  const x = pos.x + facing * visW * 0.06; // aire hacia donde mira
  return { x: r(x), y: r(y), zoom: Math.round(zoom * 100) / 100 };
}

export function applyMove(start: { x: number; y: number; zoom: number }, move: Move = 'drift', dutch = 0): CameraKey[] {
  const visW = 1080 / start.zoom;
  const visH = 1920 / start.zoom;
  const end = { ...start };
  let ease: CameraKey['ease'] = 'linear';
  switch (move) {
    case 'static':
      end.zoom = start.zoom * 1.02;
      break;
    case 'pushIn':
      end.zoom = start.zoom * 1.16;
      break;
    case 'pushInFast':
      end.zoom = start.zoom * 1.45;
      ease = 'in';
      break;
    case 'pullOut':
      end.zoom = start.zoom * 0.86;
      break;
    case 'panLeft':
      end.x = start.x - visW * 0.14;
      break;
    case 'panRight':
      end.x = start.x + visW * 0.14;
      break;
    case 'tiltUp':
      end.y = start.y - visH * 0.12;
      ease = 'inOut';
      break;
    case 'tiltDown':
      end.y = start.y + visH * 0.12;
      ease = 'inOut';
      break;
    case 'drift':
      end.x = start.x + visW * 0.03;
      end.zoom = start.zoom * 1.05;
      break;
  }
  const k0: CameraKey = { at: 0, x: r(start.x), y: r(start.y), zoom: Math.round(start.zoom * 100) / 100 };
  const k1: CameraKey = { at: 'shot.end', x: r(end.x), y: r(end.y), zoom: Math.round(end.zoom * 100) / 100, ease };
  if (dutch) {
    k0.rot = dutch;
    k1.rot = dutch * 1.2;
  }
  return [k0, k1];
}

// ---------------------------------------------------------------------------
// Compilador
// ---------------------------------------------------------------------------

export interface CompileResult {
  episode: EpisodeDef;
  warnings: string[];
}

export function compileScript(script: ScriptDef, series: SeriesDef): CompileResult {
  const warnings: string[] = [];
  const setTypeOf = new Map(script.sets.map((s) => [s.id, s.type]));
  const markOf = (setId: string, mark: string): Pos | undefined => SETS[setTypeOf.get(setId) ?? '']?.marks?.[mark];

  // ---- líneas
  const lines: Record<string, LineDef> = {};
  const lineIds = new Set<string>();
  const sceneLineIds: string[][] = [];
  script.scenes.forEach((sc) => {
    const ids: string[] = [];
    sc.lines.forEach((l, i) => {
      const id = l.id ?? `${sc.id}_l${i + 1}`;
      if (lines[id]) warnings.push(`Id de línea duplicado "${id}".`);
      lines[id] = {
        speaker: l.speaker,
        text: l.text,
        ...(l.tts ? { ttsText: l.tts } : {}),
        ...(l.emphasis?.length ? { emphasis: l.emphasis } : {}),
        ...(l.fx ? { fx: l.fx } : {}),
        ...(l.tempo ? { tempo: l.tempo } : {}),
      };
      lineIds.add(id);
      ids.push(id);
    });
    sceneLineIds.push(ids);
  });

  // ---- actores: posición actual (para encuadrar) y pistas
  const actorPos = new Map<string, Pos & { facing: 1 | -1 }>();
  const tracks = new Map<string, TrackItem[]>();
  for (const a of script.actors) {
    const m = a.mark ? markOf(a.set, a.mark) : undefined;
    actorPos.set(a.id, { x: a.x ?? m?.x ?? 0, y: a.y ?? m?.y ?? 0, facing: a.facing ?? 1 });
    tracks.set(a.id, [{ at: 0, action: 'idle', expression: 'neutral' }]);
  }
  const actorDef = new Map(script.actors.map((a) => [a.id, a]));
  const resolvePos = (setId: string, b: { mark?: string; x?: number; y?: number }): Pos | undefined => {
    if (b.mark) {
      const m = markOf(setId, b.mark);
      if (!m) warnings.push(`Marca "${b.mark}" no existe en el set ${setTypeOf.get(setId)}.`);
      return m;
    }
    if (isNum(b.x) && isNum(b.y)) return { x: b.x, y: b.y };
    return undefined;
  };
  const resolveLook = (setId: string, look: Blocking['look']): TrackItem['look'] => {
    if (look === undefined || look === null || look === 'camera' || Array.isArray(look)) return look as TrackItem['look'];
    const other = actorPos.get(look);
    if (other) return [other.x, other.y - 600];
    const m = markOf(setId, look);
    if (m) return [m.x, m.y - 300];
    warnings.push(`Mirada a "${look}": no es actor ni marca.`);
    return null;
  };

  // ---- estado de sets
  const setState = new Map<string, StateKey[]>(script.sets.map((s) => [s.id, [{ at: 0, ...(s.state ?? {}) } as StateKey]]));

  // ---- escenas
  const scenes: SceneDef[] = [];
  script.scenes.forEach((sc, si) => {
    const ids = sceneLineIds[si];
    if (!setTypeOf.has(sc.set)) warnings.push(`Escena ${sc.id}: set "${sc.set}" no declarado.`);
    if (sc.state && Object.keys(sc.state).length) {
      const { blend, ...vals } = sc.state as Record<string, unknown>;
      setState.get(sc.set)?.push({ at: `${sc.id}.start`, ...(isNum(blend) ? { blend } : {}), ...vals } as StateKey);
    }
    // bloqueo al inicio de la escena
    for (const [actorId, b] of Object.entries(sc.blocking ?? {})) {
      const a = actorDef.get(actorId);
      if (!a) {
        warnings.push(`Escena ${sc.id}: actor "${actorId}" no declarado.`);
        continue;
      }
      const item: TrackItem = { at: `${sc.id}.start`, blend: 0.01 };
      const pos = b.offstage ? { x: -3000, y: actorPos.get(actorId)!.y } : resolvePos(a.set, b);
      if (pos) {
        item.moveTo = pos;
        item.duration = 0.01;
        actorPos.set(actorId, { ...pos, facing: b.facing ?? actorPos.get(actorId)!.facing });
      }
      if (b.action) item.action = b.action;
      if (b.params) item.params = b.params;
      if (b.expression) item.expression = b.expression;
      if (b.hold !== undefined) item.hold = b.hold;
      if (b.facing) item.facing = b.facing;
      if (b.look !== undefined) item.look = resolveLook(a.set, b.look);
      tracks.get(actorId)!.push(item);
    }
    // golpes de acción dentro de la escena
    const moved = new Set<string>();
    const pendingPos = new Map<string, Pos>();
    for (const bt of sc.beats ?? []) {
      const at = sceneExpr(sc.id, bt.at, lineIds);
      if (bt.state) {
        const target = bt.set ?? sc.set;
        const { blend, ease, ...vals } = bt.state as Record<string, unknown>;
        setState.get(target)?.push({ at, ...(isNum(blend) ? { blend } : {}), ...(ease ? { ease } : {}), ...vals } as StateKey);
      }
      if (!bt.actor) continue;
      const a = actorDef.get(bt.actor);
      if (!a) {
        warnings.push(`Escena ${sc.id}: actor "${bt.actor}" no declarado.`);
        continue;
      }
      const item: TrackItem = { at };
      if (bt.action) item.action = bt.action;
      if (bt.params) item.params = bt.params;
      if (bt.expression) item.expression = bt.expression;
      if (bt.hold !== undefined) item.hold = bt.hold;
      if (bt.facing) item.facing = bt.facing;
      if (bt.look !== undefined) item.look = resolveLook(a.set, bt.look);
      if (bt.moveTo) {
        const pos = typeof bt.moveTo === 'string' ? resolvePos(a.set, { mark: bt.moveTo }) : bt.moveTo;
        if (pos) {
          item.moveTo = pos;
          item.duration = bt.duration ?? 1.5;
          item.ease = 'inOut';
          moved.add(bt.actor);
          pendingPos.set(bt.actor, pos);
        }
      }
      tracks.get(bt.actor)!.push(item);
    }

    // líneas con pausas
    const sceneLines = sc.lines.map((l, i) => ({
      line: ids[i],
      at: (i === 0 ? (l.gap ?? 0.3) : `${ids[i - 1]}.end+${l.gap ?? 0.3}`) as TimeExpr,
    }));
    const last = ids[ids.length - 1];
    const end: TimeExpr | undefined = last ? `${last}.end+${sc.endPad ?? 0.4}` : sc.durationTarget ?? 3;

    // planos
    const shots: ShotDef[] = sc.shots.map((s, i) => {
      const setId = s.set ?? sc.set;
      const setType = setTypeOf.get(setId) ?? '';
      const mod = SETS[setType];
      let base: { x: number; y: number; zoom: number } | undefined;
      if (s.framing === 'set') {
        base = mod?.cameras?.[s.subject ?? ''];
        if (!base) warnings.push(`Escena ${sc.id}, plano ${i + 1}: encuadre "${s.subject}" no existe en ${setType} (${Object.keys(mod?.cameras ?? {}).join(', ')}).`);
      } else if (s.subject && actorDef.has(s.subject.split('@')[0])) {
        // "actor@marca": encuadra al actor como si estuviera en esa marca (tras un desplazamiento dentro de la escena)
        const [actorId, atMark] = s.subject.split('@');
        const a = actorDef.get(actorId)!;
        if (a.set !== setId) warnings.push(`Escena ${sc.id}, plano ${i + 1}: "${actorId}" está en el set ${a.set}, no en ${setId}.`);
        let pos = actorPos.get(actorId)!;
        if (atMark) {
          const m = markOf(a.set, atMark);
          if (m) pos = { ...pos, ...m };
          else warnings.push(`Escena ${sc.id}, plano ${i + 1}: marca "${atMark}" no existe en ${a.set}.`);
        }
        const depth = mod?.depthScale ? mod.depthScale(pos.y) : 1;
        base = frameActor(s.framing, pos, (a.scale ?? 1) * depth, a.character, pos.facing);
        if (moved.has(actorId) && !atMark && i > 0)
          warnings.push(`Escena ${sc.id}, plano ${i + 1}: "${actorId}" se desplaza en esta escena; usa "${actorId}@<marca>" para encuadrarlo donde está en ese momento.`);
      } else if (s.subject) {
        const m = markOf(setId, s.subject);
        if (m) base = frameActor(s.framing, m, 0.55, 'carter', 1);
        else warnings.push(`Escena ${sc.id}, plano ${i + 1}: sujeto "${s.subject}" desconocido.`);
      } else {
        base = mod?.cameras?.general ?? mod?.cameras?.[Object.keys(mod?.cameras ?? {})[0]];
      }
      base ??= { x: (mod?.width ?? 1080) / 2, y: (mod?.height ?? 1920) / 2, zoom: 1 };
      const shot: ShotDef = {
        id: `${sc.id}_p${i + 1}`,
        at: i === 0 ? 0 : (sceneExprShot(sc.id, s.at, lineIds) ?? 0),
        set: setId,
        camera: applyMove(base, s.move ?? 'drift', s.dutch ?? 0),
      };
      if (s.transitionIn) shot.transitionIn = { type: s.transitionIn as never, duration: s.transitionIn === 'fade' ? 0.3 : 0.25 };
      if (s.transitionOut) shot.transitionOut = { type: s.transitionOut as never, duration: 0.25 };
      if (s.grade) shot.grade = s.grade;
      if (s.freezeAt !== undefined) shot.freezeAt = sceneExpr(sc.id, s.freezeAt, lineIds);
      if (s.shake) shot.shake = [{ at: 0, intensity: s.shake, duration: 0.6 }];
      const subs = s.subtitles ?? sc.subtitles;
      if (subs) shot.subtitles = subs;
      const overlays = [...(s.overlays ?? [])];
      if (sc.choice) {
        const ctaLine = sc.choice.ctaLine ?? last;
        overlays.push({
          type: 'choice',
          ...(i === 0 ? { at: 0.1 } : {}),
          props: {
            sinceTime: `${sc.id}.start+0.1`,
            ...(sc.choice.ctaWord && ctaLine ? { ctaTime: `${ctaLine}[${sc.choice.ctaWord}].start` } : {}),
            ...(sc.choice.likeWord && ctaLine ? { likeTime: `${ctaLine}[${sc.choice.likeWord}].start` } : {}),
            ...(sc.choice.like === false ? { like: '' } : typeof sc.choice.like === 'string' ? { like: sc.choice.like } : {}),
          },
        });
        shot.subtitles = 'none';
      }
      if (overlays.length) shot.overlays = overlays;
      return shot;
    });
    // la siguiente escena parte de donde quedó cada actor
    for (const [id, pos] of pendingPos) actorPos.set(id, { ...actorPos.get(id)!, ...pos });

    const scene: SceneDef = { id: sc.id, title: `${sc.function} — ${sc.emotion}`, lines: sceneLines, shots };
    if (end !== undefined) scene.end = end;
    if (sc.sfx?.length)
      scene.sfx = sc.sfx.map((x) => ({
        sound: x.sound,
        at: x.at === undefined ? 0 : isNum(x.at) ? x.at : (shotAt(x.at, lineIds, 0) as TimeExpr),
        ...(x.until !== undefined ? { until: isNum(x.until) ? x.until : (shotAt(x.until, lineIds, 0) as TimeExpr) } : {}),
        ...(x.loop ? { loop: true } : {}),
        ...(x.volume !== undefined ? { volume: x.volume } : {}),
        ...(x.fadeIn ? { fadeIn: x.fadeIn } : {}),
        ...(x.fadeOut ? { fadeOut: x.fadeOut } : {}),
      }));
    scenes.push(scene);
  });

  // ---- sets con actores
  const sets: SetInstanceDef[] = script.sets.map((s) => ({
    id: s.id,
    type: s.type,
    state: setState.get(s.id),
    actors: script.actors
      .filter((a) => a.set === s.id)
      .map((a) => {
        const m = a.mark ? markOf(a.set, a.mark) : undefined;
        return {
          id: a.id,
          character: a.character,
          x: a.x ?? m?.x ?? 0,
          y: a.y ?? m?.y ?? 0,
          scale: a.scale ?? 1,
          facing: a.facing ?? 1,
          z: a.z ?? 20,
          track: tracks.get(a.id)!,
        };
      }),
  }));

  const music: MusicCueDef[] = (script.music ?? []).map((m) => ({
    id: m.id,
    prompt: m.prompt,
    from: typeof m.from === 'string' && script.scenes.some((s) => s.id === m.from) ? `${m.from}.start` : m.from,
    to: typeof m.to === 'string' && script.scenes.some((s) => s.id === m.to) ? `${m.to}.end` : m.to,
    volume: m.volume ?? 0.5,
    fadeIn: m.fadeIn ?? 0.5,
    fadeOut: m.fadeOut ?? 1,
  }));

  for (const sp of new Set(Object.values(lines).map((l) => l.speaker)))
    if (!series.cast[sp]) warnings.push(`Hablante "${sp}" no está en el reparto de la serie ${series.id}.`);

  const episode: EpisodeDef = {
    id: script.id,
    series: script.series,
    number: script.number ?? 1,
    title: script.workingTitle,
    targetDuration: { min: Math.round(script.targetDuration * 0.92), max: Math.round(script.targetDuration * 1.08) },
    lines,
    sfx: script.sfx ?? {},
    music,
    sets,
    scenes,
    ...(script.decision ? { decision: script.decision } : {}),
  };
  return { episode, warnings };
}

function sceneExprShot(sceneId: string, at: TimeExpr | undefined, lineIds: Set<string>): TimeExpr | undefined {
  if (at === undefined) return undefined;
  if (isNum(at)) return at;
  return shotAt(at, lineIds, 0.1);
}

/** Campos editoriales obligatorios de un guion (además de lo técnico). */
export function checkScriptEditorial(s: ScriptDef): string[] {
  const out: string[] = [];
  for (const k of ['hook', 'premise', 'context', 'conflict', 'development', 'escalation', 'climax', 'reveal', 'resolution'] as const)
    if (!s.structure?.[k]?.trim()) out.push(`Falta structure.${k}.`);
  if (!s.logline?.trim()) out.push('Falta logline.');
  if (s.contentType !== 'ficcion_original' && !(s.sources ?? []).length) out.push(`contentType "${s.contentType}" exige fuentes verificables en "sources".`);
  for (const src of s.sources ?? []) if (!src.rights) out.push(`Fuente "${src.title}" sin situación de derechos.`);
  for (const sc of s.scenes) {
    if (!sc.function || !sc.emotion) out.push(`Escena ${sc.id}: indica función narrativa y emoción.`);
    if (!sc.shots.length) out.push(`Escena ${sc.id}: sin planos.`);
  }
  if (s.scenes[0] && s.scenes[0].lines[0] && (s.scenes[0].lines[0].gap ?? 0.3) > 0.8) out.push('El gancho tarda más de 0.8 s en empezar.');
  return out;
}
