/**
 * Guionista automático: idea → ScriptDef validado, sin intervención de Claude Code.
 *
 * Usa la API de Claude (SDK oficial) con un contexto estable y cacheable (reglas, formato real
 * de ScriptDef leído del código fuente, catálogo, voces, un guion de referencia) más el contexto
 * de la serie (reparto, biblia, personajes por datos, continuidad, sonidos reutilizables).
 * La respuesta se compila y valida con las mismas herramientas que un guion escrito a mano;
 * si hay errores se devuelven al modelo para que corrija (máx. `maxRepairs`).
 *
 * Gasto: cada llamada registra tokens reales y USD en data/ledger.jsonl. Límites en
 * config/writer.json: `maxUsdPerScript`, `maxUsdPerDay` y `maxUsdPerMonth` (0 = no se permite gastar).
 * FACTORY_OFFLINE=1 bloquea la red. FACTORY_WRITER_FIXTURE=<archivo.json> (array de respuestas)
 * sustituye la API en pruebas.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../pipeline/lib/project';
import { anthropicSpend, callClaude, canSpend, loadAgentsConfig, type Msg, type Usage } from './agents';
import { CHARACTER_META, CHARACTERS } from '../../src/engine/registry';
import { makeModernPerson } from '../../src/characters/Modern';
import type { SeriesDef } from '../../src/engine/types';
import { catalog } from './catalog';
import { addCharacters, checkCharacter, loadSeriesCharacters, type CharacterDef } from './characters';
import { buildContinuity } from './continuity';
import { buildMemory, memoryForPrompt, normalizeDelta, saveDelta } from './memory';
import { genreForPrompt, genreOf } from './genres';
import { audienceForPrompt, episodeDirectives, ideaSimilarity } from './director';
import { FACTUAL_RULES, FACTUAL_TYPES } from './factual';
import { compileScript, checkScriptEditorial, type ScriptDef } from './script';
import { freeChecks, scriptForReview } from './critic';
import { loadScripts } from './continuity';
import { readJson, validateEpisode, SPANISH_CHARS_PER_SEC } from './validate';

// ---------------------------------------------------------------------------
// Configuración

export interface WriterConfig {
  model: string;
  effort: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
  maxTokens: number;
  maxRepairs: number;
  maxUsdPerScript: number;
  maxUsdPerDay: number;
  /** Tope mensual (mes natural UTC). 0 = no se permite gastar. */
  maxUsdPerMonth: number;
  pricesUsdPerMTok: Record<string, { input: number; output: number; cacheRead: number; cacheWrite: number }>;
}

export const loadWriterConfig = (): WriterConfig => {
  const c = readJson<WriterConfig>(path.join(ROOT, 'config', 'writer.json'));
  return { ...c, maxUsdPerMonth: c.maxUsdPerMonth ?? 0 };
};

export interface VoicePoolEntry {
  voiceId: string;
  label: string;
  gender: string;
  age: string;
  accent: string;
  tone: string;
  model: string;
}
export const loadVoicePool = () => readJson<{ voices: Record<string, VoicePoolEntry> }>(path.join(ROOT, 'config', 'voices.json')).voices;

// ---------------------------------------------------------------------------
// Petición y borrador

export interface WriteRequest {
  series: string;
  idea: string;
  /** Número de episodio; por defecto, el siguiente según la continuidad. */
  number?: number;
  durationTarget?: number;
  /** Notas de corrección de una persona (revisión de un guion existente). */
  notes?: string;
  /** Guion anterior a revisar (ruta relativa a cartoon-studio). */
  revise?: string;
  contentType?: ScriptDef['contentType'];
  production?: string;
  /** Idea de la cola (para no compararla consigo misma). */
  ideaId?: string;
  /** Una persona autorizó una idea parecida a otra ya contada. */
  allowRepeat?: boolean;
  /** «corrector»: reescritura con las observaciones del crítico (modelo y presupuesto de config/agents.json). */
  agent?: 'writer' | 'corrector';
  /**
   * Guardia del corrector (gratis, antes de aceptar un borrador): no puede dejar bloqueantes de las
   * comprobaciones automáticas, ni introducir problemas que la versión anterior no tenía, ni
   * reintroducir problemas ya resueltos, ni subir la repetición a «alta».
   */
  guard?: { baselineCodes: Record<string, number>; resolvedCodes: string[]; maxRepetition: number };
}

export interface NewCastEntry {
  name: string;
  voice: string;
  character?: string;
  fx?: string;
  tempo?: number;
  subtitleColor?: string;
}

