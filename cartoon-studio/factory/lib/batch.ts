/**
 * Producción por lotes diarios a partir de una cola de ideas.
 *
 * - productions/ideas.json: cola de ideas (las añade una persona desde la CLI o el panel).
 * - config/schedule.json: cuántos videos por día (3, 5 o 10), qué series rotar y los límites
 *   de gasto que una PERSONA autorizó (`budget.setBy`). Con límites en 0 la fábrica escribe,
 *   estima y se detiene a pedir aprobación antes de gastar créditos de audio.
 * - `factory daily` (o el programador del panel) toma N ideas, crea las producciones y avanza
 *   cada una hasta su próxima parada humana. Nunca aprueba la publicación.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../pipeline/lib/project';
import { readLedger } from '../../pipeline/lib/ledger';
import { loadChannel, PLATFORMS, type Platform } from './channels';
import { createProduction, listProductions, runProduction, type Brief, type ProductionState } from './production';
import { buildContinuity } from './continuity';
import { isInteractiveSeries } from './interactive';
import { isPaused } from './control';
import { isSeriesArchived, requireActiveSeries } from '../../pipeline/lib/series-archive';
import { readJson } from './validate';

export type IdeaStatus = 'pending' | 'in_production' | 'used' | 'discarded';
export interface Idea {
  id: string;
  series: string;
  idea: string;
  notes?: string;
  durationTarget?: number;
  priority?: number;
  status: IdeaStatus;
  production?: string;
  createdAt: string;
  by: string;
}

export interface ScheduleConfig {
  enabled: boolean;
  /** Videos por ejecución diaria: 3, 5 o 10. */
  perDay: 3 | 5 | 10;
  /** Hora local de ejecución automática (HH:MM) si el panel corre con FACTORY_SCHEDULER=1. */
  runAt: string;
  timezone: string;
  /** Series en rotación con su canal; `weight` reparte el cupo diario. */
  rotation: { series: string; channel: string; weight: number }[];
  platforms: Platform[];
  durationTarget: number;
  /** Hasta dónde avanza cada producción sin intervención (siempre se detiene en las aprobaciones). */
  stopAfter: 'storyboard' | 'packages';
  budget: {
    /** Créditos de ElevenLabs por episodio que se aprueban sin preguntar (0 = siempre preguntar). */
    maxCreditsPerEpisode: number;
    /** Tope de créditos generados por día en todos los lotes. */
    maxCreditsPerDay: number;
    /** Tope de créditos generados por mes natural (UTC) en todos los lotes. */
    maxCreditsPerMonth: number;
    /** Persona que fijó estos límites (obligatorio si alguno es > 0). */
    setBy: string | null;
  };
}

const IDEAS = path.join(ROOT, 'productions', 'ideas.json');
const SCHEDULE = path.join(ROOT, 'config', 'schedule.json');

export const loadIdeas = (): Idea[] => (fs.existsSync(IDEAS) ? (JSON.parse(fs.readFileSync(IDEAS, 'utf8')) as Idea[]) : []);
const saveIdeas = (ideas: Idea[]) => {
  const tmp = IDEAS + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(ideas, null, 2) + '\n');
  fs.renameSync(tmp, IDEAS);
};
export const loadSchedule = (): ScheduleConfig => {
  const s = readJson<ScheduleConfig>(SCHEDULE);
  return { ...s, budget: { ...s.budget, maxCreditsPerMonth: s.budget.maxCreditsPerMonth ?? 0 } };
};

export function checkSchedule(s: ScheduleConfig): string[] {
  const e: string[] = [];
  if (![3, 5, 10].includes(s.perDay)) e.push('perDay debe ser 3, 5 o 10');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(s.runAt)) e.push('runAt HH:MM');
  if (!s.rotation?.length) e.push('rotation vacía');
  for (const r of s.rotation ?? []) {
    if (!fs.existsSync(path.join(ROOT, 'series', r.series, 'series.json'))) e.push(`serie inexistente: ${r.series}`);
    try {
      const ch = loadChannel(r.channel);
      if (!ch.series.includes(r.series)) e.push(`${r.series} no pertenece a ${r.channel}`);
      if (ch.status !== 'active') e.push(`canal ${r.channel} no está activo`);
    } catch {
      e.push(`canal inexistente: ${r.channel}`);
    }
    if (!(r.weight > 0)) e.push(`weight de ${r.series} > 0`);
  }
  if (!s.platforms?.length || s.platforms.some((p) => !PLATFORMS.includes(p))) e.push('platforms inválidas');
  if (!(s.durationTarget >= 15 && s.durationTarget <= 180)) e.push('durationTarget 15–180 s');
  const b = s.budget;
  if (b.maxCreditsPerEpisode < 0 || b.maxCreditsPerDay < 0 || b.maxCreditsPerMonth < 0) e.push('límites ≥ 0');
  if ((b.maxCreditsPerEpisode > 0 || b.maxCreditsPerDay > 0 || b.maxCreditsPerMonth > 0) && !b.setBy?.trim()) e.push('budget.setBy: indica qué persona autorizó los límites');
  return e;
}

