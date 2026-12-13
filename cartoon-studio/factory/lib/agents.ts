/**
 * Agentes de pago de la fábrica (API de Claude) y su presupuesto.
 *
 *   writer     guionista (config/writer.json: modelo y límites propios, como antes)
 *   director   director creativo: temporadas, misterios, qué aporta cada episodio
 *   critic     crítico narrativo independiente (evalúa sobre 100 puntos)
 *   corrector  reescritura con las observaciones del crítico
 *
 * config/agents.json: modelo, esfuerzo y tope por llamada de cada agente nuevo, y un presupuesto
 * COMPARTIDO (día y mes, USD) que cubre director + crítico + corrector y que también descuenta lo
 * que gastó el guionista. Por defecto todo en 0 y los agentes nuevos desactivados: no gastan hasta
 * que una persona lo autoriza (panel: nombre + «AUTORIZO GASTO»).
 *
 * Todas las llamadas pasan por `callClaude`: registra tokens reales y USD en data/ledger.jsonl con
 * el agente, la serie y el episodio. FACTORY_OFFLINE=1 bloquea la red. FACTORY_<AGENTE>_FIXTURE
 * (archivo JSON con un array de respuestas) sustituye la API en pruebas.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../pipeline/lib/project';
import { appendLedger, readLedger, type LedgerEntry } from '../../pipeline/lib/ledger';
import { readJson } from './validate';
import { requireActiveSeries } from '../../pipeline/lib/series-archive';

export const AGENTS = ['writer', 'director', 'critic', 'corrector'] as const;
export type AgentId = (typeof AGENTS)[number];
export const PAID_AGENTS = ['director', 'critic', 'corrector'] as const;
export type PaidAgentId = (typeof PAID_AGENTS)[number];

export const AGENT_LABELS: Record<AgentId, string> = {
  writer: 'Guionista',
  director: 'Director creativo',
  critic: 'Crítico narrativo',
  corrector: 'Correcciones',
};

export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';
export interface AgentConfig {
  enabled: boolean;
  model: string;
  effort: Effort;
  maxTokens: number;
  /** Tope de una llamada (USD): si el contexto es demasiado grande, no se llama. */
  maxUsdPerCall: number;
  /**
   * Solo correcciones: modelo para correcciones complejas (contradicciones bloqueantes o de lógica).
   * Sin valor = el mismo `model`. La fábrica no lo cambia sola: lo elige una persona.
   */
  modelComplex?: string;
}
export interface AgentsConfig {
  agents: Record<PaidAgentId, AgentConfig>;
  shared: { maxUsdPerDay: number; maxUsdPerMonth: number; setBy?: string | null };
  review: {
    /** Puntuación mínima del crítico (sobre 100). */
    minScore: number;
    /** Ciclos máximos crítico → corrector antes de pedir intervención humana. */
    maxCorrectionCycles: number;
    /** Puntuación mínima de la ESTRUCTURA narrativa antes de escribir el guion audiovisual (80 por defecto). La final sigue en minScore. */
    structureMinScore?: number;
    /** Correcciones máximas de la estructura antes de pedir intervención humana (1 por defecto). */
    maxStructureCycles?: number;
  };
}

const DEFAULT_AGENT = (model = 'claude-sonnet-5-5'): AgentConfig => ({ enabled: false, model, effort: 'medium', maxTokens: 16000, maxUsdPerCall: 0.5 });
export const DEFAULT_AGENTS: AgentsConfig = {
  agents: { director: DEFAULT_AGENT(), critic: DEFAULT_AGENT(), corrector: { ...DEFAULT_AGENT(), maxTokens: 32000, maxUsdPerCall: 1.5 } },
  shared: { maxUsdPerDay: 0, maxUsdPerMonth: 0, setBy: null },
  review: { minScore: 85, maxCorrectionCycles: 2 },
};

export const agentsFile = () => path.join(ROOT, 'config', 'agents.json');

