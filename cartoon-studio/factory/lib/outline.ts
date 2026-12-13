/**
 * Estructura narrativa previa al guion (V1.0).
 *
 * Antes de escribir diálogos, planos, luces y sonidos, el guionista fija la LÓGICA de la historia en
 * una estructura compacta: premisa, conflicto, motivaciones, reglas del universo, acontecimientos en
 * orden con sus causas, pistas y revelaciones, qué sabe cada personaje y cuándo, consecuencias de la
 * decisión y una resolución causada por lo ocurrido.
 *
 * - `checkOutline`: comprobaciones gratuitas y deterministas (causas inexistentes o posteriores,
 *   revelaciones antes de su pista, personajes que saben algo antes de aprenderlo, resolución sin
 *   causas, votos inventados…). Se ejecutan antes de cualquier evaluación de pago.
 * - `critiqueOutline`: el MISMO crítico (agente, presupuesto y caché de `critic.ts`) evalúa la
 *   estructura con una rúbrica de lógica. Si falla, se corrige la estructura (barata) y no el guion
 *   audiovisual completo.
 * - `scriptFollowsOutline`: el guion audiovisual declara en cada escena qué acontecimientos cubre
 *   (`story: ["b1", "b2"]`) y se comprueba que los cubre todos y en orden.
 *
 * La estructura aprobada viaja dentro del guion (`ScriptDef.outline`): se archiva con cada versión,
 * se recupera con ella y el crítico final la recibe para distinguir misterios intencionales y pistas
 * deliberadas de contradicciones reales.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../pipeline/lib/project';
import { callClaude, canSpend, estimateTokens, loadAgentsConfig, loadPrices, parseJsonObject, usdFor } from './agents';
import { buildMemory, keyWords, memoryForPrompt, VOTE_CLAIM_RE, type MemoryFinding } from './memory';
import { isInteractiveSeries, interactiveChoiceProblems, audienceMemory } from './interactive';
import { isStandalone, modeForPrompt } from './narrative-mode';
import { genreForPrompt } from './genres';
import { episodeDirectives } from './director';
import { critiqueDir } from './critic';
import type { ScriptDef } from './script';
import { outlineResourceFindings, scriptShowsProps } from './object-checks';

// ---------------------------------------------------------------------------
// Tipos

export interface StoryOutline {
  /** Una frase: quién quiere qué y qué lo impide. */
  premise: string;
  conflict: string;
  characters: { id: string; motivation: string; fear?: string; isNew?: boolean }[];
  /** Reglas del universo. origin "serie" = ya establecida (biblia o memoria); "episodio" = la introduce este episodio. */
  rules: { id: string; text: string; origin?: 'serie' | 'episodio' }[];
  /** Acontecimientos en orden cronológico de la historia. causes: ids de acontecimientos ANTERIORES o de reglas. */
  beats: { id: string; event: string; who?: string[]; causes?: string[]; uses?: string[] }[];
  /** Pistas: dónde se siembran y qué revelación pagan. */
  clues: { id: string; text: string; plantedIn: string; paysOffIn?: string }[];
  /** Revelaciones: qué se descubre, en qué acontecimiento y con qué pistas. */
  reveals: { id: string; text: string; at: string; clues: string[] }[];
  /** Qué aprende cada personaje (o el espectador: who = "espectador") y en qué acontecimiento. */
  knowledge: { id: string; who: string; learns: string; at: string }[];
  /** Preguntas que quedan abiertas A PROPÓSITO (no son errores). */
  openMysteries?: { id: string; question: string; why: string }[];
  decision?: { question: string; options: { key: string; label: string; consequence: string }[] };
  resolution: { text: string; causes: string[] };
  /**
   * Objetos físicos que la historia necesita VER (una señal, una comanda, un pañuelo…), cada uno con
   * el objeto del catálogo que lo muestra. Se comprueba gratis antes de escribir el guion audiovisual:
   * si falta, se crea el objeto primero; nunca se sustituye por un rótulo que lo describa.
   */
  props?: { id: string; what: string; object?: string; beats?: string[] }[];
}

const BLOCK = 'blocking' as const;
const MAJOR = 'major' as const;

// ---------------------------------------------------------------------------
// Comprobaciones gratuitas

