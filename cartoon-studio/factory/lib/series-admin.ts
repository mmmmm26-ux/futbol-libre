/**
 * Crear y editar series desde el panel o la CLI. Solo datos (series.json, biblia.md, canal):
 * los personajes y escenarios nuevos se crean por código o por datos (characters.json).
 * Nunca se borra ni se sobrescribe una serie existente.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../pipeline/lib/project';
import { catalog } from './catalog';
import { CHANNELS_DIR, loadChannel } from './channels';
import { loadGenres } from './genres';
import { loadVoicePool } from './writer';
import type { SeriesDef } from '../../src/engine/types';
import { archivedEntry, loadArchive, saveArchive, type ArchiveEntry } from '../../pipeline/lib/series-archive';
import { listProductions } from './production';
import { loadIdeas } from './batch';

export interface NewSeries { id: string; title: string; subtitle?: string; look: string; genre: string; channel: string; narratorVoice: string; by: string }

const writeAtomic = (f: string, data: unknown) => {
  fs.writeFileSync(f + '.tmp', JSON.stringify(data, null, 2) + '\n');
  fs.renameSync(f + '.tmp', f);
};

export function checkNewSeries(n: NewSeries): string[] {
  const e: string[] = [];
  if (!/^[a-z0-9][a-z0-9-]{2,40}$/.test(n.id ?? '')) e.push('Identificador: 3–41 caracteres en minúsculas, números y guiones.');
  else if (fs.existsSync(path.join(ROOT, 'series', n.id))) e.push(`Ya existe la serie ${n.id}: no se sobrescribe.`);
  if (!n.title?.trim()) e.push('Falta el título.');
  if (!catalog().looks.includes(n.look as never)) e.push(`Estilo visual desconocido (${catalog().looks.join(', ')}).`);
  if (!loadGenres().genres[n.genre]) e.push(`Género desconocido (${Object.keys(loadGenres().genres).join(', ')}).`);
  if (!loadVoicePool()[n.narratorVoice]) e.push('La voz del narrador debe ser una de config/voices.json (voces con derechos verificados).');
  try {
    loadChannel(n.channel);
  } catch {
    e.push(`No existe el canal ${n.channel}.`);
  }
  if (!n.by || n.by.trim().length < 2) e.push('Indica quién crea la serie.');
  return e;
}

export function createSeries(n: NewSeries): { series: string; files: string[] } {
  const errs = checkNewSeries(n);
  if (errs.length) throw new Error(errs.join(' '));
  const v = loadVoicePool()[n.narratorVoice];
  const dir = path.join(ROOT, 'series', n.id);
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'episodes'), { recursive: true });
  const def: SeriesDef & { genre: string; createdBy: string; createdAt: string } = {
    id: n.id,
    title: n.title.trim().slice(0, 80),
    ...(n.subtitle ? { subtitle: n.subtitle.trim().slice(0, 120) } : {}),
    fps: 30,
    width: 1080,
    height: 1920,
    language: 'es',
    genre: n.genre,
    style: { look: n.look, subtitleFont: 'Oswald' },
    cast: {
      narrador: {
        name: 'Narración',
        voice: { provider: 'elevenlabs', voiceId: v.voiceId, model: v.model ?? 'eleven_v3', settings: { stability: 0.5, similarity_boost: 0.8, use_speaker_boost: true } },
        fx: 'narrator',
      } as SeriesDef['cast'][string],
    },
    createdBy: n.by.trim(),
    createdAt: new Date().toISOString(),
  };
  writeAtomic(path.join(dir, 'series.json'), def);
  const bible = path.join(dir, 'biblia.md');
  if (!fs.existsSync(bible))
    fs.writeFileSync(bible, `# Biblia — ${def.title}\n\n> Creada desde el panel por ${n.by.trim()}. Complétala antes de escribir guiones (skill art-director).\n\n## Premisa\n\n(sin definir)\n\n## Reglas del universo\n\n(sin definir)\n\n## Personajes\n\nNarración: voz «${v.label}».\n\n## Estilo visual\n\nLook \`${n.look}\`. Cartoon 2D con contorno negro grueso, colores planos y sombra simple.\n\n## Lo que no se hace\n\n- 3D, anime, fotorrealismo, presentaciones de imágenes estáticas.\n`);
  // Añade la serie al canal (sin tocar nada más del canal).
  const chFile = path.join(CHANNELS_DIR, `${n.channel}.json`);
  const ch = JSON.parse(fs.readFileSync(chFile, 'utf8')) as { series: string[] };
  if (!ch.series.includes(n.id)) {
    ch.series.push(n.id);
    writeAtomic(chFile, ch);
  }
  const rel = (f: string) => path.relative(ROOT, f).split(path.sep).join('/');
  return { series: n.id, files: [rel(path.join(dir, 'series.json')), rel(bible), rel(chFile)] };
}

/** Edita solo la identidad (título, subtítulo, género, look). El reparto y las voces no se tocan aquí. */
export function editSeriesIdentity(id: string, patch: { title?: string; subtitle?: string; genre?: string; look?: string }, by: string): SeriesDef {
  if (!by || by.trim().length < 2) throw new Error('Indica quién edita la serie.');
  const f = path.join(ROOT, 'series', id, 'series.json');
  if (!/^[a-z0-9-]+$/.test(id) || !fs.existsSync(f)) throw new Error('Serie inexistente.');
  const s = JSON.parse(fs.readFileSync(f, 'utf8')) as SeriesDef & { genre?: string; editedBy?: string; editedAt?: string };
  if (patch.genre !== undefined && !loadGenres().genres[patch.genre]) throw new Error('Género desconocido.');
  if (patch.look !== undefined && !catalog().looks.includes(patch.look as never)) throw new Error('Estilo visual desconocido.');
  if (patch.title !== undefined) {
    if (!patch.title.trim()) throw new Error('El título no puede quedar vacío.');
    s.title = patch.title.trim().slice(0, 80);
  }
  if (patch.subtitle !== undefined) s.subtitle = patch.subtitle.trim().slice(0, 120) || undefined;
  if (patch.genre !== undefined) s.genre = patch.genre;
  if (patch.look !== undefined) s.style = { ...(s.style ?? {}), look: patch.look };
  s.editedBy = by.trim();
  s.editedAt = new Date().toISOString();
  writeAtomic(f, s);
  return s;
}