/** Lee config/agents.json completando lo que falte con los valores seguros (todo apagado). */
export function loadAgentsConfig(): AgentsConfig {
  const f = agentsFile();
  const raw = fs.existsSync(f) ? readJson<Partial<AgentsConfig>>(f) : {};
  const agents = {} as AgentsConfig['agents'];
  for (const a of PAID_AGENTS) agents[a] = { ...DEFAULT_AGENTS.agents[a], ...(raw.agents?.[a] ?? {}) };
  return {
    agents,
    shared: { ...DEFAULT_AGENTS.shared, ...(raw.shared ?? {}) },
    review: { ...DEFAULT_AGENTS.review, ...(raw.review ?? {}) },
  };
}

export function checkAgentsConfig(c: AgentsConfig, prices: Record<string, unknown>): string[] {
  const e: string[] = [];
  for (const a of PAID_AGENTS) {
    const x = c.agents[a];
    if (!prices[x.model] || x.model.startsWith('_')) e.push(`${a}: modelo sin tarifa en config/writer.json (${x.model}).`);
    if (!['low', 'medium', 'high', 'xhigh', 'max'].includes(x.effort)) e.push(`${a}: esfuerzo inválido.`);
    if (!(x.maxUsdPerCall > 0 && x.maxUsdPerCall <= 10)) e.push(`${a}: maxUsdPerCall debe estar entre 0 y 10 USD.`);
    if (!(x.maxTokens >= 1000 && x.maxTokens <= 64000)) e.push(`${a}: maxTokens entre 1000 y 64000.`);
  }
  if (!(c.shared.maxUsdPerDay >= 0 && c.shared.maxUsdPerDay <= 100)) e.push('Presupuesto diario compartido entre 0 y 100 USD.');
  if (!(c.shared.maxUsdPerMonth >= 0 && c.shared.maxUsdPerMonth <= 1000)) e.push('Presupuesto mensual compartido entre 0 y 1000 USD.');
  if (c.shared.maxUsdPerMonth > 0 && c.shared.maxUsdPerDay > c.shared.maxUsdPerMonth) e.push('El límite diario no puede superar al mensual.');
  if (!(c.review.minScore >= 50 && c.review.minScore <= 100)) e.push('La puntuación mínima va de 50 a 100.');
  if (!(Number.isInteger(c.review.maxCorrectionCycles) && c.review.maxCorrectionCycles >= 0 && c.review.maxCorrectionCycles <= 5)) e.push('Ciclos de corrección: entero de 0 a 5.');
  const cx = c.agents.corrector.modelComplex;
  if (cx && (!prices[cx] || cx.startsWith('_'))) e.push(`corrector: modelo para correcciones complejas sin tarifa en config/writer.json (${cx}).`);
  const sm = c.review.structureMinScore;
  if (sm !== undefined && !(sm >= 50 && sm <= 100)) e.push('La puntuación mínima de la estructura va de 50 a 100.');
  const sc = c.review.maxStructureCycles;
  if (sc !== undefined && !(Number.isInteger(sc) && sc >= 0 && sc <= 3)) e.push('Correcciones de la estructura: entero de 0 a 3.');
  return e;
}

export function saveAgentsConfig(c: AgentsConfig) {
  const doc = 'Agentes de pago (director, crítico, correcciones). enabled=false o presupuesto compartido 0 = no gastan. El presupuesto compartido descuenta también lo que gasta el guionista. Solo una persona lo sube (panel: nombre + «AUTORIZO GASTO»).';
  const tmp = agentsFile() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify({ _doc: doc, ...c }, null, 2) + '\n');
  fs.renameSync(tmp, agentsFile());
}

// ---------------------------------------------------------------------------
// Gasto

/** Agente de una entrada del ledger (las antiguas del guionista no lo traen). */
export const agentOf = (e: LedgerEntry): AgentId | null => (e.provider !== 'anthropic' ? null : ((e.agent as AgentId | undefined) ?? 'writer'));

export function anthropicSpend(prefix: string, filter: (a: AgentId) => boolean = () => true): number {
  return readLedger()
    .filter((e) => e.provider === 'anthropic' && e.at.startsWith(prefix) && filter(agentOf(e)!))
    .reduce((a, e) => a + (e.usd ?? 0), 0);
}
const today = () => new Date().toISOString().slice(0, 10);
const month = () => new Date().toISOString().slice(0, 7);

