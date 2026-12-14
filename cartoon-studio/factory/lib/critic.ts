/**
 * Crítico narrativo independiente.
 *
 * Una llamada SEPARADA a la API (otro rol, sin las notas ni el razonamiento del guionista) evalúa el
 * guion sobre 100 puntos con evidencias, escenas afectadas, contradicciones y correcciones propuestas.
 * Recibe la biblia, la memoria narrativa (canon, borradores e hipótesis) y el TEXTO COMPLETO de los
 * episodios anteriores, no solo un resumen. Antes de llamar ejecuta las comprobaciones gratuitas
 * (memoria y repetición) y se las pasa como evidencia.
 *
 * El veredicto lo calcula el código, no el modelo:
 *   bloqueado  hay hallazgos «blocking» (del crítico o deterministas), con cualquier puntuación
 *   corregir   puntuación < minScore (config/agents.json → review.minScore, 85 por defecto)
 *   aprobado   puntuación ≥ minScore y ningún bloqueante
 *
 * Caché: el resultado se guarda en data/criticas/<serie>/<guion>/<hash>.json; el hash cubre el guion,
 * el contexto, el modelo y la rúbrica. Repetir la misma evaluación no vuelve a llamar a la API.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../pipeline/lib/project';
import type { SeriesDef } from '../../src/engine/types';
import { callClaude, canSpend, estimateTokens, loadAgentsConfig, loadPrices, parseJsonObject, usdFor } from './agents';
import { loadScripts } from './continuity';
import { genreForPrompt, genreOf, retentionCheck } from './genres';
import { factualCheck, needsFactual } from './factual';
import { episodeDirectives } from './director';
import { buildMemory, checkScriptAgainstMemory, loadDelta, memoryForPrompt, placeOfFx, type MemoryFinding } from './memory';
import { repetitionAgainst, repetitionSummary, seriesIdentity, type RepetitionReport } from './repetition';
import { avReview } from './av-director';
import { compileScript, checkScriptEditorial, type ScriptDef } from './script';
import { readJson, validateEpisode } from './validate';
import { checkOutline, classifyFindings, outlineForReview, scriptFollowsOutline } from './outline';
import { audienceBasisProblem, memoryForEpisode } from './interactive';
import { modeForPrompt, narrativeModeOf } from './narrative-mode';

export const RUBRIC_VERSION = 1;
export const RUBRIC = [
  { key: 'logica', label: 'Lógica y causalidad', max: 20 },
  { key: 'continuidad', label: 'Continuidad narrativa', max: 20 },
  { key: 'originalidad', label: 'Originalidad', max: 15 },
  { key: 'retencion', label: 'Retención y suspenso', max: 15 },
  { key: 'evolucion', label: 'Evolución de la historia', max: 10 },
  { key: 'psicologia', label: 'Psicología de personajes', max: 10 },
  { key: 'dialogos', label: 'Naturalidad de diálogos', max: 5 },
  { key: 'impacto', label: 'Impacto emocional', max: 5 },
] as const;
export type RubricKey = (typeof RUBRIC)[number]['key'];

export interface CriticFinding {
  severity: 'blocking' | 'major' | 'minor';
  /** contradiccion | debilidad | misterio_intencional | pista_deliberada | preferencia (solo una contradicción bloquea). */
  kind?: string;
  type: string;
  scenes: string[];
  evidence: string;
  /** Con qué choca: episodio, regla de la memoria o escena del mismo guion. */
  conflictsWith?: string;
  fix: string;
}
export interface Critique {
  rubricVersion: number;
  series: string;
  scriptId: string;
  script: string;
  hash: string;
  model: string;
  at: string;
  usd: number;
  cached?: boolean;
  scores: Record<RubricKey, { score: number; max: number; evidence: string[] }>;
  total: number;
  findings: CriticFinding[];
  deterministic: MemoryFinding[];
  repetition: RepetitionReport[];
  corrections: { scene: string; problem: string; proposal: string }[];
  strengths: string[];
  summary: string;
  /** Estado que el crítico da a cada hallazgo anterior de este guion (seguimiento individual). */
  followUp?: { id: string; status: 'resuelto' | 'pendiente'; evidence: string }[];
  verdict: 'aprobado' | 'corregir' | 'bloqueado';
  reasons: string[];
  minScore: number;
  /** Huella del contenido del guion evaluado (para saber qué evaluación corresponde a la versión actual). */
  contentHash?: string;
  /** Propuestas del crítico descartadas por introducir reglas nuevas del universo. */
  discardedFixes?: string[];
}

