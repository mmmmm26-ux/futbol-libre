/**
 * Estadísticas, análisis y aprendizaje basado en evidencia.
 *
 * - Las métricas entran desde exportaciones reales (CSV) o, cuando haya permisos, desde las APIs.
 * - Cada plataforma define distinto "vista", "alcance" o "tiempo de visualización": se guardan por
 *   plataforma y solo se comparan entre plataformas tasas normalizadas (por vista y por duración).
 * - Los "aprendizajes" son reglas e hipótesis con su tamaño de muestra; no hay ningún modelo entrenado.
 *   Una diferencia entre grupos es una correlación: para afirmar causa hace falta un experimento.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../pipeline/lib/project';
import { all, audit, get, run } from './db';
import { PLATFORMS, type Platform } from './channels';

export const WINDOWS = ['24h', '72h', '7d', '30d'] as const;
export type Window = (typeof WINDOWS)[number];
export const METRIC_FIELDS = ['views', 'reach', 'impressions', 'avg_watch_s', 'completion_rate', 'likes', 'comments', 'shares', 'saves', 'follows', 'subscribers'] as const;
type MetricField = (typeof METRIC_FIELDS)[number];

/**
 * Nombres de columna habituales en las exportaciones de cada plataforma → campo normalizado.
 * Es una correspondencia de conveniencia (las exportaciones cambian): la fila original se guarda
 * completa en "raw" y una columna desconocida se ignora con aviso, nunca se adivina.
 */
const ALIASES: Record<Platform | 'any', Record<string, MetricField>> = {
  any: Object.fromEntries(METRIC_FIELDS.map((f) => [f, f])) as Record<string, MetricField>,
  youtube: { views: 'views', 'average view duration': 'avg_watch_s', 'impressions': 'impressions', likes: 'likes', 'comments added': 'comments', shares: 'shares', 'subscribers gained': 'subscribers', 'subscribers': 'subscribers' },
  tiktok: { 'video views': 'views', views: 'views', 'reached audience': 'reach', 'average watch time': 'avg_watch_s', 'watched full video': 'completion_rate', likes: 'likes', comments: 'comments', shares: 'shares', 'saves': 'saves', 'new followers': 'follows' },
  instagram: { views: 'views', plays: 'views', reach: 'reach', 'accounts reached': 'reach', likes: 'likes', comments: 'comments', shares: 'shares', saves: 'saves', follows: 'follows', 'average watch time': 'avg_watch_s' },
  facebook: { views: 'views', 'reels plays': 'views', reach: 'reach', 'average watch time': 'avg_watch_s', reactions: 'likes', comments: 'comments', shares: 'shares', follows: 'follows' },
};

/** CSV con encabezado; admite comillas dobles. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let cur: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') (cell += '"'), i++;
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') cur.push(cell), (cell = '');
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      cur.push(cell), rows.push(cur), (cur = []), (cell = '');
    } else cell += c;
  }
  if (cell || cur.length) cur.push(cell), rows.push(cur);
  const [head, ...body] = rows.filter((r) => r.some((x) => x.trim()));
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim().toLowerCase(), (r[i] ?? '').trim()])));
}

const num = (s: string | undefined) => {
  if (s === undefined || s === '') return null;
  const v = s.endsWith('%') ? Number(s.slice(0, -1).replace(',', '.')) / 100 : Number(s.replace(/[, ]/g, ''));
  if (/^\d+:\d{2}(:\d{2})?$/.test(s)) return s.split(':').reduce((a, x) => a * 60 + Number(x), 0);
  return Number.isFinite(v) ? v : null;
};

/**
 * Importa métricas: columnas obligatorias "production" (o "publication") y "window" (24h|72h|7d|30d).
 * La plataforma se indica con --platform.
 */