/** Ids de reglas ya establecidas en la serie (memoria) que la estructura puede citar como causa. */
function seriesRuleIds(series: string): Set<string> {
  try {
    // Antología / independiente: las reglas de otros episodios no existen en esta historia.
    if (isStandalone(series)) return new Set<string>();
    return new Set(buildMemory(series).rules.filter((r) => r.status !== 'discarded').map((r) => r.id));
  } catch {
    return new Set();
  }
}

function overlap(a: string, b: string): number {
  const x = keyWords(a);
  const y = keyWords(b);
  if (!x.size || !y.size) return 0;
  let n = 0;
  for (const w of x) if (y.has(w)) n++;
  return n / Math.min(x.size, y.size);
}

/**
 * Lógica de la estructura, sin gastar. Bloqueantes = contradicciones causales reales (lo que no puede
 * ocurrir en el orden contado). Importantes = debilidades que el crítico debe mirar.
 */
export function checkOutline(o: StoryOutline, opts: { series?: string; previousDecisionHasVotes?: boolean | null } = {}): MemoryFinding[] {
  const out: MemoryFinding[] = [];
  const f = (severity: MemoryFinding['severity'], code: string, text: string, scenes?: string[]) => out.push({ severity, code, text, ...(scenes ? { scenes } : {}) });
  if (!o || typeof o !== 'object') return [{ severity: BLOCK, code: 'estructura_invalida', text: 'No hay estructura narrativa.' }];
  for (const k of ['premise', 'conflict'] as const) if (!String(o[k] ?? '').trim()) f(BLOCK, 'estructura_incompleta', `Falta «${k}» en la estructura.`);
  const beats = Array.isArray(o.beats) ? o.beats : [];
  if (beats.length < 3) f(BLOCK, 'estructura_incompleta', 'La estructura necesita al menos 3 acontecimientos en orden.');
  const idx = new Map<string, number>();
  beats.forEach((b, i) => {
    if (idx.has(b.id)) f(BLOCK, 'id_duplicado', `El acontecimiento ${b.id} está repetido.`);
    idx.set(b.id, i);
  });
  const rules = new Set((o.rules ?? []).map((r) => r.id));
  const known = new Set([...rules, ...(opts.series ? seriesRuleIds(opts.series) : [])]);
  const chars = new Set((o.characters ?? []).map((c) => c.id));

  // Causa y efecto
  for (const [i, b] of beats.entries()) {
    for (const c of b.causes ?? []) {
      if (idx.has(c)) {
        if (idx.get(c)! >= i) f(BLOCK, 'causa_posterior', `${b.id} («${b.event}») tiene como causa ${c}, que ocurre ${idx.get(c) === i ? 'en el mismo momento' : 'después'}: el efecto no puede ir antes que su causa.`, [b.id]);
      } else if (!known.has(c)) f(BLOCK, 'causa_inexistente', `${b.id} cita la causa «${c}», que no es ningún acontecimiento ni regla.`, [b.id]);
    }
    if (i > 0 && !(b.causes ?? []).length) f(MAJOR, 'sin_causa', `${b.id} («${b.event}») no dice qué lo provoca: ¿qué acontecimiento o regla lo causa?`, [b.id]);
    for (const w of b.who ?? []) if (w !== 'espectador' && !chars.has(w)) f(MAJOR, 'personaje_sin_motivacion', `${w} actúa en ${b.id} pero no tiene motivación en "characters".`, [b.id]);
  }

  // Pistas y revelaciones
  const clueById = new Map((o.clues ?? []).map((c) => [c.id, c]));
  for (const c of o.clues ?? []) {
    if (!idx.has(c.plantedIn)) f(BLOCK, 'pista_sin_siembra', `La pista ${c.id} se siembra en «${c.plantedIn}», que no existe.`);
    if (c.paysOffIn && idx.has(c.paysOffIn) && idx.has(c.plantedIn) && idx.get(c.paysOffIn)! <= idx.get(c.plantedIn)!) f(BLOCK, 'revelacion_antes_de_pista', `La pista ${c.id} se paga en ${c.paysOffIn}, antes o a la vez que se siembra (${c.plantedIn}).`);
  }
  for (const r of o.reveals ?? []) {
    if (!idx.has(r.at)) {
      f(BLOCK, 'revelacion_sin_momento', `La revelación ${r.id} ocurre en «${r.at}», que no existe.`);
      continue;
    }
    const before = (r.clues ?? []).filter((id) => clueById.has(id) && idx.has(clueById.get(id)!.plantedIn) && idx.get(clueById.get(id)!.plantedIn)! < idx.get(r.at)!);
    for (const id of r.clues ?? []) {
      const c = clueById.get(id);
      if (!c) f(BLOCK, 'pista_inexistente', `La revelación ${r.id} se apoya en la pista «${id}», que no existe.`);
      else if (idx.has(c.plantedIn) && idx.get(c.plantedIn)! >= idx.get(r.at)!) f(BLOCK, 'revelacion_antes_de_pista', `La revelación ${r.id} (${r.at}) llega antes de sembrar su pista ${id} (${c.plantedIn}).`, [r.at]);
    }
    if (!before.length) f(MAJOR, 'revelacion_sin_pistas', `La revelación ${r.id} («${r.text}») no tiene ninguna pista sembrada antes.`, [r.at]);
  }

  // Conocimiento: nadie usa lo que todavía no sabe.
  const learned = new Map((o.knowledge ?? []).map((k) => [k.id, k]));
  for (const k of o.knowledge ?? []) if (!idx.has(k.at)) f(BLOCK, 'conocimiento_sin_momento', `${k.who} aprende «${k.learns}» en «${k.at}», que no existe.`);
  for (const [i, b] of beats.entries())
    for (const u of b.uses ?? []) {
      const k = learned.get(u);
      if (!k) f(BLOCK, 'conocimiento_inexistente', `${b.id} usa el conocimiento «${u}», que nadie aprende en la estructura.`, [b.id]);
      else if (idx.has(k.at) && idx.get(k.at)! > i) f(BLOCK, 'conocimiento_imposible', `En ${b.id} se actúa sabiendo «${k.learns}», pero ${k.who} no lo aprende hasta ${k.at}.`, [b.id]);
      else if (k.who !== 'espectador' && b.who?.length && !b.who.includes(k.who)) f(MAJOR, 'conocimiento_ajeno', `En ${b.id} actúan ${b.who.join(', ')} usando «${k.learns}», que solo sabe ${k.who}.`, [b.id]);
    }

  // Reglas nuevas: justificadas por la historia, no para tapar huecos.
  for (const r of (o.rules ?? []).filter((x) => x.origin === 'episodio'))
    if (!beats.some((b) => (b.causes ?? []).includes(r.id))) f(MAJOR, 'regla_sin_uso', `La regla nueva ${r.id} («${r.text}») no causa ningún acontecimiento: sobra o es un parche.`);

  // Resolución
  const rc = o.resolution?.causes ?? [];
  if (!String(o.resolution?.text ?? '').trim()) f(BLOCK, 'estructura_incompleta', 'Falta la resolución.');
  else if (!rc.length) f(MAJOR, 'resolucion_sin_causa', 'La resolución no dice qué acontecimientos la provocan (riesgo de deus ex machina).');
  for (const c of rc) if (!idx.has(c) && !known.has(c)) f(BLOCK, 'causa_inexistente', `La resolución cita «${c}», que no existe.`);

  // Decisión
  const opts2 = o.decision?.options ?? [];
  if (opts.series && isInteractiveSeries(opts.series)) for (const e of interactiveChoiceProblems(opts2)) f(BLOCK, 'decision_interactiva_invalida', e);
  if (o.decision) {
    if (opts2.length < 2) f(BLOCK, 'decision_incompleta', 'La decisión necesita dos opciones.');
    for (const op of opts2) if (keyWords(op.consequence ?? '').size < 2) f(MAJOR, 'decision_sin_consecuencias', `La opción ${op.key} no dice qué cambia de verdad en la historia.`);
    if (opts2.length >= 2 && overlap(opts2[0].consequence ?? '', opts2[1].consequence ?? '') >= 0.6) f(opts.series && isInteractiveSeries(opts.series) ? BLOCK : MAJOR, 'consecuencias_equivalentes', 'Las dos opciones llevan a consecuencias casi iguales: no es una decisión real.');
  }

  // Recursos: los objetos físicos que la historia necesita existen antes de escribir el guion audiovisual.
  if (opts.series) out.push(...outlineResourceFindings(o, opts.series));
  for (const p of o.props ?? []) for (const b of p.beats ?? []) if (!idx.has(b)) f(MAJOR, 'objeto_sin_momento', `El objeto ${p.id} («${p.what}») aparece en «${b}», que no existe.`);

  // Votos que no se contaron
  if (opts.previousDecisionHasVotes === false) {
    const text = [o.premise, o.conflict, ...beats.map((b) => b.event), o.resolution?.text ?? ''].join(' ');
    if (VOTE_CLAIM_RE.test(text)) f(BLOCK, 'voto_inventado', 'La estructura habla de votos del público que no se contaron (no hay recuento registrado).');
  }
  return out;
}