/** Huella del contenido de un guion (independiente del formato del archivo). */
export const contentHash = (s: ScriptDef) => crypto.createHash('sha256').update(JSON.stringify(s)).digest('hex').slice(0, 16);

const relp = (abs: string) => path.relative(ROOT, abs).split(path.sep).join('/');
export const critiqueDir = (series: string, scriptId: string) => path.join(ROOT, 'data', 'criticas', series, scriptId);

// ---------------------------------------------------------------------------
// Representación compacta de un guion (lo que importa para la narrativa)

export function scriptForReview(s: ScriptDef, series: SeriesDef | null): string {
  const out: string[] = [];
  out.push(`# ${s.id} — «${s.workingTitle}» (${s.contentType}, ${s.targetDuration} s)`);
  out.push(`Logline: ${s.logline}`);
  out.push('Estructura: ' + Object.entries(s.structure).map(([k, v]) => `${k}: ${v}`).join(' | '));
  for (const sc of s.scenes) {
    out.push(`\n## Escena ${sc.id} [set ${s.sets.find((x) => x.id === sc.set)?.type ?? sc.set}] función: ${sc.function} · emoción: ${sc.emotion}${sc.lighting ? ` · luz: ${sc.lighting}` : ''}`);
    for (const l of sc.lines) {
      const cast = series?.cast[l.speaker] as { name?: string; fx?: string } | undefined;
      const where = placeOfFx(l.fx ?? cast?.fx);
      out.push(`- ${l.id ?? ''} ${cast?.name ?? l.speaker} (${l.speaker}; ${where}): «${l.text}»`);
    }
    for (const b of sc.beats ?? []) {
      const parts = [b.actor ? `actor ${b.actor}` : '', b.action ? `acción ${b.action}` : '', b.expression ? `expresión ${b.expression}` : '', b.look ? `mira ${JSON.stringify(b.look)}` : '', b.moveTo ? `va a ${JSON.stringify(b.moveTo)}` : '', b.hold !== undefined ? `sostiene ${b.hold}` : '', b.state ? `set ${JSON.stringify(b.state)}` : ''].filter(Boolean);
      if (parts.length) out.push(`  · en ${JSON.stringify(b.at)}: ${parts.join(', ')}`);
    }
    for (const sh of sc.shots) for (const o of sh.overlays ?? []) if ((o as { text?: string }).text) out.push(`  · texto en pantalla: «${(o as { text?: string }).text}»`);
    if (sc.endPad) out.push(`  · silencio de ${sc.endPad} s al final`);
  }
  if (s.decision) out.push(`\nDecisión final: ${s.decision.question.replace(/\n/g, ' ')} — ${s.decision.options.map((o) => `${o.key}: ${o.label.replace(/\n/g, ' ')}`).join(' / ')}`);
  return out.join('\n');
}

// ---------------------------------------------------------------------------
// Prompt

