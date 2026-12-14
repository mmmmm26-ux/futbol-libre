/**
 * Registro de objetos narrativos. Parte del módulo generado (lo que ve Remotion al renderizar)
 * y admite registrar objetos nuevos en el mismo proceso (`registerObjects`): así un objeto
 * recién añadido sirve para compilar y validar sin reiniciar la fábrica.
 */
import { DATA_OBJECTS } from './objects.generated';
import type { DataObject } from './types';

export const OBJECTS: Record<string, DataObject> = { ...DATA_OBJECTS };

export function registerObjects(defs: DataObject[]): void {
  for (const d of defs) OBJECTS[d.id] = d;
}

export function unregisterObjects(ids: string[]): void {
  for (const id of ids) delete OBJECTS[id];
}

/** Objetos que puede usar una serie: los suyos y los comunes. */
export const objectsForSeries = (series: string) => Object.values(OBJECTS).filter((o) => o.series === series || o.series === '_comun');
