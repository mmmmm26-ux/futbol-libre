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
import { addCharacters, checkCharacter, loadCharactersFromDisk, loadSeriesCharacters, type CharacterDef } from './characters';
import { loadObjectsFromDisk, objectsForPrompt } from './objects';
import { captionSubstitutes, missingObjectResources } from './object-checks';
import { buildContinuity } from './continuity';
import { isInteractiveSeries, nextInteractiveNumber, audienceMemory, audienceGate, requireAudienceGate, interactiveChoiceProblems } from './interactive';
import { isStandalone, modeForPrompt, narrativeModeOf } from './narrative-mode';
import { buildMemory, memoryForPrompt, normalizeDelta, saveDelta } from './memory';
import { genreForPrompt, genreOf } from './genres';
import { audienceForPrompt, episodeDirectives, ideaSimilarity } from './director';
import { FACTUAL_RULES, FACTUAL_TYPES } from './factual';
import { compileScript, checkScriptEditorial, type ScriptDef } from './script';
import { freeChecks, scriptForReview } from './critic';
import { loadScripts } from './continuity';
import { readJson, validateEpisode, SPANISH_CHARS_PER_SEC } from './validate';
import crypto from 'node:crypto';
import { checkOutline, critiqueOutline, newRules, normalizeOutline, outlineForReview, scriptFollowsOutline, structureNotes, type StoryOutline, type StructureCritique } from './outline';
import { requireActiveSeries } from '../../pipeline/lib/series-archive';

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
  /** Modelo de la etapa de estructura narrativa (sin valor = `model`). Opus si la lógica lo exige; lo elige una persona. */
  structureModel?: string;
  /** false = escribir sin estructura previa (no recomendado). Por defecto, true. */
  structure?: boolean;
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
  /** Corrector: usar el modelo de correcciones complejas (si una persona lo configuró). */
  complex?: boolean;
  /** Estructura narrativa aprobada (la fija la fábrica antes del guion audiovisual). */
  outline?: StoryOutline;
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
  /** Corrector: causas de fondo identificadas antes de cambiar nada. */
  rootCauses?: { cause: string; issues?: string[]; level?: 'estructura' | 'escena'; fix?: string }[];
  /** Corrector: estructura corregida cuando la causa está en la lógica. */
  outline?: unknown;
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
  rootCauses?: Draft['rootCauses'];
  /** Etapa de estructura: archivo, evaluación y si quedó aprobada. */
  structure?: { file: string; approved: boolean; by?: string; critique?: { total: number; verdict: string; cached?: boolean } | null; skipped?: string; attempts: number; usd: number };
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
- OBJETOS NARRATIVOS (señales, papeles, comandas, cartas, fotos, pañuelos, teléfonos…): decláralos en "objects" (instancia con id propio, "object" del catálogo, set y marca) y úsalos con golpes: "pickUp" (recoger), "place" (dejar; con "tie": true, atar), "observe" (mirar o examinar), "objects" (cambiar estado o visibilidad) y "hangUp" (colgar el teléfono: acción, estado y sonido sincronizados). Para que se lean fechas, nombres, firmas o iniciales usa un plano "insert" (subject = la instancia; "focus": true para el detalle). Para verlos dentro del lugar, "framing": "object".
- PROHIBIDO sustituir un objeto por un rótulo ("caption") que lo describa o lo nombre («Se ve la señal…», «La comanda dice…»). Si la historia necesita un objeto que no está en el catálogo, NO lo escribas: la fábrica lo rechaza. Cambia la pista a algo que sí exista o deja constancia en "notes" de que falta ese recurso. Los rótulos solo sirven para lugar y hora («Morazán, 11:58 p. m.»).
- REVELACIÓN: en la escena de la revelación marca el instante exacto con "revealAt": "<id de línea>[palabra]" (la palabra en que el espectador lo descubre); la ventana de retención se mide ahí y no al comienzo de la escena.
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
    '## CATÁLOGO\n' + JSON.stringify({ ...cat, objects: series ? cat.objects.filter((o) => o.series === series || o.series === '_comun') : cat.objects }),
    series && objectsForPrompt(series) ? '## OBJETOS NARRATIVOS DE ESTA SERIE (los únicos que puedes mostrar)\n' + objectsForPrompt(series) : '',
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
  const allowed = new Set(audienceMemory(req.series, number).episodes.map(e => e.id));
  const interactive = isInteractiveSeries(req.series);
  const standalone = isStandalone(req.series);
  const cast = Object.fromEntries(Object.entries(series.cast).map(([k, v]) => [k, { name: v.name, character: (v as { character?: string }).character, model: v.voice.model, fx: v.fx }]));
  const speechBudget = Math.round((durationTarget - 6) * SPANISH_CHARS_PER_SEC);
  const parts = [
    `## SERIE ${series.id}: «${series.title}»${series.subtitle ? ` — ${series.subtitle}` : ''}\nlook: ${series.style?.look ?? 'cartoon'} · idioma: ${(series as { language?: string }).language ?? 'es'}`,
    '### Reparto (hablantes existentes)\n' + JSON.stringify(cast),
    '### Personajes definidos por datos en esta serie\n' + JSON.stringify(loadSeriesCharacters(req.series)),
    '### Biblia\n' + bible,
    modeForPrompt(req.series),
    standalone
      ? '### Otros episodios (solo para NO repetirlos; no son continuidad)\n' + JSON.stringify(mem.episodes.map((e) => ({ id: e.id, title: e.title, logline: e.logline })))
      : '### Continuidad\n' + JSON.stringify(interactive ? { episodes: mem.episodes.filter(e => allowed.has(e.id)), next: { number, mustContinue: audienceGate(req.series, number).instruction } } : { episodes: mem.episodes, next: mem.next }),
    standalone ? '' : memoryForPrompt(audienceMemory(req.series, number)),
    genreForPrompt(req.series),
    episodeDirectives(req.series, number).text,
    audienceForPrompt(req.series),
    FACTUAL_TYPES.includes(req.contentType ?? 'ficcion_original') || genreOf(req.series).profile.factual ? FACTUAL_RULES : '',
    '### Biblioteca de sonidos reutilizables (0 créditos si copias prompt y duración exactos)\n' + JSON.stringify(soundLibrary()),
  ];
  const revise = req.revise ? fs.readFileSync(path.resolve(ROOT, req.revise), 'utf8') : null;
  if (revise) {
    // Lo mismo que ve el crítico: el texto completo de los episodios anteriores, para no repetirlos.
    const prev = loadScripts(req.series).filter((p) => (p.number ?? 0) < number && (!interactive || allowed.has(p.id)));
    if (prev.length) parts.push(`### EPISODIOS ANTERIORES (texto completo, el crítico los compara)\n${prev.map((p) => scriptForReview(p, series)).join('\n\n').slice(0, 60_000)}`);
  }
  const corrector = req.agent === 'corrector';
  const outline = req.outline ?? (revise ? (JSON.parse(revise) as ScriptDef).outline : undefined);
  if (outline)
    parts.push(
      `## ESTRUCTURA NARRATIVA APROBADA (obligatoria)\nEl guion audiovisual cuenta EXACTAMENTE esta lógica: los mismos acontecimientos, en el mismo orden, con las mismas causas, pistas, revelaciones y lo que sabe cada personaje en cada momento. No añadas hechos que la contradigan ni resuelvas lo que deja abierto a propósito. En cada escena pon "story": ["b1", …] con los acontecimientos que cuenta; entre todas las escenas deben aparecer todos, en orden. No devuelvas "outline"${corrector ? ' salvo que corrijas la lógica' : ''}: la fábrica la añade.\n${outlineForReview(outline)}${outline.decision ? `\nUsa en "decisionConsequences" las consecuencias de la estructura.` : ''}`,
    );
  const ask = [
    `## PETICIÓN`,
    `Episodio ${number} (id "${req.series}-ep${pad2(number)}"), duración objetivo ${durationTarget} s: presupuesto de voz ≈ ${speechBudget} caracteres hablados en total.`,
    `Tipo de contenido: ${req.contentType ?? 'ficcion_original'}.`,
    `Idea: ${req.idea}`,
    req.notes ? (corrector ? `OBSERVACIONES DEL CRÍTICO Y SEGUIMIENTO DE HALLAZGOS (prioridad máxima):\n${req.notes}` : `Notas de corrección de la persona responsable (prioridad máxima): ${req.notes}`) : '',
    revise
      ? corrector
        ? `Corrige este guion atacando las CAUSAS, no las frases. Primero agrupa los hallazgos por causa de fondo en "rootCauses": [{"cause": "…", "issues": ["c1","a2"], "level": "estructura|escena", "fix": "…"}]. Si la causa está en la lógica (orden de los acontecimientos, una pista que falta antes de una revelación, lo que sabe un personaje, una motivación), corrige primero la estructura y devuélvela completa en "outline" (mismo formato), y después el guion que la cuenta. No añadas reglas del universo nuevas ni explicaciones sobrenaturales para tapar huecos. Fuera de esas causas, conserva igual lo demás (ids, actores, sets, sonidos) y lo que el crítico valoró. Solo recursos del catálogo. Cada escena mantiene "story" con los acontecimientos que cuenta. Devuelve el guion completo y "fixes": [{"id": "c1", "change": "qué cambiaste", "scenes": ["s2"]}] con una entrada por hallazgo que resolviste.\n${revise}`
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
  // Personajes y objetos por datos tal como están en disco (el panel es un proceso de larga vida).
  loadCharactersFromDisk();
  loadObjectsFromDisk();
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
  // Estructura: la aprobada manda; el corrector puede devolver una corregida, que se comprueba igual.
  const prevOutline = req.outline ?? (req.revise ? readJson<ScriptDef>(path.resolve(ROOT, req.revise)).outline : undefined);
  const proposed = d.outline ?? (script.outline && req.agent === 'corrector' ? script.outline : undefined);
  if (proposed && prevOutline && req.agent === 'corrector' && !(isInteractiveSeries(req.series) && req.outline)) {
    const o = normalizeOutline(proposed);
    for (const f of checkOutline(o, { series: req.series }).filter((x) => x.severity === 'blocking')) errors.push(`estructura corregida: ${f.code}: ${f.text}`);
    for (const r of newRules(prevOutline, o)) errors.push(`estructura corregida: añade la regla nueva «${r.text}». Corrige la causa con lo que ya existe; no inventes reglas del universo.`);
    script.outline = o;
  } else if (prevOutline) script.outline = prevOutline;
  else delete script.outline;
  if (script.outline) {
    if (script.decision && !script.decisionConsequences?.length && script.outline.decision) script.decisionConsequences = script.outline.decision.options.map((x) => ({ key: x.key, consequence: x.consequence }));
    for (const f of scriptFollowsOutline(script)) errors.push(`${f.code}: ${f.text}`);
  }
  const mode = narrativeModeOf(req.series);
  if (mode === 'interactiva') {
    const opts = (script.decision?.options ?? []).map((o) => ({ key: o.key, label: o.label, consequence: script.decisionConsequences?.find((c) => c.key === o.key)?.consequence }));
    if (!script.decision) errors.push('decisión interactiva: una serie interactiva termina con la elección A/B del público.');
    else errors.push(...interactiveChoiceProblems(opts).map((e) => `decisión interactiva: ${e}`));
  } else if ((mode === 'antologia' || mode === 'independiente') && script.decision) {
    const promise = /pr[oó]ximo cap[ií]tulo|siguiente cap[ií]tulo|continuar[aá]/i;
    const said = script.scenes.flatMap((sc) => sc.lines.map((l) => l.text)).some((t) => promise.test(t));
    if (said) errors.push(`decisión: en una ${mode === 'antologia' ? 'antología' : 'pieza independiente'} no hay próximo capítulo que dependa de la elección; no lo prometas (puedes preguntar «¿qué harías tú?»).`);
  }
  try {
    errors.push(...checkScriptEditorial(script).map((e) => `guion: ${e}`));
    for (const f of captionSubstitutes(script)) errors.push(`${f.code}: ${f.text}`);
    for (const m of missingObjectResources(script)) errors.push(`recurso_inexistente: ${m}`);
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
// Etapa 1: estructura narrativa (lógica antes que diálogos, planos y sonido)

const STRUCTURE_PROMPT = `Eres el guionista jefe de Cartoon Studio. Antes de escribir diálogos, planos, luces o sonidos, fijas la LÓGICA del episodio en una estructura compacta. Escribes en español.

Responde SOLO con un objeto JSON: {"outline": StoryOutline}
StoryOutline = {
  "premise": "quién quiere qué y qué lo impide (1 frase)",
  "conflict": "el conflicto central",
  "characters": [{"id": "<hablante o personaje del reparto>", "motivation": "qué quiere y por qué", "fear"?: "…", "isNew"?: true}],
  "rules": [{"id": "r1", "text": "regla del universo", "origin": "serie|episodio"}],
  "beats": [{"id": "b1", "event": "qué pasa", "who": ["<id>"], "causes": ["b0|r1"], "uses"?: ["k1"]}],
  "clues": [{"id": "p1", "text": "pista concreta y visible", "plantedIn": "b2", "paysOffIn": "b6"}],
  "reveals": [{"id": "v1", "text": "qué se descubre", "at": "b6", "clues": ["p1"]}],
  "knowledge": [{"id": "k1", "who": "<id>|espectador", "learns": "qué aprende", "at": "b3"}],
  "openMysteries"?: [{"id": "m1", "question": "qué queda abierto A PROPÓSITO", "why": "por qué"}],
  "decision"?: {"question": "…", "options": [{"key": "A", "label": "…", "consequence": "qué cambia de verdad"}, {"key": "B", …}]},
  "resolution": {"text": "cómo termina el episodio", "causes": ["b5", "b6"]},
  "props"?: [{"id": "o1", "what": "objeto físico que la historia necesita ver", "object": "<id del catálogo de objetos>", "beats": ["b2"]}]
}

Método (en este orden, ANTES de escribir el JSON; así la estructura llega sólida al crítico y no depende de correcciones):
1. Verdad oculta y reglas: qué está pasando de verdad (aunque el espectador no lo sepa) y qué reglas del universo lo hacen posible. Solo reglas de la serie o, si hace falta, una del episodio que cause algo.
2. Personajes: qué quiere cada uno, por qué y qué teme. Cada acción importante sale de esa motivación.
3. Final primero: decide la revelación y la resolución; después, hacia atrás, qué pistas necesita el espectador para que la revelación sea justa y en qué acontecimiento se siembra cada una.
4. Cadena causal hacia delante: cada acontecimiento provoca el siguiente (causa → efecto). Si quitas un acontecimiento, el siguiente debería dejar de tener sentido.
5. Conocimiento: en qué momento aprende cada personaje (y el espectador) cada dato que luego usa.
6. Decisión (si la hay): dos acciones realizables y distintas; escribe qué cambia de forma PERSISTENTE con cada una. Si llevan al mismo resultado, no es una decisión.
7. Revisión final contra la lista de abajo; corrige antes de responder.

Reglas de lógica:
- "beats" va en el orden en que ocurren. Cada acontecimiento (salvo el primero) tiene "causes": acontecimientos ANTERIORES o reglas. Nada ocurre porque sí.
- Toda revelación tiene al menos una pista sembrada ANTES, visible para el espectador.
- Un personaje solo actúa sobre lo que ya sabe: si un acontecimiento depende de un dato, ponlo en "uses" y que ese dato se aprenda antes ("knowledge").
- Reglas: usa las de la serie (biblia y memoria). Una regla nueva ("origin": "episodio") solo si causa algún acontecimiento; nunca para tapar un hueco.
- La resolución la causan acontecimientos de la historia, no una coincidencia ni una explicación nueva al final.
- Lo que quede abierto a propósito va en "openMysteries" (no es un error).
- Decisión del público (si la serie la usa): dos opciones con consecuencias reales y distintas. Si la decisión anterior no tiene votos registrados, no la des por resuelta ni menciones votos.
- 6–10 acontecimientos para ~60 s. Compacto: nada de diálogos ni planos todavía.
- Respeta la MODALIDAD NARRATIVA indicada en el contexto (interactiva, antología, video independiente).
- Recursos: la historia ocurre en los lugares del catálogo y sus pistas físicas usan los OBJETOS DISPONIBLES. Declara en "props" cada objeto que el espectador debe ver (con su "object" del catálogo). Si una pista necesita un objeto que no existe, cámbiala por otra que sí se pueda mostrar: nunca se sustituirá por un rótulo que lo describa.

Lista de revisión (todas deben cumplirse): ¿cada acontecimiento tiene una causa anterior? ¿cada revelación tiene una pista anterior visible? ¿nadie usa un dato antes de aprenderlo? ¿la resolución sale de la historia? ¿cada regla se usa? ¿cada personaje actúa por su motivación? ¿A y B cambian la historia de forma distinta?`;

function structureUserContext(req: WriteRequest, number: number, durationTarget: number): string {
  const dir = path.join(ROOT, 'series', req.series);
  const series = readJson<SeriesDef>(path.join(dir, 'series.json'));
  const bible = fs.existsSync(path.join(dir, 'biblia.md')) ? fs.readFileSync(path.join(dir, 'biblia.md'), 'utf8') : '(sin biblia)';
  const cast = Object.fromEntries(Object.entries(series.cast).map(([k, v]) => [k, { name: v.name, character: (v as { character?: string }).character }]));
  const cat = catalog();
  const mem = audienceMemory(req.series, number);
  const allowed = new Set(mem.episodes.map(e => e.id));
  const prev = loadScripts(req.series).filter((p) => (p.number ?? 0) < number && (!isInteractiveSeries(req.series) || allowed.has(p.id)));
  return [
    `## SERIE ${series.id}: «${series.title}»`,
    '### Reparto\n' + JSON.stringify(cast),
    '### Lugares disponibles (sets del catálogo: la historia debe ocurrir en ellos)\n' + JSON.stringify(cat.sets.map((x) => ({ id: x.id, description: x.description }))),
    '### Objetos disponibles para esta serie (las pistas físicas deben usar estos)\n' + (objectsForPrompt(req.series) || '(ninguno: si la historia necesita un objeto físico visible, hay que crearlo antes)'),
    '### Biblia\n' + bible,
    modeForPrompt(req.series),
    isStandalone(req.series) ? '' : memoryForPrompt(mem),
    genreForPrompt(req.series),
    episodeDirectives(req.series, number).text,
    prev.length ? `### ${isStandalone(req.series) ? 'OTROS EPISODIOS (historias independientes: solo para no repetirlas)' : 'EPISODIOS ANTERIORES (no repitas sus situaciones ni su decisión)'}\n${prev.map((p) => `# ${p.id} «${p.workingTitle}»\n${p.outline ? outlineForReview(p.outline) : Object.entries(p.structure).map(([k, v]) => `${k}: ${v}`).join('\n')}`).join('\n\n')}` : '',
    `## PETICIÓN\nEpisodio ${number}, duración ${durationTarget} s. Tipo: ${req.contentType ?? 'ficcion_original'}.\nIdea: ${req.idea}${req.notes ? `\nNotas de la persona responsable: ${req.notes}` : ''}`,
  ].filter(Boolean).join('\n\n');
}

interface StructureFile { series: string; episode: string; idea: string; outline: StoryOutline; critique: StructureCritique | null; skipped?: string; approved: boolean; approvedBy?: string; approvedAt?: string; cycles: number; history: { at: string; total?: number; verdict?: string; blocking: number }[] }
export const structureDir = (series: string) => path.join(ROOT, 'data', 'estructuras', series);
export const structureFileFor = (req: Pick<WriteRequest, 'series' | 'idea' | 'notes' | 'contentType'>, number: number, durationTarget: number) =>
  path.join(structureDir(req.series), `${req.series}-ep${pad2(number)}-${crypto.createHash('sha256').update(JSON.stringify([req.idea, req.notes ?? '', req.contentType ?? '', durationTarget, ...(isInteractiveSeries(req.series) && number > 1 ? [audienceGate(req.series, number).basis] : [])])).digest('hex').slice(0, 10)}.json`);
export const loadStructure = (file: string) => (fs.existsSync(file) ? readJson<StructureFile>(file) : null);
const saveStructure = (file: string, st: StructureFile) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(st, null, 2) + '\n');
};