export function importMetrics(file: string, platform: Platform, source: string): { imported: number; skipped: string[]; unknownColumns: string[] } {
  if (!PLATFORMS.includes(platform)) throw new Error(`Plataforma desconocida: ${platform}`);
  const rows = parseCsv(fs.readFileSync(file, 'utf8'));
  const skipped: string[] = [];
  const unknown = new Set<string>();
  let imported = 0;
  for (const [i, r] of rows.entries()) {
    const pub = r.publication || (r.production ? `${r.production}:${platform}` : '');
    const window = r.window as Window;
    if (!pub || !WINDOWS.includes(window)) {
      skipped.push(`fila ${i + 2}: falta production/publication o window válido (${WINDOWS.join(', ')})`);
      continue;
    }
    if (!get('SELECT id FROM publications WHERE id = ?', pub)) {
      skipped.push(`fila ${i + 2}: la publicación ${pub} no existe (regístrala con "factory published")`);
      continue;
    }
    const vals: Partial<Record<MetricField, number | null>> = {};
    for (const [k, v] of Object.entries(r)) {
      if (['production', 'publication', 'window', 'collected_at', 'platform'].includes(k)) continue;
      const f = ALIASES[platform][k] ?? ALIASES.any[k];
      if (!f) {
        unknown.add(k);
        continue;
      }
      vals[f] = num(v);
    }
    if (vals.completion_rate != null && vals.completion_rate > 1) vals.completion_rate /= 100;
    run(
      `INSERT INTO metrics (publication, platform, window, collected_at, source, ${METRIC_FIELDS.join(', ')}, raw)
       VALUES (?, ?, ?, ?, ?, ${METRIC_FIELDS.map(() => '?').join(', ')}, ?)
       ON CONFLICT(publication, window) DO UPDATE SET collected_at=excluded.collected_at, source=excluded.source, ${METRIC_FIELDS.map((f) => `${f}=excluded.${f}`).join(', ')}, raw=excluded.raw`,
      pub, platform, window, r.collected_at || new Date().toISOString(), source, ...METRIC_FIELDS.map((f) => vals[f] ?? null), JSON.stringify(r),
    );
    imported++;
  }
  audit('factory', 'metrics_import', file, { platform, imported, skipped: skipped.length });
  return { imported, skipped, unknownColumns: [...unknown] };
}

export function addRevenue(r: { platform: string; channel: string; production?: string; periodStart: string; periodEnd: string; amount: number; currency: string; source: string; verified: boolean; note?: string }) {
  if (!(r.amount >= 0)) throw new Error('amount ≥ 0');
  run(
    'INSERT INTO revenue (platform, channel, production, period_start, period_end, amount, currency, source, verified, note) VALUES (?,?,?,?,?,?,?,?,?,?)',
    r.platform, r.channel, r.production ?? null, r.periodStart, r.periodEnd, r.amount, r.currency, r.source, r.verified ? 1 : 0, r.note ?? null,
  );
  audit('factory', 'revenue_add', r.channel, r);
}

type Row = Record<string, number | string | null>;

/** Métricas por publicación de una producción, con tasas normalizadas. */
export function analyzeProduction(id: string) {
  const rows = all<Row>(
    `SELECT m.*, p.platform AS plat, pr.duration_s FROM metrics m JOIN publications p ON p.id = m.publication JOIN productions pr ON pr.id = p.production WHERE p.production = ? ORDER BY m.platform, m.window`,
    id,
  );
  if (!rows.length) return null;
  return { rows: rows.map(normalize) };
}

function normalize(r: Row) {
  const views = Number(r.views) || 0;
  const dur = Number(r.duration_s) || 0;
  const rate = (x: unknown) => (views > 0 && x != null ? Math.round((Number(x) / views) * 10000) / 100 : null);
  return {
    publication: r.publication,
    platform: r.platform,
    window: r.window,
    views: r.views,
    avgWatchPct: views > 0 && dur > 0 && r.avg_watch_s != null ? Math.round((Number(r.avg_watch_s) / dur) * 1000) / 10 : null,
    completionPct: r.completion_rate != null ? Math.round(Number(r.completion_rate) * 1000) / 10 : null,
    likesPer100: rate(r.likes),
    commentsPer100: rate(r.comments),
    sharesPer100: rate(r.shares),
    savesPer100: rate(r.saves),
    followsPer100: rate(r.follows ?? r.subscribers),
  };
}

const MIN_N = 5;

