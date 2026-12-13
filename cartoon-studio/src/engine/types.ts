/**
 * Formato de datos del motor.
 *
 * Hay dos niveles:
 *  1. Definiciones fuente (SeriesDef / EpisodeDef): JSON escrito a mano, con tiempos
 *     expresados como "expresiones de tiempo" que pueden anclarse a la duración real
 *     de los audios ("n1.end+0.4", "s2.start", "shot.end-1", 3.5 ...).
 *  2. Timeline resuelto (Timeline): generado por pipeline/timeline.ts a partir del
 *     episodio + los audios reales de ElevenLabs. Todos los tiempos son segundos
 *     absolutos del episodio. Remotion solo consume este archivo.
 */

/** Número de segundos o expresión "ancla(+/-offset)". */
export type TimeExpr = number | string;

export type Ease =
  | 'linear'
  | 'in'
  | 'out'
  | 'inOut'
  | 'back'
  | 'elastic'
  | 'step';

// ---------------------------------------------------------------------------
// Serie
// ---------------------------------------------------------------------------

export interface VoiceSettings {
  stability?: number;
  similarity_boost?: number;
  style?: number;
  use_speaker_boost?: boolean;
  speed?: number;
}

export interface CastMember {
  name: string;
  /** Rig del personaje que hace lip-sync cuando esta voz habla (si está en escena). */
  character?: string;
  voice: {
    provider: 'elevenlabs';
    voiceId: string;
    model?: string;
    settings?: VoiceSettings;
  };
  /** Cadena de efectos FFmpeg predefinida (ver pipeline/lib/ffmpeg.ts). */
  fx?: string;
  /** Tempo por defecto de esta voz. */
  tempo?: number;
  subtitleColor: string;
  subtitleStyle?: 'normal' | 'eerie';
}

/** Estilo visual de la serie (permite producir series con estéticas distintas con el mismo motor). */
export interface SeriesStyle {
  /** 'cartoon' (color pleno) | 'noir1920' (desaturado, alto contraste, película antigua) */
  look?: string;
  titleFont?: string;
  subtitleFont?: string;
  captionFont?: string;
  subtitleSize?: number;
  emphasisColor?: string;
}

export interface SeriesDef {
  id: string;
  style?: SeriesStyle;
  title: string;
  subtitle?: string;
  fps: number;
  width: number;
  height: number;
  language: string;
  cast: Record<string, CastMember>;
}

// ---------------------------------------------------------------------------
// Episodio (fuente)
// ---------------------------------------------------------------------------

export interface LineDef {
  speaker: string;
  text: string;
  /** Texto enviado al TTS si difiere del subtítulo (pausas, pronunciación). */
  ttsText?: string;
  fx?: string;
  /** Tempo de la voz (atempo de FFmpeg, sin cambiar el tono); las marcas de tiempo se reescalan. */
  tempo?: number;
  settings?: VoiceSettings;
  subtitle?: boolean;
  /** Palabras a destacar en los subtítulos. */
  emphasis?: string[];
}

export interface SfxDef {
  /** Prompt para ElevenLabs Sound Effects. */
  prompt: string;
  duration?: number;
  promptInfluence?: number;
  /** Cadena FFmpeg extra (ej. "lowpass=f=800"). */
  ffmpeg?: string;
}

export interface MusicCueDef {
  id: string;
  prompt: string;
  from: TimeExpr;
  to: TimeExpr;
  volume?: number;
  fadeIn?: number;
  fadeOut?: number;
}

export interface SceneLineRef {
  line: string;
  at?: TimeExpr;
  volume?: number;
}

export interface SceneSfxRef {
  sound: string;
  at: TimeExpr;
  until?: TimeExpr;
  volume?: number;
  fadeIn?: number;
  fadeOut?: number;
  loop?: boolean;
  playbackRate?: number;
}