// ---------------------------------------------------------------------------
// Archivo de series: ocultar y restaurar sin borrar nada
// ---------------------------------------------------------------------------

const seriesExists = (id: string) => /^[a-z0-9][a-z0-9-]*$/.test(id) && fs.existsSync(path.join(ROOT, 'series', id, 'series.json'));
const seriesTitle = (id: string) => {
  try {
    return String((JSON.parse(fs.readFileSync(path.join(ROOT, 'series', id, 'series.json'), 'utf8')) as { title?: string }).title ?? id);
  } catch {
    return id;
  }
};
/** Series con series.json en el repositorio, archivadas o no. */
export const allSeriesIds = () => fs.readdirSync(path.join(ROOT, 'series')).filter(seriesExists).sort();
export const activeSeriesIds = () => {
  const a = loadArchive().archived;
  return allSeriesIds().filter((s) => !a[s]);
};

const checkBy = (by: string) => {
  if (!by || by.trim().length < 2) throw new Error('Indica quién hace el cambio (nombre).');
  return by.trim().slice(0, 60);
};

/** Archiva una serie: deja de aparecer como activa y no puede gastar. Sus archivos no se tocan. */
export function archiveSeries(id: string, by: string, reason?: string): ArchiveEntry {
  const who = checkBy(by);
  if (!seriesExists(id)) throw new Error(`No existe la serie ${id}.`);
  const r = loadArchive();
  if (r.archived[id]) throw new Error(`La serie ${id} ya está archivada.`);
  const at = new Date().toISOString();
  const why = reason?.trim().slice(0, 300) || undefined;
  const e: ArchiveEntry = { series: id, title: seriesTitle(id), by: who, at, ...(why ? { reason: why } : {}) };
  r.archived[id] = e;
  r.history.push({ action: 'archivar', series: id, by: who, at, ...(why ? { reason: why } : {}) });
  saveArchive(r);
  return e;
}

/** Archiva todas las series activas. Devuelve las que archivó. */
export function archiveAllSeries(by: string, reason?: string): ArchiveEntry[] {
  checkBy(by);
  return activeSeriesIds().map((s) => archiveSeries(s, by, reason));
}

/** Restaura una serie archivada: vuelve con sus producciones, ideas y guiones tal como estaban. */
export function restoreSeries(id: string, by: string): { series: string; restoredAt: string } {
  const who = checkBy(by);
  const r = loadArchive();
  if (!r.archived[id]) throw new Error(`La serie ${id} no está archivada.`);
  if (!seriesExists(id)) throw new Error(`La carpeta de la serie ${id} ya no existe: no se puede restaurar.`);
  delete r.archived[id];
  const at = new Date().toISOString();
  r.history.push({ action: 'restaurar', series: id, by: who, at });
  saveArchive(r);
  return { series: id, restoredAt: at };
}

/** Vista de las series archivadas con lo que conservan (producciones, ideas pendientes, guiones, episodios). */
export function archivedSeriesView() {
  const r = loadArchive();
  const prods = listProductions();
  const ideas = loadIdeas();
  const count = (id: string, sub: string) => {
    const d = path.join(ROOT, 'series', id, sub);
    return fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f.endsWith('.json')).length : 0;
  };
  return {
    series: Object.values(r.archived)
      .sort((a, b) => b.at.localeCompare(a.at))
      .map((e) => ({
        ...e,
        title: seriesExists(e.series) ? seriesTitle(e.series) : e.title ?? e.series,
        exists: seriesExists(e.series),
        productions: prods.filter((p) => p.brief.series === e.series).length,
        ideasPending: ideas.filter((i) => i.series === e.series && i.status === 'pending').length,
        scripts: count(e.series, 'scripts'),
        episodes: count(e.series, 'episodes'),
      })),
    history: r.history.slice(-50).reverse(),
  };
}

export { archivedEntry };