/** El guion audiovisual cubre todos los acontecimientos de la estructura, en orden, sin inventar otros. */
export function scriptFollowsOutline(s: ScriptDef): MemoryFinding[] {
  const o = s.outline;
  if (!o) return [];
  const out: MemoryFinding[] = [];
  const order = new Map(o.beats.map((b, i) => [b.id, i]));
  const covered = new Set<string>();
  let last = -1;
  for (const sc of s.scenes) {
    const ids = sc.story ?? [];
    for (const id of ids) {
      if (!order.has(id)) {
        out.push({ severity: BLOCK, code: 'estructura_no_respetada', text: `La escena ${sc.id} cubre «${id}», que no está en la estructura aprobada.`, scenes: [sc.id] });
        continue;
      }
      if (order.get(id)! < last) out.push({ severity: BLOCK, code: 'orden_alterado', text: `La escena ${sc.id} cuenta ${id} después de un acontecimiento posterior: altera el orden causal aprobado.`, scenes: [sc.id] });
      last = Math.max(last, order.get(id)!);
      covered.add(id);
    }
  }
  const missing = o.beats.filter((b) => !covered.has(b.id));
  if (missing.length) out.push({ severity: BLOCK, code: 'estructura_no_respetada', text: `El guion no cuenta ${missing.map((b) => `${b.id} («${b.event}»)`).join(', ')}: cada acontecimiento aprobado debe estar en alguna escena ("story").` });
  out.push(...scriptShowsProps(s));
  if (o.decision && s.decision) {
    const keys = new Set(o.decision.options.map((x) => x.key));
    if (s.decision.options.some((x) => !keys.has(x.key))) out.push({ severity: BLOCK, code: 'decision_distinta', text: 'Las opciones de la decisión no coinciden con las de la estructura aprobada.' });
  }
  return out;
}