export interface Draft {
  script: ScriptDef;
  memory?: unknown;
  newCharacters?: CharacterDef[];
  newCast?: Record<string, NewCastEntry>;
  notes?: string;
  /** Corrector: qué cambió para cada hallazgo (id del seguimiento). */
  fixes?: { id: string; change: string; scenes?: string[] }[];
}

export interface WriteResult {
  ok: boolean;
  scriptFile?: string;
  episodeFile?: string;
  attempts: number;
  usd: number;
  usage: { input: number; output: number; cacheRead: number; cacheWrite: number };
  errors: string[];
  warnings: string[];
  draftFile?: string;
  /** Errores de cada intento fallido (diagnóstico de reintentos pagados). */
  attemptErrors: string[][];
  fixes?: Draft['fixes'];
}

const pad2 = (n: number) => String(n).padStart(2, '0');
const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'episodio';

// ---------------------------------------------------------------------------
// Contexto

/** Fragmentos de tipos TypeScript leídos del código: el formato que ve el modelo es el real. */
function typeReference(): string {
  const scriptSrc = fs.readFileSync(path.join(ROOT, 'factory/lib/script.ts'), 'utf8');
  const a = scriptSrc.indexOf('export type ContentType');
  const b = scriptSrc.indexOf('\n}\n', scriptSrc.indexOf('export interface ScriptDef')) + 3;
  const typesSrc = fs.readFileSync(path.join(ROOT, 'src/engine/types.ts'), 'utf8');
  const pick = (name: string) => {
    const i = typesSrc.indexOf(`export interface ${name}`);
    return i < 0 ? '' : typesSrc.slice(i, typesSrc.indexOf('\n}\n', i) + 3);
  };
  return [
    'export type TimeExpr = number | string; // segundos o anclas: "n1", "n1[palabra]", "n1.end+0.2", "s2.start"',
    pick('SfxDef'),
    pick('OverlayDef'),
    pick('DecisionOption'),
    pick('DecisionDef'),
    scriptSrc.slice(a, b),
  ].join('\n');
}