const SYSTEM = `Eres el CRÍTICO NARRATIVO independiente de Cartoon Studio. No escribiste este guion y no defiendes a quien lo escribió. Tu trabajo es encontrar lo que no funciona antes de que se gaste dinero en voces y animación.

Evalúas sobre 100 puntos con esta rúbrica (no excedas el máximo de cada criterio):
${RUBRIC.map((r) => `- ${r.key} (${r.label}): máx. ${r.max}`).join('\n')}

Severidad de los hallazgos:
- blocking: contradicción con un hecho CANON, con la misma historia o con una decisión del público; revelación que contradice lo mostrado; un personaje que sabe o hace algo imposible según la memoria; una decisión pendiente SIN VOTOS presentada como elegida; afirmaciones de hecho real sin fuente. Un bloqueante impide producir aunque la puntuación sea alta.
- major: lógica débil, identidad ambigua de personajes o voces, revelación sin pistas suficientes, repetición excesiva de motivos de episodios anteriores, personaje sin motivación.
- minor: diálogo poco natural, ritmo, detalles.

Reglas:
- Cada evidencia cita escenas (ids como "s3") y texto concreto del guion o de episodios anteriores. Nada genérico.
- Compara con TODOS los episodios anteriores que recibes (texto completo), no solo con el último.
- Los hechos «canon» mandan; «draft» y «hypothesis» son orientativos. Si no hay votos registrados, NO supongas un resultado.
- Los motivos de firma de la serie (hora, formato de la decisión) pueden repetirse; la repetición de situaciones, objetos clave, giros y estructura de la decisión sí cuenta.
- Ficción original: no exijas fuentes. Si el guion presenta algo como hecho real, sí.
- No inventes contenido de episodios que no recibiste.
- Propón correcciones concretas y aplicables con los recursos que ya usa el guion.

Clasifica cada hallazgo con "kind":
- contradiccion: algo que no puede ocurrir tal como se cuenta (choque con el canon, con la estructura aprobada o con el propio guion; un personaje que sabe lo que aún no aprendió). Solo esto puede ser "blocking".
- debilidad: lógica floja, motivación poco creíble, pistas insuficientes ("major" o "minor").
- misterio_intencional / pista_deliberada: lo que la ESTRUCTURA APROBADA deja abierto a propósito ("Misterios abiertos A PROPÓSITO") o siembra para después. No es un error ni resta puntos; si lo mencionas, "minor".
- preferencia: gusto personal o alternativa igual de válida. Siempre "minor" y sin restar puntos.
- No propongas arreglos que añadan reglas sobrenaturales, poderes o explicaciones que la biblia, la memoria o la estructura no sostienen. Si tu propuesta lo necesita, márcala "newRule": true (se descartará): busca otra que corrija la causa.
- Proporción: unos segundos de diferencia en la duración o en el momento de una revelación no son un problema narrativo; como mucho "minor" de tipo preferencia.

Responde SOLO con un objeto JSON:
{"scores": {"<criterio>": {"score": n, "evidence": ["..."]}}, "findings": [{"severity": "blocking|major|minor", "kind": "contradiccion|debilidad|misterio_intencional|pista_deliberada|preferencia", "type": "contradiccion|logica|continuidad|identidad|revelacion_sin_pistas|repeticion|decision|psicologia|dialogo|veracidad|otro", "scenes": ["s1"], "evidence": "...", "conflictsWith": "...", "fix": "...", "newRule": false}], "corrections": [{"scene": "s1", "problem": "...", "proposal": "..."}], "strengths": ["..."], "summary": "2–4 frases"}`;

/** Hallazgo anterior todavía abierto, para que el crítico diga si quedó resuelto. */
export interface OpenIssue { id: string; severity: 'blocking' | 'major' | 'minor'; scenes: string[]; problem: string }
interface ReviewContext { user: string; /** El mismo contexto sin el bloque de seguimiento: clave de la caché. */ userBase: string; deterministic: MemoryFinding[]; repetition: RepetitionReport[]; previousIncluded: string[]; openIssues: OpenIssue[] }

