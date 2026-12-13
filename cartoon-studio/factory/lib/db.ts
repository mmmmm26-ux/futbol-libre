/**
 * Base de datos histórica de la fábrica (SQLite incluido en Node 22: node:sqlite).
 * Fuente de verdad de producciones: productions/<id>/state.json (se sincroniza aquí).
 * Fuente de verdad de gastos: data/ledger.jsonl (se importa aquí sin duplicar).
 * Métricas e ingresos solo entran desde exportaciones o APIs reales de cada plataforma.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../pipeline/lib/project';
import { readLedger } from '../../pipeline/lib/ledger';

// node:sqlite emite un ExperimentalWarning en Node 22; se silencia solo ese aviso.
const origEmit = process.emitWarning;
process.emitWarning = ((w: string | Error, ...rest: unknown[]) => {
  if (String(typeof w === 'string' ? w : w.message).includes('SQLite')) return;
  return (origEmit as (...a: unknown[]) => void).call(process, w, ...rest);
}) as typeof process.emitWarning;
const { DatabaseSync } = await import('node:sqlite');

export const DB_PATH = process.env.FACTORY_DB ?? path.join(ROOT, 'data', 'factory.db');

type DB = InstanceType<typeof DatabaseSync>;
let db: DB | null = null;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS productions (
  id TEXT PRIMARY KEY, channel TEXT, series TEXT, title TEXT, episode_file TEXT,
  status TEXT, current_stage TEXT, created_at TEXT, updated_at TEXT,
  duration_s REAL, style TEXT, narrator TEXT, hook_type TEXT, content_type TEXT, theme TEXT
);
CREATE TABLE IF NOT EXISTS stage_runs (
  production TEXT, stage TEXT, status TEXT, attempts INTEGER, started_at TEXT, finished_at TEXT, error TEXT, note TEXT,
  PRIMARY KEY (production, stage)
);
CREATE TABLE IF NOT EXISTS costs (
  key TEXT PRIMARY KEY, at TEXT, provider TEXT, production TEXT, episode TEXT, kind TEXT, item TEXT,
  action TEXT, units REAL, unit_type TEXT, model TEXT, estimated_credits REAL, reported_credits REAL, usd REAL
);
CREATE TABLE IF NOT EXISTS publications (
  id TEXT PRIMARY KEY, production TEXT, platform TEXT, status TEXT, mode TEXT,
  scheduled_at TEXT, published_at TEXT, external_id TEXT, url TEXT, content_hash TEXT,
  approved_by TEXT, approved_at TEXT, created_at TEXT,
  UNIQUE (platform, content_hash)
);
CREATE TABLE IF NOT EXISTS metrics (
  publication TEXT, platform TEXT, window TEXT, collected_at TEXT, source TEXT,
  views REAL, reach REAL, impressions REAL, avg_watch_s REAL, completion_rate REAL,
  likes REAL, comments REAL, shares REAL, saves REAL, follows REAL, subscribers REAL,
  raw TEXT,
  PRIMARY KEY (publication, window)
);
CREATE TABLE IF NOT EXISTS retention (
  publication TEXT, window TEXT, t_s REAL, pct REAL, PRIMARY KEY (publication, window, t_s)
);
CREATE TABLE IF NOT EXISTS revenue (
  id INTEGER PRIMARY KEY AUTOINCREMENT, platform TEXT, channel TEXT, production TEXT,
  period_start TEXT, period_end TEXT, amount REAL, currency TEXT, source TEXT, verified INTEGER, note TEXT
);
CREATE TABLE IF NOT EXISTS experiments (
  id TEXT PRIMARY KEY, channel TEXT, hypothesis TEXT, variable TEXT, variants TEXT,
  metric TEXT, status TEXT, created_at TEXT, concluded_at TEXT, result TEXT
);
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, actor TEXT, action TEXT, target TEXT, detail TEXT
);
`;

export function getDb(): DB {
  if (db) return db;
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  return db;
}

export function audit(actor: string, action: string, target: string, detail: unknown = null) {
  getDb()
    .prepare('INSERT INTO audit_log (at, actor, action, target, detail) VALUES (?, ?, ?, ?, ?)')
    .run(new Date().toISOString(), actor, action, target, detail === null ? null : JSON.stringify(detail));
}

/** Importa data/ledger.jsonl sin duplicar (clave = fecha + elemento + acción). */
export function importLedger(): number {
  const d = getDb();
  const ins = d.prepare(
    `INSERT OR IGNORE INTO costs (key, at, provider, production, episode, kind, item, action, units, unit_type, model, estimated_credits, reported_credits, usd)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  let n = 0;
  for (const e of readLedger()) {
    const reported = e.apiHeaders
      ? Number(Object.entries(e.apiHeaders).find(([k]) => /character-cost|credits?-used|cost/i.test(k))?.[1] ?? NaN)
      : NaN;
    const r = ins.run(
      `${e.at}|${e.episode}|${e.kind}|${e.item}|${e.action}`,
      e.at, e.provider, e.production ?? null, e.episode, e.kind, e.item, e.action, e.units, e.unitType,
      e.model ?? null, e.estimatedCredits ?? null, Number.isFinite(reported) ? reported : null, e.usd ?? null,
    );
    n += Number(r.changes);
  }
  return n;
}

export function backupDb(): string {
  const dir = path.join(path.dirname(DB_PATH), 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const out = path.join(dir, `factory-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
  getDb().exec(`VACUUM INTO '${out.replace(/'/g, "''")}'`);
  return out;
}

export function all<T = Record<string, unknown>>(sql: string, ...params: (string | number | null)[]): T[] {
  return getDb().prepare(sql).all(...params) as T[];
}
export function get<T = Record<string, unknown>>(sql: string, ...params: (string | number | null)[]): T | undefined {
  return getDb().prepare(sql).get(...params) as T | undefined;
}
export function run(sql: string, ...params: (string | number | null)[]) {
  return getDb().prepare(sql).run(...params);
}
