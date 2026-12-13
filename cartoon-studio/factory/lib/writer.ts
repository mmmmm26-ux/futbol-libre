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
import { appendLedger, readLedger } from '../../pipeline/lib/ledger';
import { CHARACTER_META, CHARACTERS } from '../../src/engine/registry';
import { makeModernPerson } from '../../src/characters/Modern';
import type { SeriesDef } from '../../src/engine/types';
import { catalog } from './catalog';
import { addCharacters, checkCharacter, loadSeriesCharacters, type CharacterDef } from './characters';
import { buildContinuity } from './continuity';
import { compileScript, checkScriptEditorial, type ScriptDef } from './script';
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
  newCharacters?: CharacterDef[];
  newCast?: Record<string, NewCastEntry>;
  notes?: string;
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
{"script": ScriptDef, "newCharacters"?: CharacterDef[], "newCast"?: {"<hablante>": {"name", "voice": "<clave del repertorio>", "character"?: "<id de personaje>", "fx"?: "<efecto de voz>", "tempo"?: number, "subtitleColor"?: "#rrggbb"}}, "notes"?: "decisiones creativas en 2–4 frases"}

NARRATIVA Y RETENCIÓN
- La primera línea empieza en ≤0,5 s y es el gancho: una imagen o hecho concreto que abre una pregunta. Nada de saludos, presentaciones ni logotipos.
- Estructura: gancho → contexto mínimo → conflicto → escalada → clímax → revelación → resolución abierta. Rellena todos los campos de "structure" con frases concretas de ESTA historia.
- Cada recompensa prometida en el gancho se cumple dentro del episodio. Nada de clickbait ni promesas falsas.
- Cambia de plano cada 1,5–3 s (varios "shots" por escena, anclados a palabras: "n3[puerta]"). Alterna tamaños de plano y usa movimientos de cámara.
- Silencio dramático antes de la revelación (gap/endPad), sonido que crece por capas.
- Si la serie usa decisión del público: última escena con "choice" y "decision" A/B (dos opciones con consecuencias reales y distintas); una sola llamada a participar, sin pedir likes de forma insistente ni chantaje emocional.
- Duración: la voz total debe caber en (duración objetivo − 6 s). Calcula ~${SPANISH_CHARS_PER_SEC} caracteres hablados por segundo y quédate por debajo del presupuesto que te indico.

VERDAD Y DERECHOS
- Por defecto es "ficcion_original". No presentes hechos, estadísticas, lugares o personas reales como verdaderos salvo que vengan en la petición con fuente; no inventes fuentes.
- No copies personajes, frases ni tramas reconocibles de otras obras con derechos.

CONTINUIDAD
- Respeta la biblia de la serie, los nombres, el carácter y el aspecto de los personajes y todo lo ocurrido en episodios anteriores.
- Si hay voto registrado del episodio anterior, este episodio continúa desde la opción ganadora. Si NO hay voto, no resuelvas esa decisión pendiente: escribe una historia del mismo universo que no la contradiga (otro personaje, otra noche) salvo que la petición diga otra cosa.

RECURSOS (usa SOLO lo que existe en el catálogo)
- Personajes, acciones, expresiones, objetos, sets, marcas, encuadres (cameras), estados (stateKeys/eventKeys), overlays, transiciones, grades, efectos de voz e íconos de decisión: solo los del catálogo.
- Cada "actor" del guion apunta a un "character" existente o a uno de "newCharacters". Personajes nuevos SOLO con el rig moderno (look completo según el ejemplo de CharacterDef); úsalos con moderación.
- Cada "speaker" de las líneas existe en el reparto de la serie o en "newCast" (voz del repertorio por su clave; elige por género, edad y tono). Un mismo personaje conserva su voz entre episodios.
- Tras mover a un actor con "moveTo", encuádralo con "subject": "actor@marca".
- Efectos ("sfx") y música ("music"): prompts en inglés, concretos, instrumentales, sin nombres de artistas ni obras. Si un sonido de la biblioteca sirve, copia EXACTOS su prompt y duración (cuesta 0). Pocas piezas de música (1–3).
- "tts": con voces eleven_v3 puedes usar etiquetas como [whispers], [sighs], [nervous], [shouting], [terrified] y pausas con «...». Con eleven_multilingual_v2 no uses etiquetas.

