/**
 * Criterios de retención adaptados al género (config/generos.json). Sin costo: reglas de oficio
 * aplicadas al guion. No sustituyen al crítico; le dan evidencias y le dicen qué pedir.
 * Nunca se sacrifica la lógica por retención: estas comprobaciones solo señalan, no reescriben.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../pipeline/lib/project';
import { SPANISH_CHARS_PER_SEC } from './validate';
import type { ScriptDef } from './script';
import { keyWords, type MemoryFinding } from './memory';

/** Coincidencia de palabras clave entre dos textos (0–1, sobre el más corto). */
const overlapWords = (a: string, b: string) => {
  const x = keyWords(a);
  const y = keyWords(b);
  if (!x.size || !y.size) return 0;
  let n = 0;
  for (const w of x) if (y.has(w)) n++;
  return n / Math.min(x.size, y.size);
};

export interface GenreProfile {
  label: string;
  hookMaxSeconds: number;
  /** Fracción del episodio donde debe caer la revelación. */
  revealWindow: [number, number];
  minCluesBeforeReveal: number;
  requireSilenceBeforeReveal: boolean;
  maxCtas: number;
  ctaFinalOnly: boolean;
  requireDecision: boolean;
  /** Exige revisión factual (fuentes y tipo de afirmación). */
  factual: boolean;
  principles: string[];
  avoid: string[];
}
interface GenresFile { seriesGenre: Record<string, string>; channelGenre: Record<string, string>; genres: Record<string, GenreProfile> }

export const loadGenres = (): GenresFile => JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'generos.json'), 'utf8')) as GenresFile;

/** Género de una serie: series.json → genre, config/generos.json → seriesGenre, el canal que la contiene, o «general». */
export function genreOf(series: string): { id: string; profile: GenreProfile } {
  const g = loadGenres();
  let id: string | undefined;
  const sf = path.join(ROOT, 'series', series, 'series.json');
  if (fs.existsSync(sf)) id = (JSON.parse(fs.readFileSync(sf, 'utf8')) as { genre?: string }).genre;
  id ??= g.seriesGenre[series];
  if (!id) {
    const dir = path.join(ROOT, 'config', 'channels');
    for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
      const ch = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as { id: string; series?: string[] };
      if (ch.series?.includes(series) && g.channelGenre[ch.id]) {
        id = g.channelGenre[ch.id];
        break;
      }
    }
  }
  if (!id || !g.genres[id]) id = 'general';
  return { id, profile: g.genres[id] };
}

export function genreForPrompt(series: string): string {
  const { id, profile: p } = genreOf(series);
  return [
    `### CRITERIOS DEL GÉNERO «${p.label}» (${id}) — reglas editoriales del estudio, no estadísticas`,
    `- Gancho: la primera frase plantea la pregunta en ≤ ${p.hookMaxSeconds} s.`,
    `- Revelación entre el ${Math.round(p.revealWindow[0] * 100)} % y el ${Math.round(p.revealWindow[1] * 100)} % del episodio${p.minCluesBeforeReveal ? `, con al menos ${p.minCluesBeforeReveal} pista(s) mostradas antes` : ''}${p.requireSilenceBeforeReveal ? ', precedida de un silencio breve' : ''}.`,
    `- Llamadas a la acción: máximo ${p.maxCtas}${p.ctaFinalOnly ? ', solo al final' : ''}, integradas en la historia y distintas de las de episodios anteriores.`,
    p.requireDecision ? '- Termina con una decisión A/B que sea un dilema real.' : '',
    p.factual ? '- Contenido con hechos: cada afirmación importante va en "claims" con su tipo y fuente (ver reglas de veracidad).' : '',
    ...p.principles.map((x) => `- ${x}`),
    `- Evitar: ${p.avoid.join('; ')}.`,
  ].filter(Boolean).join('\n');
}

// ---------------------------------------------------------------------------
// Tiempos estimados (antes del audio): caracteres hablados / velocidad media.

export interface EstScene { id: string; start: number; end: number; lines: { speaker: string; text: string; start: number; end: number }[]; endPad: number; maxGap: number }