/** Informe por canal: compara grupos DENTRO de cada plataforma y ventana; marca muestras pequeñas. */
export function analyzeChannel(channel?: string, window: Window = '7d') {
  const rows = all<Row>(
    `SELECT m.*, pr.channel, pr.duration_s, pr.hook_type, pr.style, pr.narrator, pr.content_type, pr.theme, p.published_at
     FROM metrics m JOIN publications p ON p.id = m.publication JOIN productions pr ON pr.id = p.production
     WHERE m.window = ? ${channel ? 'AND pr.channel = ?' : ''}`,
    ...(channel ? [window, channel] : [window]),
  );
  const dims: [string, (r: Row) => string][] = [
    ['tipo de gancho', (r) => String(r.hook_type ?? 'sin dato')],
    ['duración', (r) => (Number(r.duration_s) <= 45 ? '≤45 s' : Number(r.duration_s) <= 62 ? '46–62 s' : '>62 s')],
    ['estilo', (r) => String(r.style ?? 'sin dato')],
    ['narrador', (r) => String(r.narrator ?? 'sin dato')],
    ['tipo de contenido', (r) => String(r.content_type ?? 'sin dato')],
    ['día', (r) => (r.published_at ? ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'][new Date(String(r.published_at)).getDay()] : 'sin dato')],
    ['hora (UTC)', (r) => (r.published_at ? `${String(new Date(String(r.published_at)).getUTCHours()).padStart(2, '0')}h` : 'sin dato')],
  ];
  const findings: { platform: string; dimension: string; group: string; n: number; avgWatchPct: number | null; sharesPer100: number | null; enough: boolean }[] = [];
  for (const platform of PLATFORMS) {
    const pr = rows.filter((r) => r.platform === platform).map((r) => ({ r, n: normalize(r) }));
    if (!pr.length) continue;
    for (const [dim, key] of dims) {
      const groups = new Map<string, typeof pr>();
      for (const x of pr) groups.set(key(x.r), [...(groups.get(key(x.r)) ?? []), x]);
      for (const [g, xs] of groups) {
        const avg = (f: (n: ReturnType<typeof normalize>) => number | null) => {
          const v = xs.map((x) => f(x.n)).filter((y): y is number => y != null);
          return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
        };
        findings.push({ platform, dimension: dim, group: g, n: xs.length, avgWatchPct: avg((n) => n.avgWatchPct), sharesPer100: avg((n) => n.sharesPer100), enough: xs.length >= MIN_N });
      }
    }
  }
  const learnings = findings
    .filter((f) => f.enough)
    .map((f) => `Hipótesis (${f.platform}, ventana ${window}): en "${f.dimension}" el grupo "${f.group}" (n=${f.n}) promedia ${f.avgWatchPct ?? 's/d'} % de visualización y ${f.sharesPer100 ?? 's/d'} compartidos por 100 vistas. Correlación, no causa: confirmar con un experimento de una sola variable.`);
  const report = {
    at: new Date().toISOString(),
    channel: channel ?? 'todos',
    window,
    publicationsWithMetrics: rows.length,
    minimumSample: MIN_N,
    findings,
    learnings,
    note: rows.length ? 'Las tasas se comparan solo dentro de cada plataforma; "vista" no significa lo mismo en todas.' : 'Sin métricas importadas todavía: no hay conclusiones posibles.',
  };
  const dir = path.join(ROOT, 'data', 'reports');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `analisis-${report.channel}-${window}.json`), JSON.stringify(report, null, 2));
  return report;
}

export function finance(channel?: string) {
  const pricing = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'pricing.json'), 'utf8'));
  const usdPerCredit: number | null = pricing.elevenlabs.usdPerCredit;
  const costRows = all<Row>(
    `SELECT c.production, pr.channel, SUM(CASE WHEN c.action='generate' THEN COALESCE(c.reported_credits, c.estimated_credits, 0) ELSE 0 END) AS credits,
            SUM(CASE WHEN c.action='reuse' THEN 1 ELSE 0 END) AS reused, COUNT(*) AS calls
     FROM costs c LEFT JOIN productions pr ON pr.id = c.production ${channel ? 'WHERE pr.channel = ?' : ''} GROUP BY c.production`,
    ...(channel ? [channel] : []),
  );
  const revenue = all<Row>(`SELECT platform, channel, production, SUM(amount) AS amount, currency, MIN(verified) AS verified FROM revenue ${channel ? 'WHERE channel = ?' : ''} GROUP BY platform, channel, production, currency`, ...(channel ? [channel] : []));
  const credits = costRows.reduce((a, r) => a + Number(r.credits ?? 0), 0);
  const writerUsd = Number(all<Row>(`SELECT SUM(c.usd) AS usd FROM costs c LEFT JOIN productions pr ON pr.id = c.production WHERE c.provider = 'anthropic' ${channel ? 'AND pr.channel = ?' : ''}`, ...(channel ? [channel] : []))[0]?.usd ?? 0);
  const verifiedUsd = revenue.filter((r) => Number(r.verified) === 1 && r.currency === 'USD').reduce((a, r) => a + Number(r.amount), 0);
  return {
    credits: Math.round(credits),
    costUsd: usdPerCredit === null ? null : Math.round(credits * usdPerCredit * 100) / 100,
    usdPerCreditConfigured: usdPerCredit !== null,
    /** USD del guionista automático (API de Claude), calculado con los tokens reales y las tarifas de config/writer.json. */
    writerUsd: Math.round(writerUsd * 10000) / 10000,
    verifiedRevenueUsd: verifiedUsd,
    profitUsd: usdPerCredit === null ? null : Math.round((verifiedUsd - credits * usdPerCredit) * 100) / 100,
    byProduction: costRows,
    revenue,
    note: 'Los créditos sin cabecera de costo de la API son estimaciones de config/pricing.json. Los ingresos solo cuentan si están marcados como verificados.',
  };
}