/** Reglas que una estructura corregida añade respecto de la anterior (el corrector no debe inventar reglas). */
export function newRules(before: StoryOutline | undefined, after: StoryOutline | undefined): StoryOutline['rules'] {
  if (!after) return [];
  const prev = before?.rules ?? [];
  return (after.rules ?? []).filter((r) => !prev.some((p) => p.id === r.id || overlap(p.text, r.text) >= 0.6));
}

/** Texto compacto de la estructura (para el crítico y el panel). */
export function outlineForReview(o: StoryOutline): string {
  const out: string[] = [];
  out.push(`Premisa: ${o.premise}`, `Conflicto: ${o.conflict}`);
  out.push('Personajes: ' + (o.characters ?? []).map((c) => `${c.id} (quiere: ${c.motivation}${c.fear ? `; teme: ${c.fear}` : ''})`).join(' · '));
  if (o.rules?.length) out.push('Reglas: ' + o.rules.map((r) => `${r.id} ${r.text}${r.origin === 'episodio' ? ' [nueva]' : ''}`).join(' · '));
  out.push('Acontecimientos (orden de la historia):');
  for (const b of o.beats ?? []) out.push(`- ${b.id}: ${b.event}${b.who?.length ? ` [${b.who.join(', ')}]` : ''}${b.causes?.length ? ` ← por ${b.causes.join(', ')}` : ''}${b.uses?.length ? ` (usa lo que sabe: ${b.uses.join(', ')})` : ''}`);
  if (o.clues?.length) out.push('Pistas: ' + o.clues.map((c) => `${c.id} «${c.text}» en ${c.plantedIn}${c.paysOffIn ? ` → paga en ${c.paysOffIn}` : ''}`).join(' · '));
  if (o.reveals?.length) out.push('Revelaciones: ' + o.reveals.map((r) => `${r.id} «${r.text}» en ${r.at} (pistas: ${r.clues.join(', ') || 'ninguna'})`).join(' · '));
  if (o.knowledge?.length) out.push('Conocimiento: ' + o.knowledge.map((k) => `${k.id}: ${k.who} sabe «${k.learns}» desde ${k.at}`).join(' · '));
  if (o.openMysteries?.length) out.push('Misterios abiertos A PROPÓSITO: ' + o.openMysteries.map((m) => `${m.id} ${m.question} (${m.why})`).join(' · '));
  if (o.props?.length) out.push('Objetos que deben verse: ' + o.props.map((p) => `${p.id} ${p.what}${p.object ? ` [${p.object}]` : ' [SIN RECURSO]'}${p.beats?.length ? ` en ${p.beats.join(', ')}` : ''}`).join(' · '));
  if (o.decision) out.push(`Decisión: ${o.decision.question} — ${o.decision.options.map((x) => `${x.key}: ${x.label} → ${x.consequence}`).join(' / ')}`);
  out.push(`Resolución: ${o.resolution?.text} ← por ${(o.resolution?.causes ?? []).join(', ') || '—'}`);
  return out.join('\n');
}