export function buildCriticContext(s: ScriptDef, opts: { maxPrevChars?: number; openIssues?: OpenIssue[] } = {}): ReviewContext {
  const dir = path.join(ROOT, 'series', s.series);
  const series = fs.existsSync(path.join(dir, 'series.json')) ? readJson<SeriesDef>(path.join(dir, 'series.json')) : null;
  const bible = fs.existsSync(path.join(dir, 'biblia.md')) ? fs.readFileSync(path.join(dir, 'biblia.md'), 'utf8') : '(sin biblia)';
  const full0 = buildMemory(s.series);
  // Memoria según la modalidad: interactiva = solo lo publicado y canon; antología/independiente = nada de otros episodios.
  const mem = memoryForEpisode(s.series, s.number ?? 1);
  const mode = narrativeModeOf(s.series);
  const rejected = new Set(full0.episodes.filter((e) => e.status === 'rejected').map((e) => e.id));
  const allowed = new Set(mem.episodes.map((e) => e.id));
  const previous = loadScripts(s.series).filter((p) => p.id !== s.id && (p.number ?? 0) < (s.number ?? 1e9) && !rejected.has(p.id) && (mode !== 'interactiva' || allowed.has(p.id)));
  const deterministic = checkScriptAgainstMemory(s, mem, series);
  // Retención según el género y revisión factual (separada de la de ficción): ambas gratis.
  const genre = genreOf(s.series);
  const delta = mem.clues.filter((c) => c.episode === s.id && c.status !== 'discarded');
  const outlineClues = s.outline ? s.outline.clues.length : null;
  deterministic.push(...retentionCheck(s, previous, genre, { clues: outlineClues ?? (loadDelta(s.series, s.id) ? delta.length : null) }), ...factualCheck(s));
  // Estructura aprobada (si el guion la tiene): su lógica y que el guion la respete, gratis.
  if (s.outline) {
    const lastDec = mem.decisions.filter((d) => d.episode !== s.id && previous.some((p) => p.id === d.episode)).slice(-1)[0];
    deterministic.push(...checkOutline(s.outline, { series: s.series, previousDecisionHasVotes: lastDec ? !!lastDec.outcome && lastDec.outcome.source === 'publico' : null }), ...scriptFollowsOutline(s));
  }
  const repetition = repetitionAgainst(s, previous, { series, signature: full0.signatureMotifs });
  for (const r of repetition.filter((x) => x.level === 'alta'))
    deterministic.push({ severity: 'major', code: 'repeticion_alta', text: `Repetición alta con ${r.against}: ${repetitionSummary(r)}` });

  // Texto completo de los episodios anteriores; si no caben, los más recientes completos y el resto resumido.
  const max = opts.maxPrevChars ?? 120_000;
  const full = previous.map((p) => ({ id: p.id, text: scriptForReview(p, series) }));
  const included: string[] = [];
  let budget = max;
  const blocks: string[] = [];
  for (const p of [...full].reverse()) {
    if (p.text.length <= budget) {
      blocks.unshift(p.text);
      included.push(p.id);
      budget -= p.text.length;
    } else {
      const sc = previous.find((x) => x.id === p.id)!;
      blocks.unshift(`# ${sc.id} — «${sc.workingTitle}» (RESUMEN: no cupo completo)\n${Object.entries(sc.structure).map(([k, v]) => `${k}: ${v}`).join('\n')}`);
    }
  }
  const identity = seriesIdentity(s.series, series);
  const open = opts.openIssues ?? [];
  const user = [
    `## SERIE ${s.series}\n### Biblia\n${bible}`,
    modeForPrompt(s.series),
    identity.sets.length || identity.words.length
      ? `## IDENTIDAD DE LA SERIE (reutilización intencionada: no la penalices como repetición)\nPersonajes y voces recurrentes: ${identity.words.join(', ') || '—'}. Escenarios base: ${identity.sets.join(', ') || '—'}. Penaliza solo la repetición de situaciones, giros, objetos clave, lugares desde donde suenan las voces y el contenido de las opciones de la decisión.`
      : '',
    genreForPrompt(s.series),
    episodeDirectives(s.series, s.number ?? 1).text,
    needsFactual(s) ? `## REVISIÓN FACTUAL\nEste contenido afirma hechos. Evalúa por separado la veracidad: ¿cada afirmación está en "claims" con el tipo correcto? ¿Se presentan leyendas o hipótesis como hechos? No verifiques fuentes externas (no puedes): señala lo que falte.` : '',
    mode === 'antologia' || mode === 'independiente' ? '' : memoryForPrompt(mem, { includeDraft: mode !== 'interactiva' }),
    `## ${mode === 'antologia' || mode === 'independiente' ? 'OTROS EPISODIOS (historias independientes: compáralos SOLO para detectar repetición; no exijas continuidad)' : 'EPISODIOS ANTERIORES'} (${previous.length})\n${blocks.join('\n\n') || '(ninguno: es el primer episodio)'}`,
    `## COMPROBACIONES AUTOMÁTICAS (deterministas; confírmalas o descártalas con evidencia)\n${deterministic.map((d) => `- [${d.severity}] ${d.code}: ${d.text}`).join('\n') || '- ninguna'}\n${repetition.map((r) => '- ' + repetitionSummary(r)).join('\n')}`,
    s.outline ? `## ESTRUCTURA APROBADA (la lógica que el guion debe contar; sus misterios abiertos y pistas son intencionales)\n${outlineForReview(s.outline)}` : '',
    `## GUION A EVALUAR\n${scriptForReview(s, series)}`,
    '@@SEGUIMIENTO@@',
    open.length
      ? `## HALLAZGOS ANTERIORES DE ESTE GUION (seguimiento)\nVersiones anteriores de este guion tenían estos problemas. Para CADA uno indica en "previous" si está resuelto en esta versión, con evidencia concreta (escena y texto). Si sigue pendiente, márcalo "pendiente" en "previous" y NO lo repitas en "findings" (findings es solo para problemas nuevos).\n${open.map((o) => `- ${o.id} [${o.severity}] ${o.scenes.join(',') || 'general'}: ${o.problem}`).join('\n')}\nAñade al objeto JSON: "previous": [{"id": "c1", "status": "resuelto|pendiente", "evidence": "..."}]`
      : '',
  ].filter(Boolean);
  const userBase = user.filter((x) => x !== '@@SEGUIMIENTO@@' && !x.startsWith('## HALLAZGOS ANTERIORES')).join('\n\n');
  return { user: user.filter((x) => x !== '@@SEGUIMIENTO@@').join('\n\n'), userBase, deterministic, repetition, previousIncluded: included, openIssues: open };
}

