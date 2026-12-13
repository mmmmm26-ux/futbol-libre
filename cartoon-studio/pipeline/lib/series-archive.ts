/**
 * Series archivadas (solo lectura y bloqueo). Archivar NO mueve ni borra nada: la carpeta de la serie,
 * sus episodios, guiones, producciones, audio, ideas y gastos quedan intactos. Una serie archivada
 * desaparece del panel activo (producción, revisión, lotes, selección de series) y no puede gastar:
 * cada punto de gasto llama a `requireActiveSeries` antes de pagar.
 *
 * El registro vive en data/series-archivadas.json (no versionado: es estado del servidor, como
 * data/control.json). FACTORY_ARCHIVE_FILE permite aislarlo en las pruebas.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './project';

export interface ArchiveEntry { series: string; title?: string; by: string; at: string; reason?: string }
export interface ArchiveEvent { action: 'archivar' | 'restaurar'; series: string; by: string; at: string; reason?: string }
export interface ArchiveRegistry { archived: Record<string, ArchiveEntry>; history: ArchiveEvent[] }

export const archiveFile = () => (process.env.FACTORY_ARCHIVE_FILE ? path.resolve(ROOT, process.env.FACTORY_ARCHIVE_FILE) : path.join(ROOT, 'data', 'series-archivadas.json'));

export function loadArchive(): ArchiveRegistry {
  const f = archiveFile();
  if (!fs.existsSync(f)) return { archived: {}, history: [] };
  // Un registro ilegible no se ignora en silencio: sin él no se sabe qué series no deben gastar.
  const r = JSON.parse(fs.readFileSync(f, 'utf8')) as Partial<ArchiveRegistry>;
  return { archived: r.archived ?? {}, history: r.history ?? [] };
}

export function saveArchive(r: ArchiveRegistry) {
  const f = archiveFile();
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f + '.tmp', JSON.stringify(r, null, 2) + '\n');
  fs.renameSync(f + '.tmp', f);
}

export const archivedEntry = (series: string): ArchiveEntry | null => loadArchive().archived[series] ?? null;
export const isSeriesArchived = (series: string) => !!archivedEntry(series);

/** Lanza SERIE_ARCHIVADA si la serie está archivada. Se llama antes de cualquier gasto o producción. */
export function requireActiveSeries(series: string, action = 'continuar'): void {
  const e = archivedEntry(series);
  if (e) throw new Error(`SERIE_ARCHIVADA: la serie ${series} está archivada (por ${e.by}, ${e.at.slice(0, 10)}). No se hizo ninguna llamada de pago. Restáurala desde el panel (Series → Series archivadas) antes de ${action}.`);
}