/** Normaliza lo que devuelve el modelo (listas ausentes, tipos). */
export function normalizeOutline(raw: unknown): StoryOutline {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<StoryOutline>;
  const arr = <T>(x: T[] | undefined) => (Array.isArray(x) ? x : []);
  const ids = (x: unknown) => (Array.isArray(x) ? x.map(String) : []);
  return {
    premise: String(r.premise ?? ''),
    conflict: String(r.conflict ?? ''),
    characters: arr(r.characters).map((c) => ({ id: String(c.id), motivation: String(c.motivation ?? ''), ...(c.fear ? { fear: String(c.fear) } : {}), ...(c.isNew ? { isNew: true } : {}) })),
    rules: arr(r.rules).map((x) => ({ id: String(x.id), text: String(x.text ?? ''), origin: x.origin === 'episodio' ? 'episodio' : 'serie' })),
    beats: arr(r.beats).map((b) => ({ id: String(b.id), event: String(b.event ?? ''), who: ids(b.who), causes: ids(b.causes), uses: ids(b.uses) })),
    clues: arr(r.clues).map((c) => ({ id: String(c.id), text: String(c.text ?? ''), plantedIn: String(c.plantedIn ?? ''), ...(c.paysOffIn ? { paysOffIn: String(c.paysOffIn) } : {}) })),
    reveals: arr(r.reveals).map((x) => ({ id: String(x.id), text: String(x.text ?? ''), at: String(x.at ?? ''), clues: ids(x.clues) })),
    knowledge: arr(r.knowledge).map((k) => ({ id: String(k.id), who: String(k.who ?? ''), learns: String(k.learns ?? ''), at: String(k.at ?? '') })),
    ...(Array.isArray(r.openMysteries) ? { openMysteries: r.openMysteries.map((m) => ({ id: String(m.id), question: String(m.question ?? ''), why: String(m.why ?? '') })) } : {}),
    ...(r.decision && Array.isArray(r.decision.options) ? { decision: { question: String(r.decision.question ?? ''), options: r.decision.options.map((x) => ({ key: String(x.key), label: String(x.label ?? ''), consequence: String(x.consequence ?? '') })) } } : {}),
    resolution: { text: String(r.resolution?.text ?? ''), causes: ids(r.resolution?.causes) },
    ...(Array.isArray(r.props) && r.props.length ? { props: r.props.map((p) => ({ id: String(p.id), what: String(p.what ?? ''), ...(p.object ? { object: String(p.object) } : {}), ...(Array.isArray(p.beats) ? { beats: ids(p.beats) } : {}) })) } : {}),
  };
}

// ---------------------------------------------------------------------------
// Evaluación por el crítico (mismo agente, presupuesto y caché)

export const STRUCTURE_RUBRIC = [
  { key: 'logica', label: 'Lógica y causalidad', max: 35 },
  { key: 'continuidad', label: 'Continuidad con la serie', max: 20 },
  { key: 'pistas', label: 'Pistas, revelaciones y conocimiento', max: 15 },
  { key: 'psicologia', label: 'Motivaciones de los personajes', max: 10 },
  { key: 'originalidad', label: 'Originalidad', max: 10 },
  { key: 'decision', label: 'Decisión y consecuencias', max: 10 },
] as const;