const RULES = `Eres el guionista jefe de Cartoon Studio, un estudio que produce cortos animados verticales (9:16, 1080×1920, 30 fps) en estilo cartoon 2D: contorno negro grueso, colores planos, sombra simple. Escribes en español.

ENTREGA: responde SOLO con un objeto JSON válido (sin markdown, sin texto antes ni después) con esta forma:
{"script": ScriptDef, "newCharacters"?: CharacterDef[], "newCast"?: {"<hablante>": {"name", "voice": "<clave del repertorio>", "character"?: "<id de personaje>", "fx"?: "<efecto de voz>", "tempo"?: number, "subtitleColor"?: "#rrggbb"}}, "memory": MemoryDelta, "notes"?: "decisiones creativas en 2–4 frases"}

MEMORIA NARRATIVA ("memory"): lo que ESTE episodio aporta a la serie, para que los siguientes no se contradigan. Listas opcionales de objetos con "id" corto:
- "timeline": [{"id","order","text"}] hechos en orden · "characters": [{"id","character","physical","psychological","location","alive"}] estado al terminar
- "relationships": [{"id","a","b","kind"}] · "knowledge": [{"id","who","knows","knowsNot"?}] qué sabe (o no) cada personaje; who="espectador" para el público
- "viewerUnknowns": [{"id","text","revealPlannedIn"?}] lo que el espectador aún no sabe · "objects": [{"id","name","location","holder"?}]
- "rules": [{"id","text"}] reglas del universo que el episodio establece · "clues": [{"id","text","mystery"}] pistas sembradas (mystery = id del misterio)
- "mysteries": [{"id","question","state":"open"|"resolved","resolution"?}] · "conflicts": [{"id","text","state":"open"|"resolved"}]
Usa los ids de misterios y personajes de la MEMORIA cuando ya existan. No marques nada como canon: lo decide la aprobación del episodio.
- Cada entidad distinta (por ejemplo, una voz en otra habitación) necesita su propio hablante; no reutilices un hablante para dos presencias en lugares diferentes.
- Toda revelación necesita pistas previas: en este episodio (antes de revelarla) o en la memoria.

NARRATIVA Y RETENCIÓN
- La primera línea empieza en ≤0,5 s y es el gancho: una imagen o hecho concreto que abre una pregunta. Nada de saludos, presentaciones ni logotipos.
- Estructura: gancho → contexto mínimo → conflicto → escalada → clímax → revelación → resolución abierta. Rellena todos los campos de "structure" con frases concretas de ESTA historia.
- Cada recompensa prometida en el gancho se cumple dentro del episodio. Nada de clickbait ni promesas falsas.
- Cambia de plano cada 1,5–3 s (varios "shots" por escena, anclados a palabras: "n3[puerta]"). Alterna tamaños de plano y usa movimientos de cámara.
- Silencio dramático antes de la revelación (gap/endPad), sonido que crece por capas.
- Si la serie usa decisión del público: última escena con "choice" y "decision" A/B (dos opciones con consecuencias reales y distintas); una sola llamada a participar, sin pedir likes de forma insistente ni chantaje emocional.
- Con "decision", añade en el ScriptDef "decisionConsequences": [{"key": "A", "consequence": "…"}, {"key": "B", "consequence": "…"}]: qué cambia de verdad en la historia con cada opción (una o dos frases concretas, distintas entre sí). El episodio siguiente deberá reflejar la consecuencia de la opción que se elija.
- Duración: la voz total debe caber en (duración objetivo − 6 s). Calcula ~${SPANISH_CHARS_PER_SEC} caracteres hablados por segundo y quédate por debajo del presupuesto que te indico.

VERDAD Y DERECHOS
- Por defecto es "ficcion_original". No presentes hechos, estadísticas, lugares o personas reales como verdaderos salvo que vengan en la petición con fuente; no inventes fuentes.
- No copies personajes, frases ni tramas reconocibles de otras obras con derechos.

CONTINUIDAD
- Respeta la biblia de la serie, los nombres, el carácter y el aspecto de los personajes y todo lo ocurrido en episodios anteriores.
- Si la decisión del episodio anterior está registrada, este episodio parte de sus consecuencias. Distingue el origen: «votos del público» (recuento real) o «DECISIÓN EDITORIAL» (la tomó una persona sin votos): nunca presentes una decisión editorial como elección del público ni menciones votos que no existen. Si NO hay registro, no resuelvas esa decisión pendiente: escribe una historia del mismo universo que no la contradiga (otro personaje, otra noche) salvo que la petición diga otra cosa.

RECURSOS (usa SOLO lo que existe en el catálogo)
- Personajes, acciones, expresiones, objetos, sets, marcas, encuadres (cameras), estados (stateKeys/eventKeys), overlays, transiciones, grades, efectos de voz e íconos de decisión: solo los del catálogo.
- Cada "actor" del guion apunta a un "character" existente o a uno de "newCharacters". Personajes nuevos SOLO con el rig moderno (look completo según el ejemplo de CharacterDef); úsalos con moderación.
- Cada "speaker" de las líneas existe en el reparto de la serie o en "newCast" (voz del repertorio por su clave; elige por género, edad y tono). Un mismo personaje conserva su voz entre episodios.
- Tras mover a un actor con "moveTo", encuádralo con "subject": "actor@marca".
- Efectos ("sfx") y música ("music"): prompts en inglés, concretos, instrumentales, sin nombres de artistas ni obras. Si un sonido de la biblioteca sirve, copia EXACTOS su prompt y duración (cuesta 0). Pocas piezas de música (1–3).
- "tts": con voces eleven_v3 puedes usar etiquetas como [whispers], [sighs], [nervous], [shouting], [terrified] y pausas con «...». Con eleven_multilingual_v2 no uses etiquetas.

CALIDAD: piensa como director: cada escena tiene función, emoción, bloqueo (dónde está y qué hace cada personaje), beats sincronizados con palabras exactas, encuadres y sonido. Mejor menos escenas bien resueltas que muchas vacías.`;