export interface CameraKey {
  at: TimeExpr;
  x: number;
  y: number;
  zoom: number;
  rot?: number;
  ease?: Ease;
}

export interface ShakeDef {
  at: TimeExpr;
  intensity: number;
  duration: number;
}

export type TransitionType =
  | 'cut'
  | 'fade'
  | 'iris'
  | 'flash'
  | 'whip'
  | 'zoomBlur';

export interface TransitionDef {
  type: TransitionType;
  duration?: number;
}

export interface OverlayDef {
  type: string;
  at?: TimeExpr;
  until?: TimeExpr;
  props?: Record<string, unknown>;
}

export interface ShotDef {
  id?: string;
  at: TimeExpr;
  set: string;
  camera: CameraKey[];
  shake?: ShakeDef[];
  transitionIn?: TransitionDef;
  transitionOut?: TransitionDef;
  /** Etalonaje: 'none' | 'freeze' | 'cold' | 'warm' */
  grade?: string;
  /** Congela el mundo en este instante (relativo al plano). */
  freezeAt?: TimeExpr;
  overlays?: OverlayDef[];
  subtitles?: 'bottom' | 'top' | 'center' | 'none';
  /** Desenfoque de movimiento global por velocidad de cámara (0..1). */
  motionBlur?: number;
}

export interface SceneDef {
  id: string;
  title?: string;
  lines?: SceneLineRef[];
  sfx?: SceneSfxRef[];
  minDuration?: number;
  /** Fin explícito de la escena; si no se da, fin = último audio + pad. */
  end?: TimeExpr;
  pad?: number;
  shots: ShotDef[];
}

export interface StateKey {
  at: TimeExpr;
  /** Segundos de interpolación hacia el nuevo valor. */
  blend?: number;
  ease?: Ease;
  [key: string]: unknown;
}

export interface TrackItem {
  at: TimeExpr;
  until?: TimeExpr;
  action?: string;
  params?: Record<string, number | string | boolean>;
  expression?: string;
  look?: [number, number] | 'camera' | null;
  moveTo?: { x: number; y: number };
  duration?: number;
  ease?: Ease;
  hold?: string | null;
  holdHand?: 'L' | 'R';
  facing?: 1 | -1;
  z?: number;
  blend?: number;
}

export interface ActorDef {
  id: string;
  character: string;
  x: number;
  y: number;
  scale?: number;
  facing?: 1 | -1;
  z?: number;
  track: TrackItem[];
}

/** Cambio de un objeto narrativo en un instante: moverlo, girarlo, cambiar su estado o mostrarlo/ocultarlo. */
export interface ObjectKey {
  at: TimeExpr;
  x?: number;
  y?: number;
  rot?: number;
  scale?: number;
  z?: number;
  state?: string;
  visible?: boolean;
  /** Segundos para llegar a la nueva posición/escala/giro (0 = salto). */
  duration?: number;
  ease?: Ease;
}

/** Objeto narrativo colocado en un set (definido en objects.json; ver src/objects). */
export interface ObjectInstanceDef {
  id: string;
  object: string;
  x: number;
  y: number;
  scale?: number;
  rot?: number;
  z?: number;
  state?: string;
  visible?: boolean;
  /** Valores de las variables de texto del objeto ({nombre}, {fecha}…). */
  vars?: Record<string, string>;
  track?: ObjectKey[];
}

export interface SetInstanceDef {
  id: string;
  type: string;
  state?: StateKey[];
  actors?: ActorDef[];
  objects?: ObjectInstanceDef[];
}

export interface DecisionOption {
  key: string;
  label: string;
  icon: string;
}

export interface DecisionDef {
  question: string;
  options: DecisionOption[];
  cta?: string;
}

export interface EpisodeDef {
  id: string;
  series: string;
  number: number;
  title: string;
  targetDuration?: { min: number; max: number };
  lines: Record<string, LineDef>;
  sfx: Record<string, SfxDef>;
  music?: MusicCueDef[];
  sets: SetInstanceDef[];
  scenes: SceneDef[];
  decision?: DecisionDef;
}