export const STRUCTURE_SYSTEM = `Eres el CRÍTICO NARRATIVO independiente de Cartoon Studio. Ahora evalúas solo la ESTRUCTURA de un episodio (su lógica), antes de que exista el guion con diálogos, planos y sonidos. No evalúes estilo, diálogos ni ritmo de montaje: no existen todavía.

Rúbrica (no excedas el máximo):
${STRUCTURE_RUBRIC.map((r) => `- ${r.key} (${r.label}): máx. ${r.max}`).join('\n')}

Clasifica cada hallazgo con "kind":
- contradiccion: algo que no puede ocurrir tal como se cuenta (efecto antes de su causa, un personaje que sabe lo que aún no aprendió, choque con un hecho canon o con una regla). Solo esto puede ser "blocking".
- debilidad: lógica floja, motivación poco creíble, revelación con pistas insuficientes ("major" o "minor").
- misterio_intencional / pista_deliberada: lo que la estructura deja abierto o siembra A PROPÓSITO ("openMysteries", pistas que pagan después). NO es un error: menciónalo solo si quieres reforzarlo, con severidad "minor".
- preferencia: gusto personal o alternativa igual de válida. Siempre "minor" y sin restar puntos.

Reglas:
- Cada evidencia cita ids (b3, p1, k2) y texto concreto.
- No propongas soluciones que añadan reglas sobrenaturales nuevas, poderes o explicaciones que la biblia o la memoria no sostienen. Si tu propuesta necesita una regla nueva, márcala con "newRule": true.
- Prefiere corregir la causa (un acontecimiento, una pista sembrada antes, una motivación) antes que añadir frases.
- Si no hay votos registrados de la decisión anterior, la estructura no puede darla por resuelta.

Responde SOLO con JSON:
{"scores": {"<criterio>": {"score": n, "evidence": ["..."]}}, "findings": [{"severity": "blocking|major|minor", "kind": "contradiccion|debilidad|misterio_intencional|pista_deliberada|preferencia", "type": "causalidad|conocimiento|pistas|motivacion|continuidad|decision|otro", "scenes": ["b3"], "evidence": "...", "fix": "...", "newRule": false}], "strengths": ["..."], "summary": "2–3 frases"}`;

export interface StructureCritique {
  hash: string;
  model: string;
  at: string;
  usd: number;
  cached?: boolean;
  total: number;
  minScore: number;
  scores: Record<string, { score: number; max: number; evidence: string[] }>;
  findings: { severity: 'blocking' | 'major' | 'minor'; kind: string; type: string; scenes: string[]; evidence: string; fix: string }[];
  /** Propuestas descartadas por introducir reglas nuevas injustificadas. */
  discardedFixes: string[];
  deterministic: MemoryFinding[];
  strengths: string[];
  summary: string;
  verdict: 'aprobado' | 'corregir' | 'bloqueado';
  reasons: string[];
}

/** Normaliza la clasificación del crítico: solo una contradicción real puede bloquear; las preferencias no pesan. */
export function classifyFindings<T extends { severity?: string; kind?: string; fix?: string; newRule?: boolean }>(raw: T[]): { kept: (T & { severity: 'blocking' | 'major' | 'minor'; kind: string })[]; discardedFixes: string[] } {
  const kept: (T & { severity: 'blocking' | 'major' | 'minor'; kind: string })[] = [];
  const discardedFixes: string[] = [];
  for (const f of raw) {
    if (!f) continue;
    // Sin clasificación (respuestas antiguas): un bloqueante se trata como contradicción; lo demás, como debilidad.
    const kind = ['contradiccion', 'debilidad', 'misterio_intencional', 'pista_deliberada', 'preferencia'].includes(String(f.kind)) ? String(f.kind) : f.severity === 'blocking' ? 'contradiccion' : 'debilidad';
    let severity: 'blocking' | 'major' | 'minor' = f.severity === 'blocking' || f.severity === 'major' ? f.severity : 'minor';
    if (severity === 'blocking' && kind !== 'contradiccion') severity = 'major';
    if (kind === 'preferencia' || kind === 'misterio_intencional' || kind === 'pista_deliberada') severity = 'minor';
    let fix = f.fix;
    if (f.newRule === true && fix) {
      discardedFixes.push(String(fix));
      fix = 'Propuesta descartada: introducía una regla nueva del universo. Corrige la causa con los elementos que ya existen.';
    }
    kept.push({ ...f, kind, severity, fix });
  }
  return { kept, discardedFixes };
}

