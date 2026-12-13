/**
 * Personajes definidos por datos: series/<serie>/characters.json.
 *
 * Cada entrada describe un personaje con el rig moderno paramétrico (makeModernPerson):
 * colores, peinado, ropa, edad y, opcionalmente, una variante «uncanny» (doble inquietante).
 * `factory characters sync` genera src/characters/custom.generated.ts, que el registro
 * importa; así un personaje nuevo no exige tocar código.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../pipeline/lib/project';
import type { ModernLook } from '../../src/characters/Modern';
import { registerDataCharacters } from '../../src/engine/registry';

export interface CharacterDef {
  id: string;
  name: string;
  description: string;
  look: ModernLook;
}

const HEX = /^#[0-9a-fA-F]{6}$/;
const COLOR_KEYS = ['skin', 'skinShade', 'hair', 'hairShade', 'top', 'topShade', 'pants', 'pantsShade', 'shoeColor', 'iris', 'lip'] as const;
const ENUMS: Record<string, readonly string[]> = {
  hairStyle: ['long', 'bob', 'short', 'bun'],
  topStyle: ['sweater', 'hoodie', 'shirt'],
  shoes: ['slippers', 'sneakers'],
};

export function checkCharacter(c: CharacterDef, existing: Set<string> = new Set()): string[] {
  const e: string[] = [];
  if (!/^[a-z][a-z0-9_]{1,30}$/.test(c?.id ?? '')) e.push(`id «${c?.id}»: minúsculas, números y _ (2–31)`);
  if (existing.has(c.id)) e.push(`id «${c.id}» ya existe`);
  if (!c.name?.trim()) e.push(`${c.id}: falta name`);
  if (!c.description?.trim()) e.push(`${c.id}: falta description`);
  const l = c.look as unknown as Record<string, unknown>;
  if (!l || typeof l !== 'object') return [...e, `${c.id}: falta look`];
  for (const k of COLOR_KEYS) if (typeof l[k] !== 'string' || !HEX.test(l[k] as string)) e.push(`${c.id}: look.${k} debe ser #rrggbb`);
  for (const [k, vals] of Object.entries(ENUMS)) if (!vals.includes(l[k] as string)) e.push(`${c.id}: look.${k} ∈ ${vals.join('|')}`);
  if (typeof l.lashes !== 'boolean') e.push(`${c.id}: look.lashes booleano`);
  if (typeof l.age !== 'number' || l.age < 0 || l.age > 1) e.push(`${c.id}: look.age entre 0 y 1`);
  if (l.uncanny !== undefined && typeof l.uncanny !== 'boolean') e.push(`${c.id}: look.uncanny booleano`);
  const extra = Object.keys(l).filter((k) => !(COLOR_KEYS as readonly string[]).includes(k) && !(k in ENUMS) && !['lashes', 'age', 'uncanny'].includes(k));
  if (extra.length) e.push(`${c.id}: campos desconocidos en look: ${extra.join(', ')}`);
  return e;
}

export const charactersFile = (series: string) => path.join(ROOT, 'series', series, 'characters.json');

export function loadSeriesCharacters(series: string): CharacterDef[] {
  const f = charactersFile(series);
  return fs.existsSync(f) ? (JSON.parse(fs.readFileSync(f, 'utf8')) as CharacterDef[]) : [];
}

export function allDataCharacters(): (CharacterDef & { series: string })[] {
  const dir = path.join(ROOT, 'series');
  return fs
    .readdirSync(dir)
    .filter((s) => fs.existsSync(charactersFile(s)))
    .sort()
    .flatMap((s) => loadSeriesCharacters(s).map((c) => ({ ...c, series: s })));
}

export const GENERATED = path.join(ROOT, 'src', 'characters', 'custom.generated.ts');

/** Escribe el módulo que importa el registro. Determinista (orden por serie e id). */
export function syncCharacters(): { file: string; count: number; errors: string[] } {
  const all = allDataCharacters();
  const errors: string[] = [];
  const seen = new Set<string>(['dona_tere', 'carter', 'warren', 'lucia', 'lucia_otra']);
  for (const c of all) {
    errors.push(...checkCharacter(c, seen));
    seen.add(c.id);
  }
  if (errors.length) return { file: GENERATED, count: 0, errors };
  const entries = [...all].sort((a, b) => a.id.localeCompare(b.id));
  const body = entries
    .map((c) => `  ${JSON.stringify(c.id)}: { series: ${JSON.stringify(c.series)}, name: ${JSON.stringify(c.name)}, description: ${JSON.stringify(c.description)}, look: ${JSON.stringify(c.look)} },`)
    .join('\n');
  const src = `// GENERADO por \`npm run -s factory -- characters sync\` desde series/*/characters.json. No editar a mano.\nimport type { ModernLook } from './Modern';\n\nexport const DATA_CHARACTERS: Record<string, { series: string; name: string; description: string; look: ModernLook }> = {\n${body}\n};\n`;
  if (!fs.existsSync(GENERATED) || fs.readFileSync(GENERATED, 'utf8') !== src) fs.writeFileSync(GENERATED, src);
  // También en este proceso: compilar y validar con los personajes recién escritos sin reiniciar.
  registerDataCharacters(Object.fromEntries(entries.map((c) => [c.id, { series: c.series, name: c.name, description: c.description, look: c.look }])));
  return { file: GENERATED, count: entries.length, errors };
}

/**
 * Registra en este proceso los personajes por datos que hay en disco, sin escribir nada.
 * Un proceso de larga vida (el panel) ve así los personajes añadidos por otro proceso (la consola).
 */
export function loadCharactersFromDisk(): string[] {
  const all = allDataCharacters();
  const seen = new Set<string>(['dona_tere', 'carter', 'warren', 'lucia', 'lucia_otra']);
  const ok = all.filter((c) => {
    const bad = checkCharacter(c, seen).length > 0;
    seen.add(c.id);
    return !bad;
  });
  return registerDataCharacters(Object.fromEntries(ok.map((c) => [c.id, { series: c.series, name: c.name, description: c.description, look: c.look }])));
}

/** Añade personajes a una serie (validados) y regenera el módulo. */
export function addCharacters(series: string, defs: CharacterDef[]): string[] {
  const current = loadSeriesCharacters(series);
  const existing = new Set([...allDataCharacters().map((c) => c.id), 'dona_tere', 'carter', 'warren', 'lucia', 'lucia_otra']);
  const errors = defs.flatMap((d) => checkCharacter(d, existing));
  if (errors.length) return errors;
  fs.writeFileSync(charactersFile(series), JSON.stringify([...current, ...defs], null, 2) + '\n');
  // syncCharacters los registra también en este proceso: la compilación definitiva del guion los necesita sin reiniciar.
  return syncCharacters().errors;
}