/** Una persona aprueba una estructura que el crítico no aprobó (o sin crítico). Queda registrado. */
export function approveStructure(file: string, by: string): StructureFile {
  if (!by || by.trim().length < 2) throw new Error('Indica quién aprueba la estructura.');
  const st = loadStructure(path.resolve(ROOT, file));
  if (!st) throw new Error(`No existe ${file}.`);
  const block = checkOutline(st.outline, { series: st.series }).filter((f) => f.severity === 'blocking');
  if (block.length) throw new Error(`La estructura tiene contradicciones bloqueantes: ${block.map((b) => b.text).join(' | ')}`);
  st.approved = true;
  st.approvedBy = by.trim();
  st.approvedAt = new Date().toISOString();
  saveStructure(path.resolve(ROOT, file), st);
  return st;
}

/**
 * Genera, comprueba y evalúa la estructura. Gasto: guionista (generar) y crítico (evaluar, con caché).
 * Guarda el resultado en data/estructuras/: si la producción se reintenta, se reutiliza en vez de pagar otra.
 */
async function planStructure(req: WriteRequest, number: number, durationTarget: number, cfg: WriterConfig, result: WriteResult, log: (m: string) => void): Promise<StoryOutline | null> {
  const file = structureFileFor(req, number, durationTarget);
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  const acfg = loadAgentsConfig();
  const maxCycles = acfg.review.maxStructureCycles ?? 1;
  const model = cfg.structureModel ?? cfg.model;
  const fixture = !!process.env.FACTORY_WRITER_FIXTURE;
  const mem = audienceMemory(req.series, number);
  const lastDecision = mem.decisions.filter((d) => d.episode !== `${req.series}-ep${pad2(number)}`).slice(-1)[0];
  const hasVotes = lastDecision ? !!lastDecision.outcome && lastDecision.outcome.source === 'publico' : null;
  let st = loadStructure(file);
  result.structure = { file: rel, approved: false, attempts: 0, usd: 0 };
  if (st?.approved) {
    log(`Estructura: aprobada antes${st.approvedBy ? ` por ${st.approvedBy}` : ''} (${rel}); se reutiliza sin pagar.`);
    Object.assign(result.structure, { approved: true, by: st.approvedBy, critique: st.critique ? { total: st.critique.total, verdict: st.critique.verdict, cached: true } : null });
    return st.outline;
  }
  if (st && !st.approved && st.critique && st.cycles >= maxCycles) {
    result.errors = [`La estructura de este episodio ya agotó sus correcciones (${maxCycles}) sin aprobarse. Revísala y apruébala una persona (factory structure approve ${rel} --by nombre) o cambia la idea.`];
    return null;
  }
  const system = STRUCTURE_PROMPT;
  const base = structureUserContext(req, number, durationTarget);
  let notes = st ? structureNotes(checkOutline(st.outline, { series: req.series, previousDecisionHasVotes: hasVotes }), st.critique) : '';
  for (;;) {
    // 1) Generar (o corregir) hasta que pase las comprobaciones gratuitas.
    const messages: Msg[] = [{ role: 'user', content: base + (st ? `\n\n## ESTRUCTURA ANTERIOR (corrígela)\n${JSON.stringify(st.outline)}\n\n## QUÉ CORREGIR\n${notes}` : '') }];
    let outline: StoryOutline | null = null;
    let det: ReturnType<typeof checkOutline> = [];
    for (let attempt = 0; attempt <= cfg.maxRepairs; attempt++) {
      if (!fixture && result.usd >= cfg.maxUsdPerScript) {
        result.errors = [`Se alcanzó el tope por guion (${cfg.maxUsdPerScript} USD) en la estructura.`];
        return null;
      }
      log(`Estructura: intento ${attempt + 1} (${fixture ? 'fixture' : model})…`);
      const r = await callClaude({ agent: 'writer', model, effort: cfg.effort, maxTokens: Math.min(cfg.maxTokens, 12000), system, messages, attempt, episode: `${req.series}-ep${pad2(number)}`, series: req.series, production: req.production, kind: 'script', item: `structure#${result.structure.attempts + 1}` });
      result.attempts++;
      result.structure.attempts++;
      for (const k of Object.keys(result.usage) as (keyof Usage)[]) result.usage[k] += r.usage[k];
      result.usd += r.usd;
      result.structure.usd += r.usd;
      messages.push({ role: 'assistant', content: r.text });
      let problems: string[] = [];
      try {
        const raw = parseJsonObjectLoose(r.text) as { outline?: unknown };
        outline = normalizeOutline(raw.outline ?? raw);
        det = checkOutline(outline, { series: req.series, previousDecisionHasVotes: hasVotes });
        problems = det.filter((f) => f.severity === 'blocking').map((f) => `${f.code}: ${f.text}`);
      } catch (e) {
        outline = null;
        problems = [`Respuesta no válida: ${(e as Error).message}`];
      }
      if (problems.length) result.attemptErrors.push(problems.slice(0, 20));
      log(`  ${problems.length ? `✖ ${problems.length} contradicción(es) o error(es)` : '✔ estructura sin contradicciones'} · ${result.usd.toFixed(3)} USD`);
      if (!problems.length) break;
      outline = null;
      messages.push({ role: 'user', content: `La estructura tiene contradicciones lógicas. Corrige la CAUSA de cada una y devuelve el JSON completo:\n- ${problems.join('\n- ')}` });
    }
    if (!outline) {
      result.errors = [`El guionista no logró una estructura sin contradicciones en ${cfg.maxRepairs + 1} intento(s).`, ...(result.attemptErrors.at(-1) ?? [])];
      return null;
    }
    // 2) Crítico (mismo agente, caché por contenido). Sin crítico: solo comprobaciones gratuitas.
    const k = await critiqueOutline(outline, req.series, number, { production: req.production, log });
    st = { series: req.series, episode: `${req.series}-ep${pad2(number)}`, idea: req.idea, outline, critique: k.critique, ...(k.skipped ? { skipped: k.skipped } : {}), approved: false, cycles: (st?.cycles ?? 0) + (st ? 1 : 0), history: [...(st?.history ?? []), { at: new Date().toISOString(), total: k.critique?.total, verdict: k.critique?.verdict, blocking: det.filter((f) => f.severity === 'blocking').length + (k.critique?.findings.filter((f) => f.severity === 'blocking').length ?? 0) }] };
    result.structure.critique = k.critique ? { total: k.critique.total, verdict: k.critique.verdict, cached: k.critique.cached } : null;
    result.structure.skipped = k.skipped;
    if (!k.critique || k.critique.verdict === 'aprobado') {
      st.approved = true;
      saveStructure(file, st);
      result.structure.approved = true;
      log(k.critique ? `Estructura aprobada (${k.critique.total}/100).` : `Estructura sin evaluación del crítico (${k.skipped}); pasa con las comprobaciones gratuitas y la revisión final la verá completa.`);
      return outline;
    }
    saveStructure(file, st);
    if (st.cycles >= maxCycles) {
      result.errors = [`La estructura no alcanzó el mínimo (${k.critique.total}/100, ${k.critique.verdict}) tras ${st.cycles} corrección(es). No se escribió el guion audiovisual (no se gastó en él). Revisa ${rel} y apruébala una persona o cambia la idea.`, ...k.critique.reasons];
      return null;
    }
    notes = structureNotes(det, k.critique);
    log(`Estructura: ${k.critique.total}/100 (${k.critique.verdict}); se corrige la estructura (ciclo ${st.cycles + 1} de ${maxCycles}), no el guion.`);
  }
}