export function structureContext(o: StoryOutline, series: string, number: number): { user: string; deterministic: MemoryFinding[] } {
  const dir = path.join(ROOT, 'series', series);
  const bible = fs.existsSync(path.join(dir, 'biblia.md')) ? fs.readFileSync(path.join(dir, 'biblia.md'), 'utf8') : '(sin biblia)';
  const mem = audienceMemory(series, number);
  const last = mem.decisions.filter((d) => d.episode !== `${series}-ep${String(number).padStart(2, '0')}`).slice(-1)[0];
  const deterministic = checkOutline(o, { series, previousDecisionHasVotes: last ? !!last.outcome && last.outcome.source === 'publico' : null });
  const user = [
    `## SERIE ${series}\n### Biblia\n${bible}`,
    modeForPrompt(series),
    genreForPrompt(series),
    episodeDirectives(series, number).text,
    isStandalone(series) ? '' : memoryForPrompt(mem, { includeDraft: !isInteractiveSeries(series) }),
    `## COMPROBACIONES AUTOMÁTICAS DE LA ESTRUCTURA\n${deterministic.map((d) => `- [${d.severity}] ${d.code}: ${d.text}`).join('\n') || '- ninguna'}`,
    `## ESTRUCTURA DEL EPISODIO ${number}\n${outlineForReview(o)}`,
  ].filter(Boolean);
  return { user: user.join('\n\n'), deterministic };
}

/**
 * Evalúa la estructura con el crítico (mismo agente, presupuesto compartido y caché en data/criticas/).
 * Sin crítico disponible devuelve `skipped`: la estructura sigue solo con las comprobaciones gratuitas.
 */