// ---------------------------------------------------------------------------
// Audio generado (manifest)
// ---------------------------------------------------------------------------

export interface CharTiming {
  c: string;
  s: number;
  e: number;
}

export interface AudioManifestEntry {
  file: string; // relativo a public/
  duration: number;
  hash: string;
  chars?: CharTiming[];
}

export interface AudioManifest {
  episode: string;
  lines: Record<string, AudioManifestEntry>;
  sfx: Record<string, AudioManifestEntry>;
  music: Record<string, AudioManifestEntry>;
}

// ---------------------------------------------------------------------------
// Timeline resuelto (lo que consume Remotion)
// ---------------------------------------------------------------------------

export interface Word {
  text: string;
  start: number;
  end: number;
}

export interface Viseme {
  t: number;
  v: string;
}

export interface ResolvedLine {
  id: string;
  speaker: string;
  character?: string;
  text: string;
  start: number;
  end: number;
  src: string;
  volume: number;
  words: Word[];
  visemes: Viseme[];
  color: string;
  style: 'normal' | 'eerie';
  subtitle: boolean;
  emphasis: string[];
}

export interface ResolvedSound {
  id: string;
  src: string;
  start: number;
  end: number;
  volume: number;
  fadeIn: number;
  fadeOut: number;
  loop: boolean;
  playbackRate: number;
  srcDuration: number;
  kind: 'sfx' | 'music';
}

export interface ResolvedCameraKey {
  t: number;
  x: number;
  y: number;
  zoom: number;
  rot: number;
  ease: Ease;
}

export interface ResolvedOverlay {
  type: string;
  start: number;
  end: number;
  props: Record<string, unknown>;
}

export interface ResolvedShot {
  id: string;
  scene: string;
  set: string;
  start: number;
  end: number;
  camera: ResolvedCameraKey[];
  shake: { t: number; intensity: number; duration: number }[];
  transitionIn: { type: TransitionType; duration: number };
  transitionOut: { type: TransitionType; duration: number };
  grade: string;
  freezeAt: number | null;
  overlays: ResolvedOverlay[];
  subtitles: 'bottom' | 'top' | 'center' | 'none';
  motionBlur: number;
}

export interface ResolvedStateKey {
  t: number;
  blend: number;
  ease: Ease;
  values: Record<string, number | string | boolean>;
}

export interface ResolvedTrackItem extends Omit<TrackItem, 'at' | 'until'> {
  t: number;
  until: number | null;
}

export interface ResolvedActor extends Omit<ActorDef, 'track'> {
  scale: number;
  facing: 1 | -1;
  z: number;
  track: ResolvedTrackItem[];
}

export interface ResolvedObjectKey extends Omit<ObjectKey, 'at'> {
  t: number;
}

export interface ResolvedObject {
  id: string;
  object: string;
  x: number;
  y: number;
  scale: number;
  rot: number;
  z: number;
  state: string | null;
  visible: boolean;
  vars?: Record<string, string>;
  track: ResolvedObjectKey[];
}

export interface ResolvedSet {
  id: string;
  type: string;
  state: ResolvedStateKey[];
  actors: ResolvedActor[];
  /** Objetos narrativos (ausente en timelines antiguos). */
  objects?: ResolvedObject[];
}

export interface Timeline {
  series: { id: string; title: string; subtitle?: string; style: SeriesStyle };
  episode: { id: string; number: number; title: string };
  fps: number;
  width: number;
  height: number;
  duration: number;
  durationInFrames: number;
  scenes: { id: string; start: number; end: number }[];
  shots: ResolvedShot[];
  lines: ResolvedLine[];
  sounds: ResolvedSound[];
  sets: Record<string, ResolvedSet>;
  decision?: DecisionDef;
}
