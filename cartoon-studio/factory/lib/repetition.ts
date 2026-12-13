/**
 * Detector de repetición entre episodios (determinista, sin costo).
 *
 * Compara un guion con cada episodio anterior de la serie en cuatro planos:
 *   - palabras de contenido (texto hablado, estructura y decisión), sin los motivos de firma
 *   - motivos visuales: sets y estados del set usados (nota, golpes, ojos, mirilla…)
 *   - voces: lugares desde donde suenan (detrás de la puerta, susurro cercano…)
 *   - decisión final: forma y opciones
 * Devuelve una puntuación 0–1 por episodio y los elementos repetidos con nombre, para que el
 * crítico y el director creativo decidan. No juzga la calidad: solo mide la repetición.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../pipeline/lib/project';
import type { SeriesDef } from '../../src/engine/types';
import { placeOfFx } from './memory';

/**
 * Identidad de la serie: lo que se reutiliza A PROPÓSITO y no cuenta como repetición.
 * - nombres del reparto (personajes recurrentes) y palabras del título;
 * - `series/<s>/identidad.json` → {"sets": [tipos de set base], "words": [frases de firma]}.
 * Los sets "base" (la casa de la protagonista) son el escenario de la serie; los demás sets,
 * estados y objetos siguen contando, igual que las situaciones, las voces y las opciones.
 */
export interface SeriesIdentity { sets: string[]; words: string[] }
export function seriesIdentity(seriesId: string | undefined, series: SeriesDef | null): SeriesIdentity {
  const words = new Set<string>();
  const sets = new Set<string>();
  for (const c of Object.values(series?.cast ?? {})) if (c.name) words.add(c.name);
  if (series?.title) words.add(series.title);
  const f = seriesId ? path.join(ROOT, 'series', seriesId, 'identidad.json') : '';
  if (f && fs.existsSync(f)) {
    const j = JSON.parse(fs.readFileSync(f, 'utf8')) as { sets?: string[]; words?: string[] };
    for (const x of j.sets ?? []) sets.add(String(x));
    for (const x of j.words ?? []) words.add(String(x));
  }
  return { sets: [...sets], words: [...words] };
}
import type { ScriptDef } from './script';

const STOP = new Set(
  'para pero porque como cuando donde desde hasta sobre entre este esta estos estas ese esa esos esas aquel aquella algo alguien nadie nada todo toda todos todas otro otra otros otras mismo misma cada solo sola muy mas menos tambien entonces luego ahora antes despues aqui alli ella ellos ellas usted ustedes nosotros vosotros tiene tenia tenian habia habian esta estaba estaban eran fueron sera seria hace hacia puede podia quiere queria dice dijo decir hacer tener estar haber sido siendo ser porque aunque mientras sino tras segun contra sus suyo suya nuestro nuestra vuestro tuyo tuya mio mia cual cuales quien quienes cuyo cuya donde adonde ademas apenas casi siempre nunca jamas tanto tanta tantos tantas episodio escena capitulo'.split(' '),
);

const norm = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
/** Raíz muy simple: quita plurales y terminaciones verbales frecuentes para agrupar variantes. */
const stem = (w: string) => w.replace(/(aciones|acion|amente|mente|ando|iendo|aron|ieron|aba|aban|ado|ada|ados|adas|ido|ida|idos|idas)$/, '').replace(/(es|s)$/, '');

export function contentWords(text: string, signature: string[] = []): Map<string, number> {
  const sig = new Set(signature.flatMap((m) => norm(m).split(/[^a-z0-9]+/)).filter(Boolean).map(stem));
  const out = new Map<string, number>();
  for (const w of norm(text).split(/[^a-zñ0-9]+/)) {
    if (w.length < 4 || STOP.has(w)) continue;
    const s = stem(w);
    if (s.length < 3 || sig.has(s)) continue;
    out.set(s, (out.get(s) ?? 0) + 1);
  }
  return out;
}

export function scriptText(s: ScriptDef): string {
  const st = s.structure;
  return [
    s.logline,
    st.hook, st.premise, st.conflict, st.development, st.escalation, st.climax, st.reveal, st.resolution,
    ...s.scenes.flatMap((sc) => sc.lines.map((l) => l.text)),
    ...s.scenes.flatMap((sc) => sc.shots.flatMap((sh) => (sh.overlays ?? []).map((o) => String((o as { text?: string }).text ?? '')))),
    s.decision ? [s.decision.question, ...s.decision.options.map((o) => o.label)].join(' ') : '',
  ].join(' \n ');
}

