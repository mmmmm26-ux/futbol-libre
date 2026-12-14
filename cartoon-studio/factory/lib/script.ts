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
  ObjectInstanceDef,
  ObjectKey,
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
import { OBJECTS } from '../../src/objects/registry';
import { lookFor, objectBox } from '../../src/objects/NarrativeObject';
import { heldObjectString, parseHeldObject } from '../../src/objects/types';

/**
 * Sonido de colgar: se reutiliza el golpe plástico del auricular que ya existe en la biblioteca
 * (mismo prompt y duración = 0 créditos). Un guion puede definir su propio "colgar" en "sfx".
 */
export const HANGUP_SFX = { prompt: 'Old telephone receiver picked up off the hook, plastic clunk', duration: 0.8, volume: 0.9 };
/** Instantes de las acciones de manipulación (deben coincidir con src/characters/actions.ts). */
export const GRAB_AT = 0.45;
export const RELEASE_AT = 0.5;
export const TIE_START = 0.3;
export const TIE_PULL = 1.4;
export const HANGUP_AT = 0.55;

/** "expr" + d segundos, con una sola compensación (la gramática de TimeExpr admite una). */
export function addOffset(e: TimeExpr, d: number): TimeExpr {
  if (typeof e === 'number') return Math.round((e + d) * 1000) / 1000;
  const m = /^(.*\.(?:start|end|mid))(?:([+-])(\d+(?:\.\d+)?))?$/.exec(e.trim());
  if (!m) return /^[+-]?\d+(\.\d+)?$/.test(e.trim()) ? Math.round((parseFloat(e) + d) * 1000) / 1000 : e;
  const off = Math.round(((m[3] ? parseFloat(m[3]) * (m[2] === '-' ? -1 : 1) : 0) + d) * 1000) / 1000;
  return off === 0 ? m[1] : `${m[1]}${off > 0 ? '+' : ''}${off}`;
}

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

/**
 * Tamaños de plano. "set": encuadre con nombre del set. "object": cámara del mundo sobre un objeto
 * narrativo (subject = id de la instancia en "objects"). "insert": primer plano legible del objeto
 * a pantalla completa (documentos, fechas, firmas, fotos, letreros), sin perder el sonido de la escena.
 */
export type Framing = 'establishing' | 'wide' | 'medium' | 'closeup' | 'extreme' | 'set' | 'object' | 'insert';
export type ActorFraming = Exclude<Framing, 'set' | 'object' | 'insert'>;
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
  /** Planos "object" e "insert": encuadra el detalle (focus del objeto: iniciales, fecha, firma) y no el objeto entero. */
  focus?: boolean;
  /** Plano "insert": estado del objeto que se ve (por defecto, el que tiene al empezar la escena). */
  objectState?: string;
  /** Plano "insert": superficie de fondo (wood, dark, ground, paper). */
  surface?: 'wood' | 'dark' | 'ground' | 'paper';
  /** Plano "insert": manos del personaje sosteniéndolo. */
  hands?: boolean;
}

/** Objeto narrativo colocado en un set del episodio (instancia de un objeto del catálogo). */
export interface ScriptObject {
  id: string;
  /** Id del objeto en el catálogo (config/objects.json o series/<serie>/objects.json). */
  object: string;
  set: string;
  mark?: string;
  x?: number;
  y?: number;
  scale?: number;
  rot?: number;
  z?: number;
  state?: string;
  /** false: no se ve hasta que un golpe lo muestre o alguien lo coloque. */
  visible?: boolean;
  /** Valores de las variables de texto del objeto ({nombre}, {fecha}). */
  vars?: Record<string, string>;
}