function stableContext(series?: string): string {
  const cat = catalog();
  const pool = loadVoicePool();
  const exampleSeries = 'tres-diecisiete';
  const exampleFile = path.join(ROOT, 'series/tres-diecisiete/scripts/ep01-la-mirilla.script.json');
  const example = fs.existsSync(exampleFile) ? fs.readFileSync(exampleFile, 'utf8') : '';
  // El ejemplo es un episodio de 3:17: para esa serie es un episodio ANTERIOR, no un modelo a imitar.
  const exampleLabel =
    series === exampleSeries
      ? '## EPISODIO 1 DE ESTA MISMA SERIE (solo referencia de FORMATO JSON; NO repitas su situación, sus objetos clave, los lugares de sus voces ni el contenido de su decisión)'
      : '## GUION DE REFERENCIA (calidad y forma esperadas; NO copies su historia)';
  const lookExample: CharacterDef = {
    id: 'ejemplo_vecino',
    name: 'Don Ramiro',
    description: 'Vecino de 60 años, camisa de cuadros, pelo corto canoso.',
    look: { skin: '#b5835f', skinShade: '#86593d', hair: '#bdb6aa', hairShade: '#8d877d', hairStyle: 'short', top: '#7a3b2e', topShade: '#552820', topStyle: 'shirt', pants: '#3d4250', pantsShade: '#2a2e38', shoes: 'sneakers', shoeColor: '#2b2b2b', iris: '#3b2a1e', lip: '#8a4a40', lashes: false, age: 0.75 },
  };
  return [
    RULES,
    '## FORMATO (tipos TypeScript reales del motor)\n```ts\n' + typeReference() + '\n```',
    '## CharacterDef (ejemplo de personaje nuevo con el rig moderno)\n' + JSON.stringify(lookExample),
    '## CATÁLOGO\n' + JSON.stringify(cat),
    '## REPERTORIO DE VOCES (clave → voz)\n' + JSON.stringify(Object.fromEntries(Object.entries(pool).map(([k, v]) => [k, { label: v.label, gender: v.gender, age: v.age, accent: v.accent, tone: v.tone, model: v.model }]))),
    example ? exampleLabel + '\n' + example : '',
  ].join('\n\n');
}

/** Sonidos ya generados en cualquier serie: reutilizarlos con el mismo prompt y duración cuesta 0. */
function soundLibrary(): { prompt: string; duration?: number; from: string }[] {
  const out = new Map<string, { prompt: string; duration?: number; from: string }>();
  for (const s of fs.readdirSync(path.join(ROOT, 'series'))) {
    const dir = path.join(ROOT, 'series', s, 'episodes');
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json'))) {
      try {
        const ep = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as { sfx?: Record<string, { prompt: string; duration?: number }> };
        for (const v of Object.values(ep.sfx ?? {})) if (v?.prompt) out.set(v.prompt + '|' + v.duration, { prompt: v.prompt, duration: v.duration, from: s });
      } catch {
        /* episodio ilegible: se ignora en la biblioteca */
      }
    }
  }
  return [...out.values()];
}

function seriesContext(req: WriteRequest, number: number, durationTarget: number): string {
  const dir = path.join(ROOT, 'series', req.series);
  const series = readJson<SeriesDef>(path.join(dir, 'series.json'));
  const bible = fs.existsSync(path.join(dir, 'biblia.md')) ? fs.readFileSync(path.join(dir, 'biblia.md'), 'utf8') : '(sin biblia: respeta series.json y el catálogo)';
  const mem = buildContinuity(req.series, { write: false });
  const cast = Object.fromEntries(Object.entries(series.cast).map(([k, v]) => [k, { name: v.name, character: (v as { character?: string }).character, model: v.voice.model, fx: v.fx }]));
  const speechBudget = Math.round((durationTarget - 6) * SPANISH_CHARS_PER_SEC);
  const parts = [
    `## SERIE ${series.id}: «${series.title}»${series.subtitle ? ` — ${series.subtitle}` : ''}\nlook: ${series.style?.look ?? 'cartoon'} · idioma: ${(series as { language?: string }).language ?? 'es'}`,
    '### Reparto (hablantes existentes)\n' + JSON.stringify(cast),
    '### Personajes definidos por datos en esta serie\n' + JSON.stringify(loadSeriesCharacters(req.series)),
    '### Biblia\n' + bible,
    '### Continuidad\n' + JSON.stringify({ episodes: mem.episodes, next: mem.next }),
    memoryForPrompt(buildMemory(req.series)),
    genreForPrompt(req.series),
    episodeDirectives(req.series, number).text,
    audienceForPrompt(req.series),
    FACTUAL_TYPES.includes(req.contentType ?? 'ficcion_original') || genreOf(req.series).profile.factual ? FACTUAL_RULES : '',
    '### Biblioteca de sonidos reutilizables (0 créditos si copias prompt y duración exactos)\n' + JSON.stringify(soundLibrary()),
  ];
  const revise = req.revise ? fs.readFileSync(path.resolve(ROOT, req.revise), 'utf8') : null;
  if (revise) {
    // Lo mismo que ve el crítico: el texto completo de los episodios anteriores, para no repetirlos.
    const prev = loadScripts(req.series).filter((p) => (p.number ?? 0) < number);
    if (prev.length) parts.push(`### EPISODIOS ANTERIORES (texto completo, el crítico los compara)\n${prev.map((p) => scriptForReview(p, series)).join('\n\n').slice(0, 60_000)}`);
  }
  const corrector = req.agent === 'corrector';
  const ask = [
    `## PETICIÓN`,
    `Episodio ${number} (id "${req.series}-ep${pad2(number)}"), duración objetivo ${durationTarget} s: presupuesto de voz ≈ ${speechBudget} caracteres hablados en total.`,
    `Tipo de contenido: ${req.contentType ?? 'ficcion_original'}.`,
    `Idea: ${req.idea}`,
    req.notes ? (corrector ? `OBSERVACIONES DEL CRÍTICO Y SEGUIMIENTO DE HALLAZGOS (prioridad máxima):\n${req.notes}` : `Notas de corrección de la persona responsable (prioridad máxima): ${req.notes}`) : '',
    revise
      ? corrector
        ? `Corrige este guion con cambios MÍNIMOS y localizados: toca solo las escenas afectadas por los hallazgos, conserva igual todo lo demás (ids de escenas, líneas, actores, sets, sonidos) y lo que el crítico valoró. No uses recursos que no estén en el catálogo. Devuelve el guion completo y añade "fixes": [{"id": "c1", "change": "qué cambiaste", "scenes": ["s2"]}] con una entrada por hallazgo que resolviste.\n${revise}`
        : `Revisa este guion existente aplicando las notas y devuelve la versión corregida completa:\n${revise}`
      : '',
  ].filter(Boolean);
  return [...parts.filter(Boolean), ask.join('\n')].join('\n\n');
}