export async function critiqueOutline(o: StoryOutline, series: string, number: number, opts: { production?: string; log?: (m: string) => void } = {}): Promise<{ critique: StructureCritique | null; skipped?: string; deterministic: MemoryFinding[] }> {
  const log = opts.log ?? (() => {});
  const cfg = loadAgentsConfig();
  const a = cfg.agents.critic;
  const minScore = cfg.review.structureMinScore ?? 80;
  const { user, deterministic } = structureContext(o, series, number);
  const fixture = !!process.env.FACTORY_CRITIC_FIXTURE;
  const model = fixture ? 'fixture' : a.model;
  const episode = `${series}-ep${String(number).padStart(2, '0')}`;
  const hash = crypto.createHash('sha256').update(JSON.stringify({ kind: 'estructura', model, min: minScore, system: STRUCTURE_SYSTEM, user })).digest('hex').slice(0, 16);
  const dir = critiqueDir(series, episode);
  const file = path.join(dir, `estructura-${hash}.json`);
  if (fs.existsSync(file)) {
    const c = { ...(JSON.parse(fs.readFileSync(file, 'utf8')) as StructureCritique), cached: true };
    log(`Crítico (estructura): en caché (${c.total}/100, ${c.verdict}); no se vuelve a pagar.`);
    return { critique: c, deterministic };
  }
  if (!fixture) {
    const why = canSpend('critic', cfg);
    if (why) return { critique: null, skipped: why, deterministic };
    const est = usdFor(a.model, { input: estimateTokens(STRUCTURE_SYSTEM + user), output: Math.min(a.maxTokens, 3000), cacheRead: 0, cacheWrite: 0 }, loadPrices());
    if (est > a.maxUsdPerCall) return { critique: null, skipped: `La evaluación de la estructura costaría ~${est.toFixed(3)} USD, más que el tope por llamada del crítico (${a.maxUsdPerCall}).`, deterministic };
  }
  log(`Crítico (estructura): evaluando ${episode} con ${model}…`);
  type Raw = { scores?: Record<string, { score?: number; evidence?: string[] }>; findings?: { severity?: string; kind?: string; type?: string; scenes?: string[]; evidence?: string; fix?: string; newRule?: boolean }[]; strengths?: string[]; summary?: string };
  let raw: Raw | null = null;
  let usd = 0;
  let lastText = '';
  for (let attempt = 0; attempt < 2 && !raw; attempt++) {
    const messages = attempt ? [{ role: 'user' as const, content: user }, { role: 'assistant' as const, content: lastText.slice(0, 2000) }, { role: 'user' as const, content: 'Tu respuesta no era un JSON válido. Devuelve SOLO el objeto JSON pedido.' }] : [{ role: 'user' as const, content: user }];
    const r = await callClaude({ agent: 'critic', model: a.model, effort: a.effort, maxTokens: Math.min(a.maxTokens, 8000), system: STRUCTURE_SYSTEM, messages, attempt, episode, series, production: opts.production, kind: 'critique', item: `structure-critique#${attempt + 1}` });
    usd += r.usd;
    lastText = r.text;
    try {
      raw = parseJsonObject<Raw>(r.text);
    } catch (e) {
      log(`Crítico (estructura): respuesta no válida (${(e as Error).message}).`);
    }
  }
  if (!raw) throw new Error('El crítico no devolvió una evaluación válida de la estructura.');
  const scores: StructureCritique['scores'] = {};
  for (const r of STRUCTURE_RUBRIC) {
    const v = raw.scores?.[r.key];
    const n = Number(v?.score);
    scores[r.key] = { score: Number.isFinite(n) ? Math.max(0, Math.min(r.max, Math.round(n * 10) / 10)) : 0, max: r.max, evidence: Array.isArray(v?.evidence) ? v!.evidence!.map(String).slice(0, 5) : [] };
  }
  const total = Math.round(Object.values(scores).reduce((s, x) => s + x.score, 0) * 10) / 10;
  const { kept, discardedFixes } = classifyFindings((raw.findings ?? []).filter((x) => x && typeof x.evidence === 'string'));
  const findings = kept.map((x) => ({ severity: x.severity, kind: x.kind, type: String(x.type ?? 'otro'), scenes: Array.isArray(x.scenes) ? x.scenes.map(String) : [], evidence: String(x.evidence), fix: String(x.fix ?? '') }));
  const blocking = [...findings.filter((x) => x.severity === 'blocking').map((x) => x.evidence), ...deterministic.filter((d) => d.severity === 'blocking').map((d) => d.text)];
  const verdict: StructureCritique['verdict'] = blocking.length ? 'bloqueado' : total < minScore ? 'corregir' : 'aprobado';
  const reasons = [blocking.length ? `${blocking.length} contradicción(es) bloqueante(s).` : total < minScore ? `Estructura ${total} < ${minScore}.` : `Estructura ${total} ≥ ${minScore} y sin contradicciones.`];
  const c: StructureCritique = { hash, model, at: new Date().toISOString(), usd: Math.round(usd * 10000) / 10000, total, minScore, scores, findings, discardedFixes, deterministic, strengths: (raw.strengths ?? []).map(String).slice(0, 6), summary: String(raw.summary ?? ''), verdict, reasons };
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(c, null, 2) + '\n');
  log(`Crítico (estructura): ${c.total}/100 → ${c.verdict} (${c.usd.toFixed(4)} USD).`);
  return { critique: c, deterministic };
}

/** Evaluaciones de estructura guardadas de un episodio (más recientes primero). */
export function listStructureCritiques(series: string, episodeId: string): StructureCritique[] {
  const dir = critiqueDir(series, episodeId);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => /^estructura-[0-9a-f]{16}\.json$/.test(f))
    .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as StructureCritique)
    .sort((a, b) => b.at.localeCompare(a.at));
}

/** Notas para rehacer la estructura con lo que dijeron las comprobaciones y el crítico. */
export function structureNotes(det: MemoryFinding[], c: StructureCritique | null): string {
  const lines = [
    'CORRIGE LA CAUSA, no la frase: cambia acontecimientos, el orden, cuándo se siembra una pista, qué sabe cada personaje o una motivación. No añadas reglas sobrenaturales nuevas para tapar un hueco.',
    ...det.filter((d) => d.severity !== 'minor').map((d) => `- [${d.severity} · automático] ${d.code}: ${d.text}`),
  ];
  if (c) {
    lines.unshift(`El crítico puntuó la estructura ${c.total}/100 (mínimo ${c.minScore}): ${c.verdict}. ${c.summary}`);
    for (const f of c.findings.filter((x) => x.severity !== 'minor' || x.kind === 'contradiccion')) lines.push(`- [${f.severity} · ${f.kind}] ${f.scenes.join(',') || 'general'}: ${f.evidence} → ${f.fix}`);
    if (c.strengths.length) lines.push(`Conserva: ${c.strengths.join(' · ')}`);
  }
  return lines.join('\n');
}