// ---------------------------------------------------------------------------
// Resultado

interface RawCritique {
  scores?: Record<string, { score?: number; evidence?: string[] }>;
  findings?: Partial<CriticFinding>[];
  corrections?: { scene?: string; problem?: string; proposal?: string }[];
  strengths?: string[];
  summary?: string;
  previous?: { id?: string; status?: string; evidence?: string }[];
}

export function scoreCritique(raw: RawCritique, ctx: Pick<ReviewContext, 'deterministic' | 'repetition'> & { openIssues?: OpenIssue[] }, minScore: number) {
  const scores = {} as Critique['scores'];
  for (const r of RUBRIC) {
    const v = raw.scores?.[r.key];
    const n = Number(v?.score);
    scores[r.key] = { score: Number.isFinite(n) ? Math.max(0, Math.min(r.max, Math.round(n * 10) / 10)) : 0, max: r.max, evidence: Array.isArray(v?.evidence) ? v!.evidence!.filter((x) => typeof x === 'string').slice(0, 6) : [] };
  }
  const total = Math.round(Object.values(scores).reduce((a, b) => a + b.score, 0) * 10) / 10;
  const { kept, discardedFixes } = classifyFindings((raw.findings ?? []).filter((f) => f && typeof f.evidence === 'string') as (Partial<CriticFinding> & { newRule?: boolean })[]);
  const findings: CriticFinding[] = kept
    .map((f) => ({
      severity: f.severity,
      kind: f.kind,
      type: String(f.type ?? 'otro'),
      scenes: Array.isArray(f.scenes) ? f.scenes.map(String).slice(0, 12) : [],
      evidence: String(f.evidence),
      conflictsWith: f.conflictsWith ? String(f.conflictsWith) : undefined,
      fix: String(f.fix ?? ''),
    }));
  const missing = RUBRIC.filter((r) => !raw.scores?.[r.key]).map((r) => r.key);
  const reasons: string[] = [];
  // Seguimiento: estado de cada hallazgo anterior. Un bloqueante anterior que el crítico no declare
  // resuelto (con evidencia) sigue bloqueando: no se aprueba por omisión.
  const open = ctx.openIssues ?? [];
  const followUp = open.map((o) => {
    const r = (raw.previous ?? []).find((x) => x && String(x.id) === o.id);
    const ok = r?.status === 'resuelto' && typeof r.evidence === 'string' && r.evidence.trim().length > 0;
    return { id: o.id, status: ok ? ('resuelto' as const) : ('pendiente' as const), evidence: r?.evidence ? String(r.evidence) : 'El crítico no informó su estado: queda pendiente (sin verificar).' };
  });
  const stillBlocking = open.filter((o) => o.severity === 'blocking' && followUp.find((f) => f.id === o.id)?.status === 'pendiente');
  const blocking = [...findings.filter((f) => f.severity === 'blocking').map((f) => f.evidence), ...ctx.deterministic.filter((d) => d.severity === 'blocking').map((d) => d.text), ...stillBlocking.map((o) => `${o.id} sigue pendiente: ${o.problem}`)];
  if (missing.length) reasons.push(`El crítico no puntuó: ${missing.join(', ')} (cuentan 0).`);
  let verdict: Critique['verdict'];
  if (blocking.length) {
    verdict = 'bloqueado';
    reasons.push(`${blocking.length} error(es) bloqueante(s): no se aprueba aunque la puntuación sea ${total}.`);
  } else if (total < minScore) {
    verdict = 'corregir';
    reasons.push(`Puntuación ${total} < ${minScore}.`);
  } else {
    verdict = 'aprobado';
    reasons.push(`Puntuación ${total} ≥ ${minScore} y sin bloqueantes.`);
  }
  return {
    scores,
    total,
    findings,
    verdict,
    reasons,
    corrections: (raw.corrections ?? []).filter((c) => c && c.problem).map((c) => ({ scene: String(c.scene ?? ''), problem: String(c.problem), proposal: String(c.proposal ?? '') })).slice(0, 20),
    strengths: (raw.strengths ?? []).filter((x) => typeof x === 'string').slice(0, 8),
    summary: typeof raw.summary === 'string' ? raw.summary : '',
    ...(open.length ? { followUp } : {}),
    ...(discardedFixes.length ? { discardedFixes } : {}),
  };
}