/** Cambio de un objeto en un golpe de acción. */
export interface ObjectChange {
  id: string;
  state?: string;
  visible?: boolean;
  mark?: string;
  x?: number;
  y?: number;
  rot?: number;
  scale?: number;
  /** Segundos que tarda en moverse (0 = salto). */
  duration?: number;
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
  /** El actor recoge el objeto (id de instancia): se agacha, lo agarra a los 0,45 s y queda en su mano. */
  pickUp?: string;
  /** El actor deja lo que sostiene en una marca o posición; con tie: true lo ata (pañuelo a un poste). */
  place?: { object: string; mark?: string; x?: number; y?: number; state?: string; tie?: boolean; height?: number };
  /** El actor mira el objeto (si lo sostiene, lo examina de cerca). */
  observe?: string;
  /** Cambios de objetos (estado, visibilidad, posición) en este instante. */
  objects?: ObjectChange[];
  /**
   * El actor cuelga el teléfono: acción, auricular fuera de la mano, estado del teléfono y sonido,
   * sincronizados en el golpe (0,55 s). true: el teléfono del set (receiverOn); o el id de un objeto teléfono.
   */
  hangUp?: true | string;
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
  /**
   * Momento exacto de la revelación dentro de la escena: id de línea o "línea[palabra]". Si falta, se
   * deduce de la estructura (revelación → acontecimiento → escena → línea que la cuenta).
   */
  revealAt?: string;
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
  /** Objetos narrativos del episodio (señales, papeles, telas, fotos, teléfonos…). */
  objects?: ScriptObject[];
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
const FRAMING_HEIGHT: Record<ActorFraming, number> = {
  extreme: 0.26,
  closeup: 0.46,
  medium: 0.8,
  wide: 1.6,
  establishing: 3.2,
};

export function frameActor(
  framing: ActorFraming,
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
  const extraSfx: Record<string, SfxDef> = {};

  // ---- objetos narrativos: posición, estado y quién los sostiene (para encuadrar y sincronizar)
  const objDecl = new Map((script.objects ?? []).map((o) => [o.id, o]));
  const objTracks = new Map<string, ObjectKey[]>();
  const objPos = new Map<string, Pos>();
  const objState = new Map<string, string | null>();
  const holder = new Map<string, string>(); // objeto -> actor que lo sostiene
  const holding = new Map<string, string>(); // actor -> objeto
  for (const o of script.objects ?? []) {
    const def = OBJECTS[o.object];
    if (!def) warnings.push(`Objeto "${o.object}" (${o.id}) no existe en el catálogo de objetos.`);
    if (!setTypeOf.has(o.set)) warnings.push(`Objeto ${o.id}: set "${o.set}" no declarado.`);
    const m = o.mark ? markOf(o.set, o.mark) : undefined;
    if (o.mark && !m) warnings.push(`Objeto ${o.id}: marca "${o.mark}" no existe en ${setTypeOf.get(o.set)}.`);
    objPos.set(o.id, { x: o.x ?? m?.x ?? 0, y: o.y ?? m?.y ?? 0 });
    objState.set(o.id, o.state ?? def?.defaultState ?? null);
    objTracks.set(o.id, []);
  }
  const objDefOf = (id: string) => OBJECTS[objDecl.get(id)?.object ?? ''];
  /** Caja del objeto en el mundo (para encuadrarlo y para mirarlo). */
  const objWorldBox = (id: string, focus = false) => {
    const d = objDecl.get(id)!;
    const def = objDefOf(id);
    const p = objPos.get(id)!;
    const k = d.scale ?? 1;
    if (!def) return { x0: p.x - 100, y0: p.y - 200, x1: p.x + 100, y1: p.y };
    const L = lookFor(def, objState.get(id), d.vars);
    const b = objectBox(def, L);
    if (focus && def.focus) {
      const top = def.kind === 'sign' ? -((L.postHeight ?? 0) + def.size.h) : b.y0;
      const left = def.kind === 'sign' ? -def.size.w / 2 : b.x0;
      return { x0: p.x + (left + def.focus.x) * k, y0: p.y + (top + def.focus.y) * k, x1: p.x + (left + def.focus.x + def.focus.w) * k, y1: p.y + (top + def.focus.y + def.focus.h) * k };
    }
    return { x0: p.x + b.x0 * k, y0: p.y + b.y0 * k, x1: p.x + b.x1 * k, y1: p.y + b.y1 * k };
  };
  const knownObject = (sc: string, id: string | undefined, what: string): boolean => {
    if (id && objDecl.has(id)) return true;
    warnings.push(`Escena ${sc}: ${what} «${id}» no está declarado en "objects".`);
    return false;
  };
  const pushObj = (id: string, key: ObjectKey) => objTracks.get(id)?.push(key);
  /** Altura de la mano (0 pies .. 1 cabeza) para alcanzar el punto y del mundo desde la posición del actor. */
  const reachHeight = (actorId: string, y: number, feetY: number) => {
    const ac = actorDef.get(actorId)!;
    const H = (CHARACTER_META[ac.character]?.height ?? 1240) * (ac.scale ?? 1);
    return Math.round(Math.max(0, Math.min(1, (feetY - y) / H)) * 100) / 100;
  };
  /** "hold" escrito a mano en el bloqueo o un golpe: quién sostiene qué instancia (para place/observe). */
  const noteHold = (actorId: string, hold: string | null | undefined, setId: string) => {
    if (hold === undefined) return;
    const prev = holding.get(actorId);
    if (prev) {
      holder.delete(prev);
      holding.delete(actorId);
    }
    const h = typeof hold === 'string' ? parseHeldObject(hold) : null;
    if (!h) return;
    // Sostener solo una parte (el auricular) no saca el objeto del set.
    if (OBJECTS[h.id] && lookFor(OBJECTS[h.id], h.state).part) return;
    const inst = (script.objects ?? []).find((o) => o.object === h.id && o.set === setId && !holder.has(o.id)) ?? (script.objects ?? []).find((o) => o.object === h.id && !holder.has(o.id));
    if (inst) {
      holder.set(inst.id, actorId);
      holding.set(actorId, inst.id);
    }
  };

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
      noteHold(actorId, b.hold, a.set);
      if (b.facing) item.facing = b.facing;
      if (b.look !== undefined) item.look = resolveLook(a.set, b.look);
      tracks.get(actorId)!.push(item);
    }
    // golpes de acción dentro de la escena
    const hangups: { scene: string; at: TimeExpr }[] = [];
    const sceneObjStart = new Map(objState);
    const moved = new Set<string>();
    const pendingPos = new Map<string, Pos>();
    for (const bt of sc.beats ?? []) {
      const at = sceneExpr(sc.id, bt.at, lineIds);
      if (bt.state) {
        const target = bt.set ?? sc.set;
        const { blend, ease, ...vals } = bt.state as Record<string, unknown>;
        setState.get(target)?.push({ at, ...(isNum(blend) ? { blend } : {}), ...(ease ? { ease } : {}), ...vals } as StateKey);
      }
      for (const ch of bt.objects ?? []) {
        if (!knownObject(sc.id, ch.id, 'el objeto')) continue;
        const d = objDecl.get(ch.id)!;
        const key: ObjectKey = { at };
        const pos = ch.mark ? markOf(d.set, ch.mark) : isNum(ch.x) && isNum(ch.y) ? { x: ch.x, y: ch.y } : undefined;
        if (ch.mark && !pos) warnings.push(`Escena ${sc.id}: marca "${ch.mark}" no existe en ${setTypeOf.get(d.set)}.`);
        if (pos) {
          key.x = pos.x;
          key.y = pos.y;
          if (ch.duration) {
            key.duration = ch.duration;
            key.ease = 'inOut';
          }
          objPos.set(ch.id, pos);
        }
        if (ch.state !== undefined) {
          key.state = ch.state;
          objState.set(ch.id, ch.state);
        }
        if (ch.visible !== undefined) key.visible = ch.visible;
        if (ch.rot !== undefined) key.rot = ch.rot;
        if (ch.scale !== undefined) key.scale = ch.scale;
        pushObj(ch.id, key);
      }
      if (!bt.actor) {
        if (bt.pickUp || bt.place || bt.observe || bt.hangUp) warnings.push(`Escena ${sc.id}: pickUp, place, observe y hangUp necesitan "actor".`);
        continue;
      }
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
      noteHold(bt.actor, bt.hold, a.set);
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
      const extra: TrackItem[] = [];
      // Recoger: el objeto pasa del set a la mano justo cuando la mano lo agarra.
      if (bt.pickUp && knownObject(sc.id, bt.pickUp, 'el objeto a recoger')) {
        const id = bt.pickUp;
        const d = objDecl.get(id)!;
        const def = objDefOf(id);
        if (def && !def.holdable) warnings.push(`Escena ${sc.id}: «${def.id}» no se puede sostener (holdable).`);
        if (d.set !== a.set) warnings.push(`Escena ${sc.id}: ${bt.actor} está en ${a.set} y el objeto ${id} en ${d.set}.`);
        if (holder.has(id)) warnings.push(`Escena ${sc.id}: ${id} ya está en la mano de ${holder.get(id)}.`);
        const ap = { ...actorPos.get(bt.actor)!, ...(pendingPos.get(bt.actor) ?? {}) };
        const op = objPos.get(id)!;
        if (Math.abs(ap.x - op.x) > 450) warnings.push(`Escena ${sc.id}: ${bt.actor} está a ${Math.round(Math.abs(ap.x - op.x))} unidades de ${id}; acércalo antes (moveTo) para recogerlo.`);
        if (!bt.action) item.action = 'pickUp';
        const box = objWorldBox(id);
        const h = Math.max(0, Math.min(1, (ap.y - (box.y0 + box.y1) / 2) / 1000));
        if (!bt.params) item.params = { height: Math.round(h * 100) / 100 };
        const st = objState.get(id);
        extra.push({ at: addOffset(at, GRAB_AT), hold: heldObjectString(def?.id ?? d.object, st, d.vars) });
        pushObj(id, { at: addOffset(at, GRAB_AT), visible: false });
        holder.set(id, bt.actor);
        holding.set(bt.actor, id);
      }
      // Colocar o atar: el objeto sale de la mano y aparece en su sitio en el instante en que se suelta.
      if (bt.place && knownObject(sc.id, bt.place.object, 'el objeto a colocar')) {
        const id = bt.place.object;
        const d = objDecl.get(id)!;
        if (holder.get(id) !== bt.actor) warnings.push(`Escena ${sc.id}: ${bt.actor} coloca ${id} sin tenerlo en la mano (usa pickUp antes o "hold" en el bloqueo).`);
        const pos = bt.place.mark ? markOf(d.set, bt.place.mark) : isNum(bt.place.x) && isNum(bt.place.y) ? { x: bt.place.x, y: bt.place.y } : objPos.get(id);
        if (bt.place.mark && !pos) warnings.push(`Escena ${sc.id}: marca "${bt.place.mark}" no existe en ${setTypeOf.get(d.set)}.`);
        const tie = !!bt.place.tie;
        if (!bt.action) item.action = tie ? 'tie' : 'place';
        if (!bt.params) item.params = { height: isNum(bt.place.height) ? bt.place.height : pos ? reachHeight(bt.actor, pos.y, (pendingPos.get(bt.actor) ?? actorPos.get(bt.actor)!).y) : tie ? 0.55 : 0.4 };
        const release = addOffset(at, tie ? TIE_START : RELEASE_AT);
        extra.push({ at: release, hold: null });
        const key: ObjectKey = { at: release, visible: true };
        if (pos) {
          key.x = pos.x;
          key.y = pos.y;
          objPos.set(id, pos);
        }
        if (bt.place.state && !tie) {
          key.state = bt.place.state;
          objState.set(id, bt.place.state);
        }
        pushObj(id, key);
        if (tie && bt.place.state) {
          pushObj(id, { at: addOffset(at, TIE_PULL), state: bt.place.state });
          objState.set(id, bt.place.state);
        }
        holder.delete(id);
        holding.delete(bt.actor);
      }
      // Observar: mira el objeto; si lo sostiene, lo examina de cerca.
      if (bt.observe && knownObject(sc.id, bt.observe, 'el objeto a observar')) {
        if (holder.get(bt.observe) === bt.actor) {
          if (!bt.action) item.action = 'examine';
        } else {
          const b = objWorldBox(bt.observe);
          if (bt.look === undefined) item.look = [r((b.x0 + b.x1) / 2), r((b.y0 + b.y1) / 2)];
        }
      }
      // Colgar: el golpe del auricular, el estado del teléfono y el sonido en el mismo instante.
      if (bt.hangUp) {
        if (!bt.action) item.action = 'hangUp';
        const click = addOffset(at, HANGUP_AT);
        extra.push({ at: click, hold: null });
        if (typeof bt.hangUp === 'string') {
          if (knownObject(sc.id, bt.hangUp, 'el teléfono')) {
            const def = objDefOf(bt.hangUp);
            if (!bt.params) {
              const b = objWorldBox(bt.hangUp);
              item.params = { height: reachHeight(bt.actor, b.y0 + 60, (pendingPos.get(bt.actor) ?? actorPos.get(bt.actor)!).y) };
            }
            const st = def ? Object.entries(def.states ?? {}).find(([, l]) => l.receiver === 'on')?.[0] : undefined;
            if (!st) warnings.push(`Escena ${sc.id}: el objeto ${bt.hangUp} no tiene un estado con el auricular colgado (receiver "on").`);
            else {
              pushObj(bt.hangUp, { at: click, state: st });
              objState.set(bt.hangUp, st);
            }
          }
        } else {
          const target = bt.set ?? a.set;
          const mod = SETS[setTypeOf.get(target) ?? ''];
          if (mod?.stateKeys?.includes('receiverOn')) setState.get(target)?.push({ at: click, receiverOn: 1, ...(mod.stateKeys.includes('receiverDangle') ? { receiverDangle: 0 } : {}), ...(mod.stateKeys.includes('phoneRing') ? { phoneRing: 0 } : {}) } as StateKey);
          else warnings.push(`Escena ${sc.id}: el set ${setTypeOf.get(target)} no tiene teléfono (receiverOn); declara un objeto teléfono y usa hangUp: "<id>".`);
        }
        if (!script.sfx?.colgar) extraSfx.colgar = { prompt: HANGUP_SFX.prompt, duration: HANGUP_SFX.duration };
        hangups.push({ scene: sc.id, at: click });
      }
      tracks.get(bt.actor)!.push(...extra);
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
      let insert: OverlayDef | undefined;
      if (s.framing === 'object' || s.framing === 'insert') {
        const id = s.subject ?? '';
        if (!objDecl.has(id)) warnings.push(`Escena ${sc.id}, plano ${i + 1}: el objeto "${id}" no está declarado en "objects".`);
        else {
          const d = objDecl.get(id)!;
          // Un inserto ocupa toda la pantalla: el objeto puede vivir en otro set (la cámara del mundo no se ve).
          const elsewhere = d.set !== setId && !holder.has(id);
          if (elsewhere && s.framing === 'object') warnings.push(`Escena ${sc.id}, plano ${i + 1}: el objeto ${id} está en el set ${d.set}, no en ${setId}.`);
          const who = holder.get(id);
          if (elsewhere && s.framing === 'insert') base = mod?.cameras?.general ?? mod?.cameras?.[Object.keys(mod?.cameras ?? {})[0]];
          else if (who && s.framing === 'object') {
            const ac = actorDef.get(who)!;
            const p = actorPos.get(who)!;
            const depth = mod?.depthScale ? mod.depthScale(p.y) : 1;
            base = frameActor('closeup', p, (ac.scale ?? 1) * depth, ac.character, p.facing);
          } else {
            const b = objWorldBox(id, !!s.focus);
            const bw = Math.max(40, b.x1 - b.x0);
            const bh = Math.max(40, b.y1 - b.y0);
            const zoom = Math.max(0.3, Math.min(8, Math.min((1920 * (s.focus ? 0.42 : 0.36)) / bh, (1080 * (s.focus ? 0.78 : 0.62)) / bw)));
            // dentro del set: sin fondo vacío alrededor
            const W = mod?.width ?? 1080;
            const H = mod?.height ?? 1920;
            const z = Math.max(zoom, 1080 / W, 1920 / H);
            const halfW = 540 / z;
            const halfH = 960 / z;
            const cx = Math.min(W - halfW, Math.max(halfW, (b.x0 + b.x1) / 2));
            const cy = Math.min(H - halfH, Math.max(halfH, (b.y0 + b.y1) / 2 + (1920 / z) * 0.04));
            base = { x: r(cx), y: r(cy), zoom: Math.round(z * 100) / 100 };
          }
          if (s.framing === 'insert') {
            const def = objDefOf(id);
            const st = s.objectState ?? sceneObjStart.get(id) ?? null;
            if (s.objectState && def && !def.states?.[s.objectState]) warnings.push(`Escena ${sc.id}, plano ${i + 1}: estado "${s.objectState}" no existe en ${def.id}.`);
            insert = {
              type: 'objectInsert',
              props: {
                object: def?.id ?? d.object,
                ...(st ? { state: st } : {}),
                ...(d.vars ? { vars: d.vars } : {}),
                ...(s.focus ? { focus: true } : {}),
                ...(s.surface ? { surface: s.surface } : {}),
                ...(s.hands ? { hands: true } : {}),
              } as OverlayDef['props'],
            };
          }
        }
      } else if (s.framing === 'set') {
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
      const overlays = [...(insert ? [insert] : []), ...(s.overlays ?? [])];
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
    // el golpe del auricular suena en el mismo instante en que el teléfono cambia de estado
    if (hangups.length) scene.sfx = [...(scene.sfx ?? []), ...hangups.map((h) => ({ sound: 'colgar', at: h.at, volume: HANGUP_SFX.volume }))];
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
    ...((): { objects?: ObjectInstanceDef[] } => {
      const list = (script.objects ?? [])
        .filter((o) => o.set === s.id)
        .map((o) => {
          const m = o.mark ? markOf(o.set, o.mark) : undefined;
          const inst: ObjectInstanceDef = { id: o.id, object: o.object, x: o.x ?? m?.x ?? 0, y: o.y ?? m?.y ?? 0 };
          if (o.scale !== undefined) inst.scale = o.scale;
          if (o.rot !== undefined) inst.rot = o.rot;
          if (o.z !== undefined) inst.z = o.z;
          if (o.state) inst.state = o.state;
          if (o.visible === false) inst.visible = false;
          if (o.vars) inst.vars = o.vars;
          const tr = objTracks.get(o.id) ?? [];
          if (tr.length) inst.track = tr;
          return inst;
        });
      return list.length ? { objects: list } : {};
    })(),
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
    sfx: { ...(script.sfx ?? {}), ...extraSfx },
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