export function estimateTimes(s: ScriptDef): { scenes: EstScene[]; duration: number } {
  let t = 0;
  const scenes: EstScene[] = [];
  for (const sc of s.scenes) {
    const start = t;
    const lines: EstScene['lines'] = [];
    let maxGap = 0;
    for (const l of sc.lines) {
      const gap = l.gap ?? 0.3;
      maxGap = Math.max(maxGap, gap);
      t += gap;
      const d = l.text.replace(/\s+/g, ' ').length / (SPANISH_CHARS_PER_SEC * (l.tempo ?? 1));
      lines.push({ speaker: l.speaker, text: l.text, start: t, end: t + d });
      t += d;
    }
    const endPad = sc.endPad ?? 0.4;
    t += endPad;
    if (sc.durationTarget && t - start < sc.durationTarget * 0.6 && !sc.lines.length) t = start + sc.durationTarget;
    scenes.push({ id: sc.id, start, end: t, lines, endPad, maxGap });
  }
  return { scenes, duration: t };
}

/**
 * Instante (estimado) en que ocurre la revelación principal: el acontecimiento real, no el inicio
 * de la escena que lo contiene. Orden de preferencia:
 *  1. `revealAt` explícito de una escena (línea o línea[palabra]);
 *  2. estructura aprobada: revelación → acontecimiento → escena ("story") → línea que la cuenta
 *     (más palabras en común) o, sin coincidencia, la posición del acontecimiento dentro de la escena;
 *  3. escena con función «revelación»: la línea que más se parece a structure.reveal;
 *  4. el inicio de esa escena.
 */