export interface SpendRow { agent: AgentId; day: string; month: string; series: string; episode: string; usd: number; calls: number }
/** Gasto real (tokens informados por la API × tarifa) por agente, episodio, serie, día y mes. */
export function agentSpend(): { rows: SpendRow[]; today: Record<AgentId, number>; month: Record<AgentId, number>; totalToday: number; totalMonth: number } {
  const rows = new Map<string, SpendRow>();
  const t = Object.fromEntries(AGENTS.map((a) => [a, 0])) as Record<AgentId, number>;
  const m = Object.fromEntries(AGENTS.map((a) => [a, 0])) as Record<AgentId, number>;
  for (const e of readLedger()) {
    const agent = agentOf(e);
    if (!agent) continue;
    const usd = e.usd ?? 0;
    const series = e.series ?? e.episode.replace(/-ep\d+$/, '');
    const k = `${agent}|${e.at.slice(0, 10)}|${e.episode}`;
    const r = rows.get(k) ?? { agent, day: e.at.slice(0, 10), month: e.at.slice(0, 7), series, episode: e.episode, usd: 0, calls: 0 };
    r.usd += usd;
    r.calls++;
    rows.set(k, r);
    if (e.at.startsWith(today())) t[agent] += usd;
    if (e.at.startsWith(month())) m[agent] += usd;
  }
  const sum = (o: Record<AgentId, number>) => Object.values(o).reduce((a, b) => a + b, 0);
  return { rows: [...rows.values()].sort((a, b) => b.day.localeCompare(a.day)), today: t, month: m, totalToday: sum(t), totalMonth: sum(m) };
}

/**
 * ¿Puede gastar este agente ahora? Devuelve el motivo si no.
 * Reglas: agente activado, presupuesto compartido > 0, y lo gastado hoy/este mes por TODOS los
 * agentes (guionista incluido) + el tope de esta llamada cabe en el límite.
 */
export function canSpend(agent: PaidAgentId, cfg = loadAgentsConfig()): string | null {
  const a = cfg.agents[agent];
  if (!a.enabled) return `${AGENT_LABELS[agent]} desactivado (config/agents.json). Una persona debe activarlo.`;
  if (cfg.shared.maxUsdPerDay <= 0 || cfg.shared.maxUsdPerMonth <= 0) return 'El presupuesto compartido de los agentes es 0 (día o mes). Una persona debe fijarlo.';
  const d = anthropicSpend(today());
  if (d + a.maxUsdPerCall > cfg.shared.maxUsdPerDay) return `Presupuesto diario compartido insuficiente (${d.toFixed(2)} de ${cfg.shared.maxUsdPerDay} USD; esta llamada puede costar hasta ${a.maxUsdPerCall}).`;
  const mo = anthropicSpend(month());
  if (mo + a.maxUsdPerCall > cfg.shared.maxUsdPerMonth) return `Presupuesto mensual compartido insuficiente (${mo.toFixed(2)} de ${cfg.shared.maxUsdPerMonth} USD).`;
  return null;
}

// ---------------------------------------------------------------------------
// Llamada a la API

export interface Usage { input: number; output: number; cacheRead: number; cacheWrite: number }
export const zeroUsage = (): Usage => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
type Prices = Record<string, { input: number; output: number; cacheRead: number; cacheWrite: number }>;
export const loadPrices = (): Prices => readJson<{ pricesUsdPerMTok: Prices }>(path.join(ROOT, 'config', 'writer.json')).pricesUsdPerMTok;

export function usdFor(model: string, u: Usage, prices = loadPrices()): number {
  const p = prices[model];
  if (!p) throw new Error(`Sin tarifa para ${model} en config/writer.json.`);
  return (u.input * p.input + u.output * p.output + u.cacheRead * p.cacheRead + u.cacheWrite * p.cacheWrite) / 1e6;
}
/** Estimación gruesa de tokens de un texto en español (~3,5 caracteres por token). */
export const estimateTokens = (s: string) => Math.ceil(s.length / 3.5);