export function addIdea(series: string, idea: string, by: string, extra: Partial<Pick<Idea, 'notes' | 'durationTarget' | 'priority'>> = {}): Idea {
  if (!fs.existsSync(path.join(ROOT, 'series', series, 'series.json'))) throw new Error(`No existe la serie ${series}.`);
  requireActiveSeries(series, 'añadir ideas');
  const text = idea.trim();
  if (text.length < 10) throw new Error('Describe la idea con al menos 10 caracteres.');
  if (text.length > 2000) throw new Error('Idea demasiado larga (máx. 2000 caracteres).');
  const ideas = loadIdeas();
  if (ideas.some((i) => i.series === series && i.idea.toLowerCase() === text.toLowerCase() && i.status !== 'discarded')) throw new Error('Esa idea ya está en la cola.');
  const it: Idea = { id: crypto.randomBytes(4).toString('hex'), series, idea: text, status: 'pending', createdAt: new Date().toISOString(), by, ...extra };
  ideas.push(it);
  saveIdeas(ideas);
  return it;
}

export function setIdeaStatus(id: string, status: IdeaStatus, production?: string): Idea {
  const ideas = loadIdeas();
  const it = ideas.find((i) => i.id === id);
  if (!it) throw new Error(`No existe la idea ${id}.`);
  it.status = status;
  if (production) it.production = production;
  saveIdeas(ideas);
  return it;
}

function creditsSince(prefix: string): number {
  return readLedger()
    .filter((e) => e.provider === 'elevenlabs' && e.action === 'generate' && e.at.startsWith(prefix))
    .reduce((a, e) => a + (Number(e.apiHeaders?.['character-cost']) || e.estimatedCredits || 0), 0);
}
/** Créditos de ElevenLabs generados hoy (UTC) según el ledger (cabecera real si existe; si no, estimación). */
export const creditsToday = () => creditsSince(new Date().toISOString().slice(0, 10));
/** Créditos de ElevenLabs generados este mes (UTC). */
export const creditsMonth = () => creditsSince(new Date().toISOString().slice(0, 7));

/** Reparte el cupo entre las series por peso y elige las ideas pendientes de mayor prioridad. */
export function planBatch(count: number, s: ScheduleConfig = loadSchedule()): { idea: Idea; channel: string }[] {
  const pending = loadIdeas()
    .filter((i) => i.status === 'pending' && !isInteractiveSeries(i.series) && !isSeriesArchived(i.series))
    .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0) || a.createdAt.localeCompare(b.createdAt));
  const total = s.rotation.reduce((a, r) => a + r.weight, 0);
  const quota = new Map(s.rotation.map((r) => [r.series, Math.floor((count * r.weight) / total)]));
  let left = count - [...quota.values()].reduce((a, b) => a + b, 0);
  for (const r of [...s.rotation].sort((a, b) => b.weight - a.weight)) if (left-- > 0) quota.set(r.series, (quota.get(r.series) ?? 0) + 1);
  const out: { idea: Idea; channel: string }[] = [];
  for (const r of s.rotation) out.push(...pending.filter((i) => i.series === r.series).slice(0, quota.get(r.series)).map((idea) => ({ idea, channel: r.channel })));
  // Si una serie no tiene ideas suficientes, el cupo pasa a las demás.
  for (const i of pending) if (out.length < count && !out.some((o) => o.idea.id === i.id)) {
    const r = s.rotation.find((x) => x.series === i.series);
    if (r) out.push({ idea: i, channel: r.channel });
  }
  return out.slice(0, count);
}

export interface BatchReport {
  date: string;
  requested: number;
  created: string[];
  results: { production: string; idea: string; status: ProductionState['status']; stage: string | null; note?: string }[];
  skipped: string[];
}