/** Como parseDraft: tolera ```json y comas finales. */
function parseJsonObjectLoose(text: string): unknown {
  const clean = text.replace(/```(?:json)?/gi, '');
  const a = clean.indexOf('{');
  const b = clean.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('La respuesta no contiene un objeto JSON.');
  const body = clean.slice(a, b + 1);
  try {
    return JSON.parse(body);
  } catch (e) {
    try {
      return JSON.parse(body.replace(/,(\s*[}\]])/g, '$1'));
    } catch {
      throw new Error(`JSON inválido (${(e as Error).message}).`);
    }
  }
}

// ---------------------------------------------------------------------------
// Orquestación

export async function writeEpisode(req: WriteRequest, log: (m: string) => void = console.log): Promise<WriteResult> {
  requireActiveSeries(req.series, 'escribir guiones');
  const cfg = loadWriterConfig();
  const agent = req.agent ?? 'writer';
  const acfg = agent === 'corrector' ? loadAgentsConfig().agents.corrector : null;
  const model = (req.complex && acfg?.modelComplex) || acfg?.model || cfg.model;
  const effort = acfg?.effort ?? cfg.effort;
  const maxPerScript = acfg?.maxUsdPerCall ?? cfg.maxUsdPerScript;
  const fixture = !!process.env[agent === 'corrector' ? 'FACTORY_CORRECTOR_FIXTURE' : 'FACTORY_WRITER_FIXTURE'];
  const seriesDir = path.join(ROOT, 'series', req.series);
  if (!fs.existsSync(path.join(seriesDir, 'series.json'))) throw new Error(`No existe la serie ${req.series}.`);
  if (!req.idea?.trim() && !req.revise) throw new Error('Falta la idea.');
  const mem = buildContinuity(req.series, { write: false });
  const revised = req.revise ? readJson<ScriptDef>(path.resolve(ROOT, req.revise)) : null;
  const interactive = isInteractiveSeries(req.series);
  const number = req.number ?? revised?.number ?? (interactive ? nextInteractiveNumber(req.series) : mem.next.number);
  // Serie interactiva: compuerta del público ANTES de cualquier gasto (publicación + encuesta real cerrada).
  const gate = requireAudienceGate(req.series, number);
  const existing = interactive ? buildMemory(req.series).episodes.find((e) => e.number === number && e.status !== 'rejected' && e.id !== revised?.id) : undefined;
  if (interactive && existing && !req.revise) throw new Error(`El episodio ${number} ya existe (${existing.id}). Publícalo si está listo, rehaz ese borrador o recházalo; no se crea otro capítulo con el mismo número.`);
  if (interactive && revised && buildMemory(req.series).episodes.some((e) => e.id === revised.id && e.status === 'published')) throw new Error('Un episodio interactivo publicado es canon y no se reescribe.');
  const staleInteractiveRevision = !!(interactive && revised && number > 1 && revised.audienceBasis !== gate.basis);
  // Las correcciones automáticas no reconstruyen un borrador anterior al voto: eso es una decisión de una persona («Rehacer»).
  if (staleInteractiveRevision && agent === 'corrector') throw new Error('BORRADOR_ANTERIOR_AL_VOTO: este guion se escribió antes del resultado real de la encuesta. No se corrige: hay que reconstruirlo desde la decisión registrada («Rehacer» / factory revise).');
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
  // Etapa 1: estructura narrativa (solo episodios nuevos del guionista).
  if ((agent === 'writer' && !req.revise && (cfg.structure !== false || interactive) && !req.outline) || staleInteractiveRevision) {
    if (staleInteractiveRevision) req = { ...req, notes: (req.notes ?? '') + '\nEl borrador previo no es canon: reconstruye desde la opción real registrada. No preservas una rama que el público no eligió.' };
    const outline = await planStructure(req, number, durationTarget, cfg, result, log);
    if (!outline) return result;
    req = { ...req, outline };
  }
  // Etapa 2: guion audiovisual que cuenta la estructura aprobada.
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
  if (interactive) {
    if (requireAudienceGate(req.series, number).basis !== gate.basis) throw new Error('La decisión cambió durante la generación: no se guarda el borrador.');
    checked.script.audienceBasis = gate.basis;
  }
  result.errors = [];
  result.rootCauses = Array.isArray(lastDraft?.rootCauses) ? lastDraft!.rootCauses!.slice(0, 10) : undefined;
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