export function revealMoment(s: ScriptDef, est: EstScene[] = estimateTimes(s).scenes): { scene: number; at: number; basis: string } | null {
  const lineIdAt = (si: number, li: number) => s.scenes[si].lines[li].id ?? `${s.scenes[si].id}_l${li + 1}`;
  const atLine = (si: number, li: number, word?: string) => {
    const L = est[si].lines[li];
    if (!word) return L.start;
    const i = L.text.toLowerCase().indexOf(word.toLowerCase());
    return i < 0 ? L.start : L.start + ((L.end - L.start) * i) / Math.max(1, L.text.length);
  };
  const bestLine = (si: number, text: string): number => {
    const want = keyWords(text);
    let best = -1;
    let score = 0;
    est[si].lines.forEach((l, li) => {
      const got = keyWords(l.text);
      let n = 0;
      for (const w of want) if (got.has(w)) n++;
      if (n > score) {
        score = n;
        best = li;
      }
    });
    return best;
  };
  // 1. explícito
  for (let si = 0; si < s.scenes.length; si++) {
    const ra = s.scenes[si].revealAt;
    if (!ra) continue;
    const m = /^([^[]+)(?:\[(.+)\])?$/.exec(ra.trim());
    const li = m ? s.scenes[si].lines.findIndex((_, i) => lineIdAt(si, i) === m[1]) : -1;
    if (li >= 0) return { scene: si, at: atLine(si, li, m![2]), basis: `revealAt ${ra}` };
  }
  // 2. estructura
  const o = s.outline;
  if (o?.reveals?.length) {
    const main =
      [...o.reveals].sort((a, b) => {
        const k = keyWords(s.structure?.reveal ?? '');
        const sc = (t: string) => [...keyWords(t)].filter((w) => k.has(w)).length;
        return sc(b.text) - sc(a.text) || o.beats.findIndex((x) => x.id === b.at) - o.beats.findIndex((x) => x.id === a.at);
      })[0];
    const si = s.scenes.findIndex((sc) => (sc.story ?? []).includes(main.at));
    if (si >= 0) {
      const beat = o.beats.find((b) => b.id === main.at);
      const li = bestLine(si, `${main.text} ${beat?.event ?? ''}`);
      if (li >= 0) return { scene: si, at: est[si].lines[li].start, basis: `revelación ${main.id} en ${main.at}, línea ${lineIdAt(si, li)}` };
      const story = s.scenes[si].story ?? [];
      const frac = story.length > 1 ? story.indexOf(main.at) / story.length : 0;
      return { scene: si, at: est[si].start + frac * (est[si].end - est[si].start), basis: `revelación ${main.id} en ${main.at}` };
    }
  }
  // 3–4. escena de revelación
  const si = s.scenes.findIndex((x) => /revel/i.test(x.function));
  if (si < 0) return null;
  const li = s.structure?.reveal ? bestLine(si, s.structure.reveal) : -1;
  if (li >= 0) return { scene: si, at: est[si].lines[li].start, basis: `línea ${lineIdAt(si, li)} de la escena ${s.scenes[si].id}` };
  return { scene: si, at: est[si].start, basis: `inicio de la escena ${s.scenes[si].id}` };
}

// ---------------------------------------------------------------------------

/** Peticiones explícitas de interacción (no la palabra «escribe» dentro de la historia). */
const CTA_RE = /\b(?:(?:escrib[ea]|coment[ae]|vot[ae]|elig[ea])\b.{0,30}\b(?:A o B|abajo|en (?:los )?comentarios|tu respuesta)|deja(?:nos)? (?:tu|un) like|dale like|suscr[ií]bete|s[ií]gue(?:me|nos)\b|comp[aá]rtelo|comparte este|guarda este video)/i;
const FAKE_REAL_RE = /\b(basad[ao] en hechos reales|historia real|caso real|esto pas[oó] de verdad|comprobado por cient[ií]ficos|está demostrado)\b/i;

/** Comprobaciones de retención del género. `previous`: guiones anteriores de la serie (para CTA repetidas). */
export function retentionCheck(s: ScriptDef, previous: ScriptDef[] = [], genre = genreOf(s.series), opts: { clues?: number | null } = {}): MemoryFinding[] {
  const p = genre.profile;
  const out: MemoryFinding[] = [];
  const { scenes, duration } = estimateTimes(s);
  const first = scenes.find((x) => x.lines.length)?.lines[0];
  if (!first) out.push({ severity: 'blocking', code: 'sin_dialogo', text: 'El guion no tiene ninguna línea hablada.' });
  else if (first.start > 1.2 || first.end > p.hookMaxSeconds + 2)
    out.push({ severity: 'major', code: 'gancho_tardio', text: `La primera frase termina hacia ${first.end.toFixed(1)} s (estimado); el género pide plantear la pregunta en ≤ ${p.hookMaxSeconds} s. Acorta o divide: «${first.text.slice(0, 80)}»`, scenes: [scenes[0].id] });

  const rm = revealMoment(s, scenes);
  const reveal = rm ? rm.scene : -1;
  if (rm && duration > 0) {
    const at = rm.at / duration;
    // Tolerancia de 5 puntos: unos segundos antes o después no son un problema narrativo.
    if (at < p.revealWindow[0] - 0.05 || at > p.revealWindow[1] + 0.05)
      out.push({ severity: 'minor', code: 'revelacion_fuera_de_ventana', text: `La revelación ocurre al ${Math.round(at * 100)} % del episodio (${rm.basis}); para ${p.label} se espera entre el ${Math.round(p.revealWindow[0] * 100)} y el ${Math.round(p.revealWindow[1] * 100)} %.`, scenes: [s.scenes[reveal].id] });
    if (p.minCluesBeforeReveal > 0 && typeof opts.clues === 'number' && opts.clues < p.minCluesBeforeReveal)
      out.push({ severity: 'major', code: 'pocas_pistas', text: `La revelación llega con ${opts.clues} pista(s) registrada(s); ${p.label} pide al menos ${p.minCluesBeforeReveal} mostradas antes.`, scenes: [s.scenes[reveal].id] });
    if (p.requireSilenceBeforeReveal) {
      const prev = reveal > 0 ? scenes[reveal - 1] : null;
      // Vale: pausa al final de la escena anterior, pausa larga dentro de ella, pausa antes de la primera línea
      // de la revelación, o una escena sin diálogo justo antes.
      const silent = (prev && (prev.endPad >= 0.6 || prev.maxGap >= 1 || prev.lines.length === 0)) || (s.scenes[reveal].lines[0]?.gap ?? 0.3) >= 0.6;
      if (!silent) out.push({ severity: 'minor', code: 'sin_silencio_previo', text: 'El género pide un silencio breve antes de la revelación (endPad ≥ 0,6 s o una pausa ≥ 1 s en la escena anterior, o gap ≥ 0,6 s antes de la primera línea de la revelación).', scenes: [s.scenes[reveal].id] });
    }
  }

  const ctaLines = s.scenes.flatMap((sc, i) => sc.lines.filter((l) => CTA_RE.test(l.text)).map((l) => ({ scene: sc.id, i, text: l.text })));
  if (ctaLines.length > p.maxCtas)
    out.push({ severity: 'major', code: 'cta_excesiva', text: `${ctaLines.length} frases piden interacción (máximo ${p.maxCtas}): ${ctaLines.map((c) => `«${c.text.slice(0, 50)}»`).join(', ')}.`, scenes: [...new Set(ctaLines.map((c) => c.scene))] });
  if (p.ctaFinalOnly) {
    const early = ctaLines.filter((c) => c.i < s.scenes.length - 2);
    if (early.length) out.push({ severity: 'minor', code: 'cta_temprana', text: `Llamada a la acción antes del final: «${early[0].text.slice(0, 60)}».`, scenes: early.map((c) => c.scene) });
  }
  const norm = (x: string) => x.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, '').trim();
  const prevCtas = new Set(previous.flatMap((x) => x.scenes.flatMap((sc) => sc.lines.filter((l) => CTA_RE.test(l.text)).map((l) => norm(l.text)))));
  const repeated = ctaLines.filter((c) => prevCtas.has(norm(c.text)));
  if (repeated.length) out.push({ severity: 'minor', code: 'cta_repetida', text: `La llamada a la acción es idéntica a la de un episodio anterior: «${repeated[0].text.slice(0, 60)}». Varíala o intégrala en la historia.`, scenes: repeated.map((c) => c.scene) });

  if (p.requireDecision && !s.decision) out.push({ severity: 'major', code: 'sin_decision', text: `El género «${p.label}» termina con una decisión del público.` });
  if (s.decision && s.decision.options.length >= 2) {
    const labels = s.decision.options.map((o) => norm(o.label));
    if (new Set(labels).size < labels.length) out.push({ severity: 'major', code: 'decision_sin_dilema', text: 'Las opciones de la decisión son iguales.' });
    else if (overlapWords(s.decision.options[0].label, s.decision.options[1].label) >= 0.6) out.push({ severity: 'major', code: 'opciones_equivalentes', text: 'Las opciones de la decisión dicen casi lo mismo: no hay dilema real.' });
    const cons = new Map((s.decisionConsequences ?? []).map((c) => [c.key, String(c.consequence ?? '').trim()]));
    const missing = s.decision.options.filter((o) => !cons.get(o.key) || keyWords(cons.get(o.key)!).size < 2);
    if (missing.length)
      out.push({ severity: 'major', code: 'decision_sin_consecuencias', text: `Falta declarar qué cambia en la historia con ${missing.map((o) => o.key).join(', ')} (decisionConsequences). Una decisión interactiva necesita consecuencias narrativas reales y distintas.` });
    else {
      const [a, b] = s.decision.options.map((o) => cons.get(o.key)!);
      if (overlapWords(a, b) >= 0.6) out.push({ severity: 'major', code: 'consecuencias_equivalentes', text: 'Las dos opciones llevan casi a la misma consecuencia: el público no decide nada significativo.' });
    }
  }
  if (s.contentType === 'ficcion_original') {
    const hits = [s.structure.hook, ...(s.hookVariants ?? []).map((h) => h.text), ...s.scenes.flatMap((x) => x.lines.map((l) => l.text))].filter((t) => t && FAKE_REAL_RE.test(t));
    if (hits.length) out.push({ severity: 'blocking', code: 'promesa_enganosa', text: `Ficción presentada como real: «${hits[0]!.slice(0, 80)}». Es engañoso: quítalo o cambia el tipo de contenido y aporta fuentes.` });
  }
  return out;
}