/**
 * Crea y avanza un lote. `dryRun` solo muestra el plan. Cada producción se detiene en su próxima
 * aprobación humana (o en `stopAfter`); los fallos de una no detienen a las demás.
 */
export async function runBatch(opts: { count?: number; dryRun?: boolean; by?: string; log?: (m: string) => void } = {}): Promise<BatchReport> {
  const s = loadSchedule();
  const errs = checkSchedule(s);
  if (errs.length) throw new Error('config/schedule.json inválido: ' + errs.join('; '));
  const log = opts.log ?? console.log;
  const count = opts.count ?? s.perDay;
  if (![3, 5, 10].includes(count) && !opts.dryRun) log(`Aviso: lote de ${count} (los tamaños previstos son 3, 5 o 10).`);
  const plan = planBatch(count, s);
  const report: BatchReport = { date: new Date().toISOString(), requested: count, created: [], results: [], skipped: [] };
  if (plan.length < count) report.skipped.push(`Solo hay ${plan.length} idea(s) pendiente(s) para ${count} video(s): añade ideas a la cola.`);
  if (opts.dryRun) {
    for (const p of plan) log(`  · ${p.idea.series}: ${p.idea.idea.slice(0, 90)}`);
    return report;
  }
  for (const { idea, channel } of plan) {
    if (isPaused()) {
      report.skipped.push('Fábrica en pausa: el lote se detuvo antes de la siguiente producción.');
      log('⏸ Fábrica en pausa: el lote se detiene aquí.');
      break;
    }
    const usedToday = creditsToday();
    const roomToday = Math.max(0, s.budget.maxCreditsPerDay - usedToday);
    const roomMonth = Math.max(0, s.budget.maxCreditsPerMonth - creditsMonth());
    const maxCredits = Math.min(s.budget.maxCreditsPerEpisode, roomToday, roomMonth);
    const mem = buildContinuity(idea.series, { write: false });
    const existing = new Set(listProductions().map((p) => p.id));
    let n = mem.next.number;
    while (existing.has(`${idea.series}-ep${String(n).padStart(2, '0')}`)) n++;
    const brief: Brief = {
      id: `${idea.series}-ep${String(n).padStart(2, '0')}`,
      channel,
      series: idea.series,
      idea: idea.idea,
      writerNotes: idea.notes,
      autoWrite: true,
      durationTarget: idea.durationTarget ?? s.durationTarget,
      platforms: s.platforms,
      maxCredits,
      budgetApprovedBy: maxCredits > 0 ? `${s.budget.setBy} (límite automático de config/schedule.json)` : undefined,
      createdBy: opts.by ?? 'lote diario',
      ideaId: idea.id,
    };
    try {
      createProduction(brief);
      setIdeaStatus(idea.id, 'in_production', brief.id);
      report.created.push(brief.id);
      log(`▶ ${brief.id} (${idea.series}): ${idea.idea.slice(0, 80)}`);
      const st = await runProduction(brief.id, { until: s.stopAfter });
      const cur = st.currentStage ? st.stages[st.currentStage] : null;
      report.results.push({ production: brief.id, idea: idea.id, status: st.status, stage: st.currentStage, note: cur?.note });
      log(`  → ${st.status}${st.currentStage ? ` en «${st.currentStage}»` : ''}${cur?.note ? `: ${cur.note}` : ''}`);
    } catch (e) {
      report.results.push({ production: brief.id, idea: idea.id, status: 'failed', stage: null, note: (e as Error).message });
      log(`  ✖ ${brief.id}: ${(e as Error).message}`);
    }
  }
  const dir = path.join(ROOT, 'productions', 'batches');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${report.date.replace(/[:.]/g, '-')}.json`), JSON.stringify(report, null, 2) + '\n');
  return report;
}

/** ¿Toca ejecutar el lote programado ahora? (hora local del calendario y no ejecutado hoy). */
export function dueNow(now = new Date(), s: ScheduleConfig = loadSchedule()): boolean {
  if (!s.enabled) return false;
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: s.timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
  const today = `${parts.year}-${parts.month}-${parts.day}`;
  if (`${parts.hour}:${parts.minute}` < s.runAt) return false;
  const marker = path.join(ROOT, 'productions', 'batches', `.ultimo-${s.timezone.replace(/\//g, '_')}`);
  if (fs.existsSync(marker) && fs.readFileSync(marker, 'utf8').trim() === today) return false;
  fs.mkdirSync(path.dirname(marker), { recursive: true });
  fs.writeFileSync(marker, today);
  return true;
}
