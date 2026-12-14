/**
 * Antes de empaquetar Remotion, regenera los módulos de personajes y objetos definidos por datos
 * (src/characters/custom.generated.ts y src/objects/objects.generated.ts) desde los JSON de cada
 * serie. Remotion no lee el disco: si el módulo quedara desactualizado (un personaje recién
 * añadido, una actualización que trajo la versión del repositorio), el render fallaría con
 * «personaje no registrado». Solo escribe si cambió; con datos inválidos avisa y no toca nada.
 */
export async function syncDataRegistries(): Promise<string[]> {
  const { syncCharacters } = await import('../../factory/lib/characters');
  const { syncObjects } = await import('../../factory/lib/objects');
  const errors = [...syncCharacters().errors.map((e) => `personajes: ${e}`), ...syncObjects().errors.map((e) => `objetos: ${e}`)];
  for (const e of errors) console.warn(`⚠ ${e} (no se regeneró ese registro)`);
  return errors;
}