// ---------------------------------------------------------------------------
// Comprobación del borrador

export function parseDraft(text: string): Draft {
  const clean = text.replace(/```(?:json)?/gi, '');
  const a = clean.indexOf('{');
  const b = clean.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('La respuesta no contiene un objeto JSON.');
  const body = clean.slice(a, b + 1);
  let d: Draft;
  try {
    d = JSON.parse(body) as Draft;
  } catch (e) {
    // Fallo de formato frecuente y seguro de reparar: comas finales antes de } o ].
    try {
      d = JSON.parse(body.replace(/,(\s*[}\]])/g, '$1')) as Draft;
    } catch {
      throw new Error(`JSON inválido (${(e as Error).message}). Devuelve un único objeto JSON completo, sin comentarios ni comas finales.`);
    }
  }
  if (!d || typeof d !== 'object' || !d.script || typeof d.script !== 'object') throw new Error('Falta "script" en la respuesta.');
  return d;
}

interface Checked {
  errors: string[];
  warnings: string[];
  series: SeriesDef;
  script: ScriptDef;
  newCharacters: CharacterDef[];
}

/** Compila y valida un borrador en memoria (sin escribir nada). */
export function checkDraft(d: Draft, req: WriteRequest, number: number, durationTarget: number): Checked {
  const errors: string[] = [];
  const warnings: string[] = [];
  const dir = path.join(ROOT, 'series', req.series);
  const base = readJson<SeriesDef>(path.join(dir, 'series.json'));
  const series: SeriesDef = JSON.parse(JSON.stringify(base));
  const script = d.script;
  // Identidad del episodio: la fija la fábrica, no el modelo.
  script.id = `${req.series}-ep${pad2(number)}`;
  script.series = req.series;
  script.number = number;
  script.targetDuration = durationTarget;
  if (req.contentType) script.contentType = req.contentType;

  const pool = loadVoicePool();
  const newCharacters = d.newCharacters ?? [];
  const known = new Set(Object.keys(CHARACTERS));
  for (const c of newCharacters) errors.push(...checkCharacter(c, known).map((e) => `newCharacters: ${e}`));
  for (const [spk, nc] of Object.entries(d.newCast ?? {})) {
    if (series.cast[spk]) {
      errors.push(`newCast.${spk}: ese hablante ya existe en el reparto; úsalo sin redefinirlo.`);
      continue;
    }
    const v = pool[nc.voice];
    if (!v) {
      errors.push(`newCast.${spk}.voice «${nc.voice}» no está en el repertorio (${Object.keys(pool).join(', ')}).`);
      continue;
    }
    if (nc.fx && !catalog().voiceFx.includes(nc.fx)) errors.push(`newCast.${spk}.fx «${nc.fx}» no existe.`);
    series.cast[spk] = {
      name: nc.name,
      ...(nc.character ? { character: nc.character } : {}),
      voice: { provider: 'elevenlabs', voiceId: v.voiceId, model: v.model, settings: { stability: 0.5, similarity_boost: 0.8, use_speaker_boost: true } },
      fx: nc.fx ?? 'room',
      subtitleColor: nc.subtitleColor && /^#[0-9a-fA-F]{6}$/.test(nc.subtitleColor) ? nc.subtitleColor : '#F2EEE6',
      ...(nc.tempo ? { tempo: Math.min(1.15, Math.max(0.85, nc.tempo)) } : {}),
    } as SeriesDef['cast'][string];
  }
  if (errors.length) return { errors, warnings, series, script, newCharacters };

  // Registrar temporalmente los personajes nuevos para que el compilador pueda encuadrarlos.
  const added: string[] = [];
  for (const c of newCharacters) {
    if (CHARACTERS[c.id]) continue;
    CHARACTERS[c.id] = makeModernPerson(c.look);
    CHARACTER_META[c.id] = { name: c.name, description: c.description, headY: -1066, height: 1240, series: [req.series] };
    added.push(c.id);
  }
  try {
    errors.push(...checkScriptEditorial(script).map((e) => `guion: ${e}`));
    const { episode, warnings: w } = compileScript(script, series);
    warnings.push(...w.map((x) => `compilador: ${x}`));
    const rep = validateEpisode(series, episode, null);
    for (const i of rep.issues) {
      const msg = `${i.where ? i.where + ': ' : ''}${i.message}`;
      if (i.severity === 'error') errors.push(msg);
      else if (i.severity === 'warning') warnings.push(msg);
    }
    const est = Number(rep.stats.estimatedSpeechSeconds ?? 0);
    if (est > durationTarget - 3) errors.push(`La voz estimada (~${est} s) no cabe en ${durationTarget} s: recorta texto (presupuesto ≈ ${Math.round((durationTarget - 6) * SPANISH_CHARS_PER_SEC)} caracteres).`);
    if (est > 0 && est < durationTarget * 0.6) warnings.push(`La voz estimada (~${est} s) es corta para ${durationTarget} s; considera más desarrollo.`);
  } catch (e) {
    errors.push(`El compilador falló: ${(e as Error).message}`);
  } finally {
    // Se registran de verdad solo si el guion se acepta (addCharacters + sync).
    for (const id of added) {
      delete CHARACTERS[id];
      delete CHARACTER_META[id];
    }
  }
  return { errors, warnings, series, script, newCharacters };
}

/** Guardia del corrector: comprobaciones gratuitas del borrador frente a la versión anterior. */
export function guardProblems(c: Checked, g: NonNullable<WriteRequest['guard']>): string[] {
  const newIds = c.newCharacters.map((x) => x.id);
  const { findings, repetition } = freeChecks(c.script);
  // La compilación ya la hizo checkDraft (con el reparto nuevo en memoria).
  const f = findings.filter((x) => !['validacion', 'guion_invalido', 'compilacion'].includes(x.code) && !newIds.some((id) => x.text.includes(id)));
  const out: string[] = [];
  for (const x of f.filter((y) => y.severity === 'blocking')) out.push(`[bloqueante, comprobación automática ${x.code}] ${x.text}`);
  const counts: Record<string, number> = {};
  for (const x of f.filter((y) => y.severity !== 'minor')) counts[x.code] = (counts[x.code] ?? 0) + 1;
  for (const [code, n] of Object.entries(counts)) {
    if (g.resolvedCodes.includes(code)) out.push(`Reintroduce un problema que ya estaba resuelto (${code}): ${f.find((x) => x.code === code)!.text}`);
    else if (n > (g.baselineCodes[code] ?? 0)) out.push(`Problema NUEVO que la versión anterior no tenía (${code}): ${f.find((x) => x.code === code)!.text}`);
  }
  const rep = repetition[0];
  if (rep && rep.level === 'alta' && rep.score > g.maxRepetition + 0.05) out.push(`La corrección aumenta la repetición frente a ${rep.against} (${rep.score} > ${g.maxRepetition}): no copies situaciones, objetos clave, voces ni opciones del episodio anterior.`);
  return [...new Set(out)];
}

// ---------------------------------------------------------------------------
// Llamada al modelo

const zero = (): Usage => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });

export function usdOf(cfg: WriterConfig, u: Usage): number {
  const p = cfg.pricesUsdPerMTok[cfg.model];
  if (!p) throw new Error(`Sin tarifa para ${cfg.model} en config/writer.json.`);
  return (u.input * p.input + u.output * p.output + u.cacheRead * p.cacheRead + u.cacheWrite * p.cacheWrite) / 1e6;
}

/** Gasto del guionista desde un prefijo de fecha UTC ('2026-12-13' = hoy, '2026-12' = este mes). */
function spentSince(prefix: string): number {
  // Solo el guionista: el crítico, el director y las correcciones tienen su presupuesto compartido (config/agents.json).
  return anthropicSpend(prefix, (a) => a === 'writer');
}
/** Gasto de hoy (UTC) del guionista según el ledger. */
export const spentToday = () => spentSince(new Date().toISOString().slice(0, 10));
/** Gasto de este mes (UTC) del guionista según el ledger. */
export const spentMonth = () => spentSince(new Date().toISOString().slice(0, 7));

// ---------------------------------------------------------------------------
// Orquestación

export async function writeEpisode(req: WriteRequest, log: (m: string) => void = console.log): Promise<WriteResult> {
  const cfg = loadWriterConfig();
  const agent = req.agent ?? 'writer';
  const acfg = agent === 'corrector' ? loadAgentsConfig().agents.corrector : null;
  const model = acfg?.model ?? cfg.model;
  const effort = acfg?.effort ?? cfg.effort;
  const maxPerScript = acfg?.maxUsdPerCall ?? cfg.maxUsdPerScript;
  const fixture = !!process.env[agent === 'corrector' ? 'FACTORY_CORRECTOR_FIXTURE' : 'FACTORY_WRITER_FIXTURE'];
  const seriesDir = path.join(ROOT, 'series', req.series);
  if (!fs.existsSync(path.join(seriesDir, 'series.json'))) throw new Error(`No existe la serie ${req.series}.`);
  if (!req.idea?.trim() && !req.revise) throw new Error('Falta la idea.');
  const mem = buildContinuity(req.series, { write: false });
  const number = req.number ?? mem.next.number;
  const durationTarget = req.durationTarget ?? 60;
  const result: WriteResult = { ok: false, attempts: 0, usd: 0, usage: zero(), errors: [], warnings: [], attemptErrors: [] };

  if (!fixture && agent === 'corrector') {
    const why = canSpend('corrector');
    if (why) throw new Error(why);
  } else if (!fixture) {
    const today = spentToday();
    if (cfg.maxUsdPerDay <= 0) throw new Error('El guionista automático no tiene presupuesto: config/writer.json → maxUsdPerDay es 0. Una persona debe fijarlo.');
    if (today + Math.min(cfg.maxUsdPerScript, 0.05) > cfg.maxUsdPerDay) throw new Error(`Límite diario del guionista alcanzado (${today.toFixed(2)} de ${cfg.maxUsdPerDay} USD).`);
    const month = spentMonth();
    if (cfg.maxUsdPerMonth <= 0) throw new Error('El guionista automático no tiene presupuesto mensual: config/writer.json → maxUsdPerMonth es 0. Una persona debe fijarlo.');
    if (month + Math.min(cfg.maxUsdPerScript, 0.05) > cfg.maxUsdPerMonth) throw new Error(`Límite mensual del guionista alcanzado (${month.toFixed(2)} de ${cfg.maxUsdPerMonth} USD).`);
  }

  // Idea repetida: se detecta gratis antes de pagar (la producción ya lo comprueba; esto cubre «factory write»).
  if (!req.revise && agent === 'writer' && !req.allowRepeat) {
    const sim = ideaSimilarity(req.series, req.idea, { excludeIdeaId: req.ideaId });
    if (sim.level === 'repetida') throw new Error(`Idea repetida: se parece en un ${Math.round(sim.best!.score * 100)} % a ${sim.best!.kind} ${sim.best!.against}. Cambia la idea o usa --allow-repeat si es una variación deliberada.`);
  }
  const system = stableContext(req.series);
  const messages: Msg[] = [{ role: 'user', content: seriesContext(req, number, durationTarget) }];
  let checked: Checked | null = null;
  let lastDraft: Draft | null = null;
  let lastText = '';
  for (let attempt = 0; attempt <= cfg.maxRepairs; attempt++) {
    if (!fixture && result.usd >= maxPerScript) {
      result.errors.push(`Se alcanzó el tope por guion (${maxPerScript} USD) sin un guion válido.`);
      break;
    }
    log(`${agent === 'corrector' ? 'Corrector' : 'Guionista'}: intento ${attempt + 1} (${fixture ? 'fixture' : model}, effort ${effort})…`);
    const r = await callClaude({ agent, model, effort, maxTokens: cfg.maxTokens, system, messages, attempt, episode: `${req.series}-ep${pad2(number)}`, series: req.series, production: req.production, kind: 'script', item: `${agent === 'corrector' ? 'correct' : 'write'}#${attempt + 1}` });
    result.attempts++;
    const usd = r.usd;
    for (const k of Object.keys(result.usage) as (keyof Usage)[]) result.usage[k] += r.usage[k];
    result.usd += usd;
    lastText = r.text;
    messages.push({ role: 'assistant', content: r.text });
    let problems: string[];
    try {
      lastDraft = parseDraft(r.text);
      checked = checkDraft(lastDraft, req, number, durationTarget);
      problems = checked.errors;
      result.warnings = checked.warnings;
      if (!problems.length && req.guard) problems = guardProblems(checked, req.guard);
    } catch (e) {
      checked = null;
      problems = [`Respuesta no válida: ${(e as Error).message}`];
    }
    if (problems.length) result.attemptErrors.push(problems.slice(0, 20));
    log(`  ${problems.length ? `✖ ${problems.length} error(es)` : '✔ guion válido'}${result.warnings.length ? `, ${result.warnings.length} aviso(s)` : ''} · ${result.usd.toFixed(3)} USD acumulados`);
    if (!problems.length && checked) break;
    result.errors = problems;
    if (checked && problems.length) checked = { ...checked, errors: problems };
    messages.push({
      role: 'user',
      content: `El guion no pasa la validación de la fábrica. Corrige TODOS estos problemas y devuelve el objeto JSON completo (mismo formato, sin texto fuera del JSON):\n- ${problems.join('\n- ')}${result.warnings.length ? `\n\nAvisos (corrígelos si puedes):\n- ${result.warnings.slice(0, 15).join('\n- ')}` : ''}`,
    });
  }

  const outDir = path.join(ROOT, 'out', 'writer');
  fs.mkdirSync(outDir, { recursive: true });
  const draftFile = path.join(outDir, `${req.series}-ep${pad2(number)}-${Date.now()}.txt`);
  fs.writeFileSync(draftFile, lastText);
  result.draftFile = path.relative(ROOT, draftFile).split(path.sep).join('/');
  if (!checked || checked.errors.length) {
    result.ok = false;
    return result;
  }

  // Aceptado: escribir personajes, reparto, guion y episodio compilado.
  result.errors = [];
  result.fixes = Array.isArray(lastDraft?.fixes) ? lastDraft!.fixes!.filter((f) => f && f.id).map((f) => ({ id: String(f.id), change: String(f.change ?? ''), scenes: Array.isArray(f.scenes) ? f.scenes.map(String) : [] })) : [];
  if (checked.newCharacters.length) {
    const errs = addCharacters(req.series, checked.newCharacters);
    if (errs.length) {
      result.errors = errs;
      return result;
    }
  }
  const seriesFile = path.join(seriesDir, 'series.json');
  const baseSeries = readJson<SeriesDef>(seriesFile);
  if (Object.keys(checked.series.cast).length !== Object.keys(baseSeries.cast).length) fs.writeFileSync(seriesFile, JSON.stringify({ ...baseSeries, cast: checked.series.cast }, null, 2) + '\n');
  const scriptsDir = path.join(seriesDir, 'scripts');
  fs.mkdirSync(scriptsDir, { recursive: true });
  const prev = req.revise ? path.resolve(ROOT, req.revise) : null;
  const scriptFile = prev ?? path.join(scriptsDir, `ep${pad2(number)}-${slug(checked.script.workingTitle)}.script.json`);
  fs.writeFileSync(scriptFile, JSON.stringify(checked.script, null, 2) + '\n');
  const { compileScriptFile } = await import('../commands');
  const c = compileScriptFile(path.relative(ROOT, scriptFile));
  result.scriptFile = path.relative(ROOT, scriptFile).split(path.sep).join('/');
  result.episodeFile = path.relative(ROOT, c.out).split(path.sep).join('/');
  result.ok = c.report.ok && !c.editorial.length;
  if (!result.ok) result.errors = [...c.editorial, ...c.report.issues.filter((i) => i.severity === 'error').map((i) => i.message)];
  if (result.ok && lastDraft?.memory) saveDelta(req.series, checked.script.id, normalizeDelta(lastDraft.memory, checked.script.id, agent === 'corrector' ? 'corrector' : 'writer'));
  buildContinuity(req.series);
  return result;
}