CALIDAD: piensa como director: cada escena tiene función, emoción, bloqueo (dónde está y qué hace cada personaje), beats sincronizados con palabras exactas, encuadres y sonido. Mejor menos escenas bien resueltas que muchas vacías.`;

function stableContext(): string {
  const cat = catalog();
  const pool = loadVoicePool();
  const exampleFile = path.join(ROOT, 'series/tres-diecisiete/scripts/ep01-la-mirilla.script.json');
  const example = fs.existsSync(exampleFile) ? fs.readFileSync(exampleFile, 'utf8') : '';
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
    example ? '## GUION DE REFERENCIA (calidad y forma esperadas; NO copies su historia)\n' + example : '',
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
    '### Biblioteca de sonidos reutilizables (0 créditos si copias prompt y duración exactos)\n' + JSON.stringify(soundLibrary()),
  ];
  const revise = req.revise ? fs.readFileSync(path.resolve(ROOT, req.revise), 'utf8') : null;
  const ask = [
    `## PETICIÓN`,
    `Episodio ${number} (id "${req.series}-ep${pad2(number)}"), duración objetivo ${durationTarget} s: presupuesto de voz ≈ ${speechBudget} caracteres hablados en total.`,
    `Tipo de contenido: ${req.contentType ?? 'ficcion_original'}.`,
    `Idea: ${req.idea}`,
    req.notes ? `Notas de corrección de la persona responsable (prioridad máxima): ${req.notes}` : '',
    revise ? `Revisa este guion existente aplicando las notas y devuelve la versión corregida completa:\n${revise}` : '',
  ].filter(Boolean);
  return [...parts, ask.join('\n')].join('\n\n');
}

// ---------------------------------------------------------------------------
// Comprobación del borrador

export function parseDraft(text: string): Draft {
  const a = text.indexOf('{');
  const b = text.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('La respuesta no contiene un objeto JSON.');
  const d = JSON.parse(text.slice(a, b + 1)) as Draft;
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

// ---------------------------------------------------------------------------
// Llamada al modelo

type Usage = WriteResult['usage'];
const zero = (): Usage => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });

export function usdOf(cfg: WriterConfig, u: Usage): number {
  const p = cfg.pricesUsdPerMTok[cfg.model];
  if (!p) throw new Error(`Sin tarifa para ${cfg.model} en config/writer.json.`);
  return (u.input * p.input + u.output * p.output + u.cacheRead * p.cacheRead + u.cacheWrite * p.cacheWrite) / 1e6;
}

/** Gasto del guionista desde un prefijo de fecha UTC ('2026-12-13' = hoy, '2026-12' = este mes). */
function spentSince(prefix: string): number {
  return readLedger()
    .filter((e) => e.provider === 'anthropic' && e.at.startsWith(prefix))
    .reduce((a, e) => a + (e.usd ?? 0), 0);
}
/** Gasto de hoy (UTC) del guionista según el ledger. */
export const spentToday = () => spentSince(new Date().toISOString().slice(0, 10));
/** Gasto de este mes (UTC) del guionista según el ledger. */
export const spentMonth = () => spentSince(new Date().toISOString().slice(0, 7));

type Msg = { role: 'user' | 'assistant'; content: string };

