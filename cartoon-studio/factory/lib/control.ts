/**
 * Control de la fábrica: pausa global.
 *
 * Con la fábrica en pausa:
 *  - una producción en marcha termina la etapa actual y se detiene antes de la siguiente;
 *  - un lote no empieza la siguiente producción;
 *  - el panel no arranca trabajos de la cola y el programador no lanza el lote diario.
 * El estado vive en data/control.json (no versionado), así sobrevive a reinicios del equipo.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../pipeline/lib/project';

export interface ControlState {
  paused: boolean;
  by?: string;
  at?: string;
  reason?: string;
}

const FILE = () => path.join(ROOT, 'data', 'control.json');

export function loadControl(): ControlState {
  try {
    return JSON.parse(fs.readFileSync(FILE(), 'utf8')) as ControlState;
  } catch {
    return { paused: false };
  }
}

export const isPaused = () => loadControl().paused === true;

export function setPaused(paused: boolean, by: string, reason?: string): ControlState {
  const st: ControlState = { paused, by, at: new Date().toISOString(), ...(reason ? { reason } : {}) };
  fs.mkdirSync(path.dirname(FILE()), { recursive: true });
  const tmp = FILE() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(st, null, 2) + '\n');
  fs.renameSync(tmp, FILE());
  return st;
}
