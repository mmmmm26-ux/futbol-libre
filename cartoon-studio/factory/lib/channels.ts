/**
 * Canales (marcas) administrados desde la misma infraestructura. Un canal agrupa una o más
 * series, su identidad, presupuesto, cuentas sociales y estrategia. Los canales "template"
 * existen solo como perfil: la fábrica se niega a producir episodios para ellos hasta que
 * una persona los active.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../pipeline/lib/project';

export type Platform = 'tiktok' | 'facebook' | 'instagram' | 'youtube';
export const PLATFORMS: Platform[] = ['tiktok', 'facebook', 'instagram', 'youtube'];

export interface ChannelDef {
  id: string;
  name: string;
  status: 'active' | 'template' | 'paused';
  description: string;
  series: string[];
  audience: string;
  topics: string[];
  language: string;
  /** Zona horaria principal del público (base de los horarios hipotéticos). */
  timezone: string;
  identity: {
    look: string;
    palette: string[];
    fonts: { subtitles: string; captions: string };
    logo: string | null;
    narratorVoice: string | null;
  };
  /** Cuentas vinculadas: solo identificadores públicos y el NOMBRE de la variable de entorno del token. */
  accounts: Partial<Record<Platform, { handle: string | null; tokenEnv: string; connected: boolean }>>;
  budget: { monthlyCredits: number; perEpisodeCredits: number; monthlyUsd: number | null };
  calendar: { episodesPerWeek: number; preferredDays: string[] };
  monetization: { strategies: string[]; notes: string };
  contentTypes: string[];
}

export const CHANNELS_DIR = path.join(ROOT, 'config', 'channels');

export function loadChannels(): ChannelDef[] {
  if (!fs.existsSync(CHANNELS_DIR)) return [];
  return fs
    .readdirSync(CHANNELS_DIR)
    .filter((f) => f.endsWith('.json'))
    .flatMap((f) => {
      try {
        return [JSON.parse(fs.readFileSync(path.join(CHANNELS_DIR, f), 'utf8')) as ChannelDef];
      } catch (e) {
        // Un canal borrado entre el listado y la lectura (p. ej. el temporal de otra prueba) se ignora;
        // un JSON dañado sigue siendo un error visible.
        if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
        throw e;
      }
    })
    .sort((a, b) => (a.status === b.status ? a.name.localeCompare(b.name) : a.status === 'active' ? -1 : 1));
}

export function loadChannel(id: string): ChannelDef {
  const f = path.join(CHANNELS_DIR, `${id}.json`);
  if (!/^[a-z0-9-]+$/.test(id) || !fs.existsSync(f)) throw new Error(`Canal desconocido: ${id}`);
  return JSON.parse(fs.readFileSync(f, 'utf8')) as ChannelDef;
}

export function channelForSeries(series: string): ChannelDef | undefined {
  return loadChannels().find((c) => c.series.includes(series));
}

export function checkChannel(c: ChannelDef): string[] {
  const e: string[] = [];
  if (!/^[a-z0-9-]+$/.test(c.id)) e.push('id inválido');
  if (!['active', 'template', 'paused'].includes(c.status)) e.push('status inválido');
  if (!c.name) e.push('falta name');
  for (const [p, a] of Object.entries(c.accounts ?? {})) {
    if (!PLATFORMS.includes(p as Platform)) e.push(`plataforma desconocida ${p}`);
    if (a && !/^[A-Z][A-Z0-9_]+$/.test(a.tokenEnv)) e.push(`${p}.tokenEnv debe ser el NOMBRE de una variable de entorno`);
  }
  if (c.budget.perEpisodeCredits < 0 || c.budget.monthlyCredits < 0) e.push('presupuesto negativo');
  return e;
}