/** Motivos visuales: sets, estados/eventos del set y objetos en mano (las acciones corporales son vocabulario, no motivo). */
export function visualMotifs(s: ScriptDef, identitySets: string[] = []): Set<string> {
  const out = new Set<string>();
  for (const x of s.sets) if (!identitySets.includes(x.type)) out.add(`set:${x.type}`);
  for (const sc of s.scenes) {
    for (const k of Object.keys(sc.state ?? {})) if (k !== 'blend') out.add(`estado:${k}`);
    for (const b of sc.beats ?? []) {
      for (const k of Object.keys(b.state ?? {})) if (k !== 'blend') out.add(`estado:${k}`);
      if (b.hold) out.add(`objeto:${b.hold}`);
    }
  }
  return out;
}

export function voicePlaces(s: ScriptDef, series: SeriesDef | null): Set<string> {
  const out = new Set<string>();
  for (const sc of s.scenes)
    for (const l of sc.lines) {
      const fx = l.fx ?? (series?.cast[l.speaker] as { fx?: string } | undefined)?.fx;
      const p = placeOfFx(fx);
      if (p !== 'narración' && p !== 'en escena') out.add(p);
    }
  return out;
}

const jaccard = <T>(a: Set<T>, b: Set<T>) => {
  if (!a.size && !b.size) return 0;
  let i = 0;
  for (const x of a) if (b.has(x)) i++;
  return i / (a.size + b.size - i);
};

export interface RepetitionReport {
  against: string;
  score: number;
  words: number;
  visual: number;
  voices: number;
  decision: number;
  sharedWords: string[];
  sharedVisual: string[];
  sharedVoices: string[];
  sameDecisionShape: boolean;
  level: 'baja' | 'media' | 'alta';
}

export function compareScripts(a: ScriptDef, b: ScriptDef, opts: { series?: SeriesDef | null; signature?: string[]; identity?: SeriesIdentity } = {}): RepetitionReport {
  const id = opts.identity ?? seriesIdentity(a.series, opts.series ?? null);
  const sig = [...(opts.signature ?? []), ...id.words];
  const wa = contentWords(scriptText(a), sig);
  const wb = contentWords(scriptText(b), sig);
  const words = jaccard(new Set(wa.keys()), new Set(wb.keys()));
  const sharedWords = [...wa.keys()].filter((w) => wb.has(w)).sort((x, y) => (wa.get(y)! + wb.get(y)!) - (wa.get(x)! + wb.get(x)!));
  const va = visualMotifs(a, id.sets);
  const vb = visualMotifs(b, id.sets);
  const visual = jaccard(va, vb);
  const pa = voicePlaces(a, opts.series ?? null);
  const pb = voicePlaces(b, opts.series ?? null);
  const voices = pa.size && pb.size ? jaccard(pa, pb) : 0;
  let decision = 0;
  let sameDecisionShape = false;
  if (a.decision && b.decision) {
    // Solo el contenido de las opciones: los íconos y el formato A/B son la firma de la serie.
    const la = contentWords(a.decision.options.map((o) => o.label).join(' '), sig);
    const lb = contentWords(b.decision.options.map((o) => o.label).join(' '), sig);
    decision = jaccard(new Set(la.keys()), new Set(lb.keys()));
    sameDecisionShape = a.decision.options.length === b.decision.options.length && decision >= 0.5;
  }
  // Las palabras pesan menos: dos historias del mismo universo comparten vocabulario por fuerza.
  const score = Math.round((0.3 * Math.min(1, words * 2) + 0.3 * visual + 0.2 * voices + 0.2 * decision) * 100) / 100;
  return {
    against: b.id,
    score,
    words: Math.round(words * 100) / 100,
    visual: Math.round(visual * 100) / 100,
    voices: Math.round(voices * 100) / 100,
    decision: Math.round(decision * 100) / 100,
    sharedWords: sharedWords.slice(0, 20),
    sharedVisual: [...va].filter((x) => vb.has(x)),
    sharedVoices: [...pa].filter((x) => pb.has(x)),
    sameDecisionShape,
    level: score >= 0.5 ? 'alta' : score >= 0.35 ? 'media' : 'baja',
  };
}

/** Compara con todos los episodios anteriores (no rechazados) y devuelve el peor caso primero. */
export function repetitionAgainst(s: ScriptDef, previous: ScriptDef[], opts: { series?: SeriesDef | null; signature?: string[] } = {}): RepetitionReport[] {
  const identity = seriesIdentity(s.series, opts.series ?? null);
  return previous
    .filter((p) => p.id !== s.id && (p.number ?? 0) < (s.number ?? 1e9))
    .map((p) => compareScripts(s, p, { ...opts, identity }))
    .sort((x, y) => y.score - x.score);
}

export function repetitionSummary(r: RepetitionReport): string {
  return `vs ${r.against}: repetición ${r.level} (${r.score}) · palabras ${r.words} [${r.sharedWords.slice(0, 8).join(', ')}] · motivos visuales ${r.visual} [${r.sharedVisual.join(', ')}] · voces ${r.voices} [${r.sharedVoices.join(', ')}] · decisión ${r.decision}${r.sameDecisionShape ? ' (misma forma)' : ''}`;
}