/**
 * Todas las comprobaciones gratuitas de un guion: memoria y continuidad, retención por género,
 * revisión factual, repetición, director audiovisual (recursos que faltan) y compilación/validación.
 * Se ejecutan SIEMPRE antes de pagar una evaluación: si hay bloqueantes, el crítico no se llama.
 */
export function freeChecks(s: ScriptDef, opts: { openIssues?: OpenIssue[] } = {}): { findings: MemoryFinding[]; repetition: RepetitionReport[]; ctx: ReviewContext } {
  const ctx = buildCriticContext(s, opts);
  const findings: MemoryFinding[] = [...ctx.deterministic];
  const previous = loadScripts(s.series).filter((p) => p.id !== s.id && (p.number ?? 0) < (s.number ?? 1e9));
  findings.push(...avReview(s, { previous }).findings.filter((f) => f.severity !== 'minor'));
  const dir = path.join(ROOT, 'series', s.series);
  try {
    const series = readJson<SeriesDef>(path.join(dir, 'series.json'));
    for (const e of checkScriptEditorial(s)) findings.push({ severity: 'blocking', code: 'guion_invalido', text: e });
    const { episode } = compileScript(s, series);
    for (const i of validateEpisode(series, episode, null).issues.filter((x) => x.severity === 'error')) findings.push({ severity: 'blocking', code: 'validacion', text: `${i.where ? i.where + ': ' : ''}${i.message}` });
  } catch (e) {
    findings.push({ severity: 'blocking', code: 'compilacion', text: `El guion no compila: ${(e as Error).message}` });
  }
  return { findings, repetition: ctx.repetition, ctx };
}