export type Msg = { role: 'user' | 'assistant'; content: string };
export interface CallOptions {
  agent: AgentId;
  model: string;
  effort: Effort;
  maxTokens: number;
  system: string;
  messages: Msg[];
  /** Índice de respuesta en el fixture (intentos sucesivos). */
  attempt?: number;
  /** Para el ledger. */
  episode: string;
  series?: string;
  production?: string;
  item: string;
  kind: LedgerEntry['kind'];
}
export interface CallResult { text: string; usage: Usage; model: string; usd: number; fixture: boolean }

const fixtureVar = (agent: AgentId) => `FACTORY_${agent.toUpperCase()}_FIXTURE`;
const fixtureCalls = new Map<string, number>();

/** Llama a Claude (o al fixture de pruebas) y registra el gasto real. */
export async function callClaude(o: CallOptions): Promise<CallResult> {
  // Una serie archivada no gasta: se comprueba antes de la API, de las respuestas grabadas y del modo sin red.
  if (o.series) requireActiveSeries(o.series, `usar ${AGENT_LABELS[o.agent]}`);
  const fixture = process.env[fixtureVar(o.agent)];
  if (fixture) {
    // Respuestas sucesivas: cada llamada del proceso toma la siguiente (la última se repite).
    const answers = JSON.parse(fs.readFileSync(path.resolve(ROOT, fixture), 'utf8')) as string[];
    const i = fixtureCalls.get(fixture) ?? 0;
    fixtureCalls.set(fixture, i + 1);
    return { text: answers[Math.min(i, answers.length - 1)], usage: { input: 1000, output: 500, cacheRead: 0, cacheWrite: 0 }, model: 'fixture', usd: 0, fixture: true };
  }
  if (process.env.FACTORY_OFFLINE === '1') throw new Error(`FACTORY_OFFLINE=1: ${AGENT_LABELS[o.agent]} necesita la API de Claude.`);
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const client = new Anthropic();
  // Opus/Sonnet 5.5: reintento del servidor con otro modelo si hay una negativa de seguridad.
  const fallback = /^claude-(opus|sonnet)-5-5$/.test(o.model);
  const stream = client.beta.messages.stream({
    model: o.model,
    max_tokens: o.maxTokens,
    output_config: { effort: o.effort },
    system: [{ type: 'text', text: o.system, cache_control: { type: 'ephemeral' } }],
    messages: o.messages.map((m, i) =>
      // El primer mensaje (contexto de la serie) también se cachea: los reintentos lo reutilizan.
      i === 0 ? { role: m.role, content: [{ type: 'text' as const, text: m.content, cache_control: { type: 'ephemeral' as const } }] } : m,
    ),
    ...(fallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
  });
  const msg = await stream.finalMessage();
  const u = msg.usage;
  const usage: Usage = { input: u.input_tokens, output: u.output_tokens, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0 };
  // Se cobra aunque la respuesta no sirva: se registra antes de cualquier error.
  const usd = usdFor(loadPrices()[msg.model] ? msg.model : o.model, usage);
  appendLedger({ provider: 'anthropic', agent: o.agent, series: o.series, episode: o.episode, production: o.production, kind: o.kind, item: o.item, action: 'generate', units: usage.input + usage.output + usage.cacheRead + usage.cacheWrite, unitType: 'tokens', model: msg.model, usage, usd: Math.round(usd * 10000) / 10000 });
  if (msg.stop_reason === 'refusal') throw new Error(`El modelo rechazó la petición (${msg.stop_details?.type === 'refusal' ? msg.stop_details.category ?? 'sin categoría' : 'refusal'}).`);
  if (msg.stop_reason === 'max_tokens') throw new Error(`La respuesta de ${AGENT_LABELS[o.agent]} se cortó por max_tokens.`);
  const text = msg.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
  return { text, usage, model: msg.model, usd, fixture: false };
}

/** Extrae el primer objeto JSON de una respuesta. */
export function parseJsonObject<T>(text: string): T {
  const a = text.indexOf('{');
  const b = text.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('La respuesta no contiene un objeto JSON.');
  return JSON.parse(text.slice(a, b + 1)) as T;
}
