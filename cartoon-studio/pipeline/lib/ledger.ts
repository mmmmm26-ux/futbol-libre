/**
 * Libro de consumo: cada llamada de pago (o reutilización que la evitó) queda registrada en
 * data/ledger.jsonl. La base de datos de la fábrica lo importa. Nada aquí es estimado salvo
 * que lo diga "estimated": las cabeceras de la API se guardan tal cual.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './project';

export const LEDGER = path.join(ROOT, 'data', 'ledger.jsonl');

export interface LedgerEntry {
  at: string;
  provider: 'elevenlabs' | 'local';
  episode: string;
  production?: string;
  kind: 'lines' | 'sfx' | 'music' | 'render';
  item: string;
  action: 'generate' | 'reuse' | 'render';
  units: number;
  unitType: 'characters' | 'seconds' | 'frames';
  model?: string;
  apiHeaders?: Record<string, string>;
  estimatedCredits?: number;
}

export function appendLedger(e: Omit<LedgerEntry, 'at'>) {
  fs.mkdirSync(path.dirname(LEDGER), { recursive: true });
  const entry: LedgerEntry = { at: new Date().toISOString(), production: process.env.FACTORY_PRODUCTION, ...e };
  fs.appendFileSync(LEDGER, JSON.stringify(entry) + '\n');
}

export function readLedger(): LedgerEntry[] {
  if (!fs.existsSync(LEDGER)) return [];
  return fs
    .readFileSync(LEDGER, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as LedgerEntry);
}