/** Clave estable de un hallazgo automático (sin números de escena: el corrector puede renumerarlas). */
export const findingKey = (f: Pick<MemoryFinding, 'code' | 'text'>) => `${f.code}|${f.text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\bs\d+\b|\d+([.,]\d+)?/g, '#').replace(/[^a-z#]+/g, ' ').trim().slice(0, 70)}`;

export function listCritiques(series: string, scriptId: string): Critique[] {
  const dir = critiqueDir(series, scriptId);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => /^[0-9a-f]{16}\.json$/.test(f)) // las evaluaciones; revision.json es el historial del ciclo
    .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as Critique)
    .sort((a, b) => b.at.localeCompare(a.at));
}
export const latestCritique = (series: string, scriptId: string) => listCritiques(series, scriptId)[0] ?? null;

/**
 * La evaluación que corresponde al CONTENIDO actual del guion (p. ej. tras recuperar una versión),
 * no la más reciente. Evaluaciones antiguas sin huella: se buscan por la versión archivada con el
 * mismo contenido y la nota anotada en ella. Sin coincidencia: null («sin evaluar»).
 */
export function critiqueForContent(s: ScriptDef, versions: { file: string; at?: string; critique?: { total: number; verdict: string } }[] = []): Critique | null {
  const all = listCritiques(s.series, s.id);
  const h = contentHash(s);
  const exact = all.find((c) => c.contentHash === h);
  if (exact) return exact;
  for (const v of [...versions].reverse()) {
    if (!v.critique) continue;
    try {
      if (contentHash(readJson<ScriptDef>(path.resolve(ROOT, v.file))) !== h) continue;
    } catch {
      continue;
    }
    const m = all.filter((c) => !c.contentHash && Math.abs(c.total - v.critique!.total) < 0.05 && c.verdict === v.critique!.verdict);
    if (m.length) return m.sort((a, b) => Math.abs(Date.parse(a.at) - Date.parse(v.at ?? a.at)) - Math.abs(Date.parse(b.at) - Date.parse(v.at ?? b.at)))[0];
  }
  return null;
}

/** Para el corrector: observaciones del crítico convertidas en notas de reescritura. */
export function critiqueNotes(c: Critique): string {
  const f = [...c.findings].sort((a, b) => ['blocking', 'major', 'minor'].indexOf(a.severity) - ['blocking', 'major', 'minor'].indexOf(b.severity));
  return [
    `El crítico narrativo independiente puntuó ${c.total}/100 (mínimo ${c.minScore}): ${c.verdict}. ${c.summary}`,
    'Corrige TODO lo bloqueante y lo mayor sin romper lo que funciona; conserva el id, la serie y los recursos válidos.',
    ...f.map((x) => `- [${x.severity}] ${x.scenes.join(',') || 'general'}: ${x.evidence}${x.conflictsWith ? ` (choca con: ${x.conflictsWith})` : ''} → ${x.fix}`),
    ...c.deterministic.filter((d) => d.severity !== 'minor').map((d) => `- [${d.severity} · automático] ${d.text}`),
    ...c.corrections.map((x) => `- Propuesta ${x.scene}: ${x.problem} → ${x.proposal}`),
  ].join('\n');
}

export interface CritiqueRun { critique: Critique | null; skipped?: string; file?: string }

/**
 * Evalúa un guion. Si el crítico no puede gastar (desactivado o sin presupuesto), devuelve
 * `skipped` con el motivo y las comprobaciones deterministas (gratis) igualmente.
 */