async function callModel(cfg: WriterConfig, system: string, messages: Msg[], attempt: number): Promise<{ text: string; usage: Usage; model: string }> {
  const fixture = process.env.FACTORY_WRITER_FIXTURE;
  if (fixture) {
    const answers = JSON.parse(fs.readFileSync(path.resolve(ROOT, fixture), 'utf8')) as string[];
    const text = answers[Math.min(attempt, answers.length - 1)];
    return { text, usage: { input: 1000, output: 500, cacheRead: 0, cacheWrite: 0 }, model: 'fixture' };
  }
  if (process.env.FACTORY_OFFLINE === '1') throw new Error('FACTORY_OFFLINE=1: el guionista automático necesita la API de Claude.');
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const client = new Anthropic();
  // Opus/Sonnet 5.5: reintento del servidor con otro modelo si hay una negativa de seguridad.
  const fallback = /^claude-(opus|sonnet)-5-5$/.test(cfg.model);
  const stream = client.beta.messages.stream({
    model: cfg.model,
    max_tokens: cfg.maxTokens,
    output_config: { effort: cfg.effort },
    system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
    messages: messages.map((m, i) =>
      // El contexto de la serie (primer mensaje) también se cachea: las reparaciones lo reutilizan.
      i === 0 ? { role: m.role, content: [{ type: 'text' as const, text: m.content, cache_control: { type: 'ephemeral' as const } }] } : m,
    ),
    ...(fallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
  });
  const msg = await stream.finalMessage();
  if (msg.stop_reason === 'refusal') throw new Error(`El modelo rechazó la petición (${msg.stop_details?.type === 'refusal' ? msg.stop_details.category ?? 'sin categoría' : 'refusal'}).`);
  if (msg.stop_reason === 'max_tokens') throw new Error('La respuesta se cortó por max_tokens: sube maxTokens en config/writer.json.');
  const text = msg.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
  const u = msg.usage;
  return { text, usage: { input: u.input_tokens, output: u.output_tokens, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0 }, model: msg.model };
}

// ---------------------------------------------------------------------------
// Orquestación

export async function writeEpisode(req: WriteRequest, log: (m: string) => void = console.log): Promise<WriteResult> {
  const cfg = loadWriterConfig();
  const fixture = !!process.env.FACTORY_WRITER_FIXTURE;
  const seriesDir = path.join(ROOT, 'series', req.series);
  if (!fs.existsSync(path.join(seriesDir, 'series.json'))) throw new Error(`No existe la serie ${req.series}.`);
  if (!req.idea?.trim() && !req.revise) throw new Error('Falta la idea.');
  const mem = buildContinuity(req.series, { write: false });
  const number = req.number ?? mem.next.number;
  const durationTarget = req.durationTarget ?? 60;
  const result: WriteResult = { ok: false, attempts: 0, usd: 0, usage: zero(), errors: [], warnings: [] };

  if (!fixture) {
    const today = spentToday();
    if (cfg.maxUsdPerDay <= 0) throw new Error('El guionista automático no tiene presupuesto: config/writer.json → maxUsdPerDay es 0. Una persona debe fijarlo.');
    if (today + Math.min(cfg.maxUsdPerScript, 0.05) > cfg.maxUsdPerDay) throw new Error(`Límite diario del guionista alcanzado (${today.toFixed(2)} de ${cfg.maxUsdPerDay} USD).`);
    const month = spentMonth();
    if (cfg.maxUsdPerMonth <= 0) throw new Error('El guionista automático no tiene presupuesto mensual: config/writer.json → maxUsdPerMonth es 0. Una persona debe fijarlo.');
    if (month + Math.min(cfg.maxUsdPerScript, 0.05) > cfg.maxUsdPerMonth) throw new Error(`Límite mensual del guionista alcanzado (${month.toFixed(2)} de ${cfg.maxUsdPerMonth} USD).`);
  }

  const system = stableContext();
  const messages: Msg[] = [{ role: 'user', content: seriesContext(req, number, durationTarget) }];
  let checked: Checked | null = null;
  let lastText = '';
  for (let attempt = 0; attempt <= cfg.maxRepairs; attempt++) {
    if (!fixture && result.usd >= cfg.maxUsdPerScript) {
      result.errors.push(`Se alcanzó maxUsdPerScript (${cfg.maxUsdPerScript} USD) sin un guion válido.`);
      break;
    }
    log(`Guionista: intento ${attempt + 1} (${fixture ? 'fixture' : cfg.model}, effort ${cfg.effort})…`);
    const r = await callModel(cfg, system, messages, attempt);
    result.attempts++;
    const usd = fixture ? 0 : usdOf(cfg, r.usage);
    for (const k of Object.keys(result.usage) as (keyof Usage)[]) result.usage[k] += r.usage[k];
    result.usd += usd;
    if (!fixture) appendLedger({ provider: 'anthropic', episode: `${req.series}-ep${pad2(number)}`, production: req.production, kind: 'script', item: `write#${attempt + 1}`, action: 'generate', units: r.usage.input + r.usage.output + r.usage.cacheRead + r.usage.cacheWrite, unitType: 'tokens', model: r.model, usage: r.usage, usd: Math.round(usd * 10000) / 10000 });
    lastText = r.text;
    messages.push({ role: 'assistant', content: r.text });
    let problems: string[];
    try {
      checked = checkDraft(parseDraft(r.text), req, number, durationTarget);
      problems = checked.errors;
      result.warnings = checked.warnings;
    } catch (e) {
      checked = null;
      problems = [`Respuesta no válida: ${(e as Error).message}`];
    }
    log(`  ${problems.length ? `✖ ${problems.length} error(es)` : '✔ guion válido'}${result.warnings.length ? `, ${result.warnings.length} aviso(s)` : ''} · ${result.usd.toFixed(3)} USD acumulados`);
    if (!problems.length && checked) break;
    result.errors = problems;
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
  buildContinuity(req.series);
  return result;
}