export async function critiqueScript(scriptFile: string, opts: { production?: string; force?: boolean; log?: (m: string) => void; openIssues?: OpenIssue[] } = {}): Promise<CritiqueRun & { deterministic: MemoryFinding[]; repetition: RepetitionReport[] }> {
  const log = opts.log ?? (() => {});
  const s = readJson<ScriptDef>(path.resolve(ROOT, scriptFile));
  // Serie interactiva: no se paga la evaluación de un borrador anterior al voto real (ni sin resultado registrado).
  const audience = audienceBasisProblem(s.series, s.number ?? 1, s.audienceBasis);
  if (audience) throw new Error(audience);
  const cfg = loadAgentsConfig();
  const a = cfg.agents.critic;
  const ctx = buildCriticContext(s, { openIssues: opts.openIssues });
  const fixture = !!process.env.FACTORY_CRITIC_FIXTURE;
  const model = fixture ? 'fixture' : a.model;
  // La caché depende del guion y su contexto, no de la lista de seguimiento: el mismo guion no se vuelve a pagar.
  const hash = crypto.createHash('sha256').update(JSON.stringify({ v: RUBRIC_VERSION, model, min: cfg.review.minScore, system: SYSTEM, user: ctx.userBase })).digest('hex').slice(0, 16);
  const dir = critiqueDir(s.series, s.id);
  const file = path.join(dir, `${hash}.json`);
  if (!opts.force && fs.existsSync(file)) {
    const c = { ...(JSON.parse(fs.readFileSync(file, 'utf8')) as Critique), cached: true };
    log(`Crítico: evaluación en caché (${c.total}/100, ${c.verdict}); no se vuelve a pagar.`);
    return { critique: c, file: relp(file), deterministic: ctx.deterministic, repetition: ctx.repetition };
  }
  if (!fixture) {
    const why = canSpend('critic', cfg);
    if (why) return { critique: null, skipped: why, deterministic: ctx.deterministic, repetition: ctx.repetition };
    const prices = loadPrices();
    const est = usdFor(a.model, { input: estimateTokens(SYSTEM + ctx.user), output: Math.min(a.maxTokens, 6000), cacheRead: 0, cacheWrite: 0 }, prices);
    if (est > a.maxUsdPerCall) return { critique: null, skipped: `La evaluación costaría ~${est.toFixed(3)} USD, más que el tope por llamada del crítico (${a.maxUsdPerCall}).`, deterministic: ctx.deterministic, repetition: ctx.repetition };
  }
  log(`Crítico: evaluando ${s.id} con ${model} (${ctx.previousIncluded.length} episodio(s) anterior(es) completos)…`);
  let raw: RawCritique | null = null;
  let usd = 0;
  let lastErr = '';
  for (let attempt = 0; attempt < 2 && !raw; attempt++) {
    const r = await callClaude({ agent: 'critic', model: a.model, effort: a.effort, maxTokens: a.maxTokens, system: SYSTEM, messages: [{ role: 'user', content: ctx.user }, ...(attempt ? [{ role: 'assistant' as const, content: lastErr }, { role: 'user' as const, content: 'Tu respuesta no era un JSON válido. Devuelve SOLO el objeto JSON pedido.' }] : [])], attempt, episode: s.id, series: s.series, production: opts.production, kind: 'critique', item: `critique#${attempt + 1}` });
    usd += r.usd;
    try {
      raw = parseJsonObject<RawCritique>(r.text);
    } catch (e) {
      lastErr = r.text.slice(0, 2000);
      log(`Crítico: respuesta no válida (${(e as Error).message}).`);
    }
  }
  if (!raw) throw new Error('El crítico no devolvió una evaluación válida en 2 intentos.');
  const scored = scoreCritique(raw, ctx, cfg.review.minScore);
  const c: Critique = { rubricVersion: RUBRIC_VERSION, series: s.series, scriptId: s.id, script: scriptFile, contentHash: contentHash(s), hash, model, at: new Date().toISOString(), usd: Math.round(usd * 10000) / 10000, ...scored, deterministic: ctx.deterministic, repetition: ctx.repetition, minScore: cfg.review.minScore };
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(c, null, 2) + '\n');
  log(`Crítico: ${c.total}/100 → ${c.verdict} (${c.findings.length} hallazgo(s), ${c.usd.toFixed(4)} USD).`);
  return { critique: c, file: relp(file), deterministic: ctx.deterministic, repetition: ctx.repetition };
}
