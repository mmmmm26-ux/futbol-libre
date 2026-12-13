/**
 * Objetos narrativos definidos por datos: config/objects.json (comunes) y
 * series/<serie>/objects.json (propios de la serie). Igual que los personajes por datos:
 * se validan, `factory objects sync` genera src/objects/objects.generated.ts (lo que ve
 * Remotion) y se registran en el mismo proceso para compilar sin reiniciar.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../pipeline/lib/project';
import { SETS } from '../../src/engine/registry';
import { OBJECTS, registerObjects } from '../../src/objects/registry';
import { objectVars } from '../../src/objects/NarrativeObject';
import { OBJECT_KINDS, type DataObject, type ObjectDef, type ObjectLook } from '../../src/objects/types';

const HEX = /^#[0-9a-fA-F]{6}$/;
const COLOR_KEYS = ['color', 'shade', 'accent', 'ink', 'postColor'] as const;
const COMMON = path.join(ROOT, 'config', 'objects.json');
export const GENERATED_OBJECTS = path.join(ROOT, 'src', 'objects', 'objects.generated.ts');
export const objectsFile = (series: string) => path.join(ROOT, 'series', series, 'objects.json');

function checkLook(id: string, where: string, l: Partial<ObjectLook>): string[] {
  const e: string[] = [];
  if (!l || typeof l !== 'object') return [`${id}: ${where} debe ser un objeto`];
  for (const k of COLOR_KEYS) if (l[k] !== undefined && !HEX.test(String(l[k]))) e.push(`${id}: ${where}.${k} debe ser #rrggbb`);
  for (const tx of [...(l.texts ?? []), ...(l.under?.texts ?? [])]) {
    if (!tx || typeof tx.text !== 'string' || typeof tx.x !== 'number' || typeof tx.y !== 'number') e.push(`${id}: ${where}.texts necesita {text, x, y}`);
    else if (tx.color && !HEX.test(tx.color)) e.push(`${id}: ${where}.texts «${tx.text}»: color #rrggbb`);
  }
  if (l.under && !HEX.test(l.under.color ?? '')) e.push(`${id}: ${where}.under.color #rrggbb`);
  for (const k of ['aged', 'peel', 'sepia'] as const) if (l[k] !== undefined && (typeof l[k] !== 'number' || l[k]! < 0 || l[k]! > 1)) e.push(`${id}: ${where}.${k} entre 0 y 1`);
  if (l.pose && !['folded', 'hanging', 'tied', 'flat'].includes(l.pose)) e.push(`${id}: ${where}.pose ∈ folded|hanging|tied|flat`);
  if (l.receiver && !['on', 'off'].includes(l.receiver)) e.push(`${id}: ${where}.receiver ∈ on|off`);
  if (l.shape && !['arrow-left', 'arrow-right', 'rect'].includes(l.shape)) e.push(`${id}: ${where}.shape ∈ arrow-left|arrow-right|rect`);
  if (l.bleed !== undefined && (typeof l.bleed !== 'number' || l.bleed < 0 || l.bleed > 1)) e.push(`${id}: ${where}.bleed entre 0 y 1`);
  if (l.part && l.part !== 'receiver') e.push(`${id}: ${where}.part ∈ receiver`);
  if (l.grip && !['top', 'center'].includes(l.grip)) e.push(`${id}: ${where}.grip ∈ top|center`);
  return e;
}

export function checkObject(o: ObjectDef, existing: Set<string> = new Set()): string[] {
  const e: string[] = [];
  if (!/^[a-z][a-z0-9_]{1,40}$/.test(o?.id ?? '')) return [`id «${o?.id}»: minúsculas, números y _ (2–41)`];
  if (existing.has(o.id)) e.push(`id «${o.id}» ya existe`);
  if (!o.name?.trim()) e.push(`${o.id}: falta name`);
  if (!o.description?.trim()) e.push(`${o.id}: falta description`);
  if (!OBJECT_KINDS.includes(o.kind)) e.push(`${o.id}: kind ∈ ${OBJECT_KINDS.join('|')}`);
  if (!o.size || !(o.size.w > 0) || !(o.size.h > 0) || o.size.w > 3000 || o.size.h > 3000) e.push(`${o.id}: size {w, h} entre 1 y 3000`);
  if (o.anchor && !['bottom', 'center'].includes(o.anchor)) e.push(`${o.id}: anchor ∈ bottom|center`);
  e.push(...checkLook(o.id, 'look', o.look));
  for (const [st, l] of Object.entries(o.states ?? {})) {
    if (!/^[a-z0-9_]{1,30}$/.test(st)) e.push(`${o.id}: estado «${st}»: minúsculas, números y _`);
    e.push(...checkLook(o.id, `states.${st}`, l));
  }
  if (o.defaultState && !o.states?.[o.defaultState]) e.push(`${o.id}: defaultState «${o.defaultState}» no está en states`);
  for (const s of o.sets ?? []) if (!SETS[s]) e.push(`${o.id}: el set «${s}» no existe (${Object.keys(SETS).join(', ')})`);
  if (o.home) {
    const set = SETS[o.home.set];
    if (!set) e.push(`${o.id}: home.set «${o.home.set}» no existe`);
    else if (o.home.mark && !set.marks?.[o.home.mark]) e.push(`${o.id}: home.mark «${o.home.mark}» no existe en ${o.home.set}`);
    if (o.sets?.length && !o.sets.includes(o.home.set)) e.push(`${o.id}: home.set debe estar en sets`);
  }
  if (o.vars && (typeof o.vars !== 'object' || Object.values(o.vars).some((v) => typeof v !== 'string'))) e.push(`${o.id}: vars: {clave: "texto"}`);
  if (o.holdScale !== undefined && !(o.holdScale > 0 && o.holdScale <= 5)) e.push(`${o.id}: holdScale entre 0 y 5`);
  if (o.focus && !(o.focus.w > 0 && o.focus.h > 0)) e.push(`${o.id}: focus {x, y, w, h} con w y h > 0`);
  if (o.keywords && (!Array.isArray(o.keywords) || o.keywords.some((k) => typeof k !== 'string' || k.trim().length < 2))) e.push(`${o.id}: keywords: lista de palabras`);
  return e;
}

const readList = (f: string): ObjectDef[] => (fs.existsSync(f) ? (JSON.parse(fs.readFileSync(f, 'utf8')) as ObjectDef[]) : []);

export const loadSeriesObjects = (series: string): ObjectDef[] => readList(objectsFile(series));

/** Todos los objetos por datos: comunes y de cada serie (orden determinista). */
export function allDataObjects(): DataObject[] {
  const dir = path.join(ROOT, 'series');
  const out: DataObject[] = readList(COMMON).map((o) => ({ ...o, series: '_comun' }));
  for (const s of fs.readdirSync(dir).filter((x) => fs.existsSync(objectsFile(x))).sort()) out.push(...loadSeriesObjects(s).map((o) => ({ ...o, series: s })));
  return out;
}

/** Valida todo y escribe el módulo generado; registra los objetos en este proceso. */
export function syncObjects(): { file: string; count: number; errors: string[] } {
  const all = allDataObjects();
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const o of all) {
    errors.push(...checkObject(o, seen).map((e) => `${o.series}: ${e}`));
    seen.add(o.id);
  }
  if (errors.length) return { file: GENERATED_OBJECTS, count: 0, errors };
  const entries = [...all].sort((a, b) => a.id.localeCompare(b.id));
  const body = entries.map((o) => `  ${JSON.stringify(o.id)}: ${JSON.stringify(o)},`).join('\n');
  const src = `// GENERADO por \`npm run -s factory -- objects sync\` desde config/objects.json y series/*/objects.json. No editar a mano.\nimport type { DataObject } from './types';\n\nexport const DATA_OBJECTS: Record<string, DataObject> = {\n${body}\n};\n`;
  if (!fs.existsSync(GENERATED_OBJECTS) || fs.readFileSync(GENERATED_OBJECTS, 'utf8') !== src) fs.writeFileSync(GENERATED_OBJECTS, src);
  registerObjects(entries);
  return { file: GENERATED_OBJECTS, count: entries.length, errors };
}

/** Registra en este proceso los objetos válidos que hay en disco, sin escribir nada. */
export function loadObjectsFromDisk(): string[] {
  const seen = new Set<string>();
  const ok = allDataObjects().filter((o) => {
    const bad = checkObject(o, seen).length > 0;
    seen.add(o.id);
    return !bad;
  });
  registerObjects(ok);
  return ok.map((o) => o.id);
}

/** Añade objetos a una serie (validados), regenera el módulo y los deja disponibles en este proceso. */
export function addObjects(series: string, defs: ObjectDef[]): string[] {
  if (!fs.existsSync(path.join(ROOT, 'series', series))) return [`No existe la serie ${series}.`];
  const existing = new Set(Object.keys(OBJECTS));
  const errors = defs.flatMap((d) => checkObject(d, existing));
  if (errors.length) return errors;
  fs.writeFileSync(objectsFile(series), JSON.stringify([...loadSeriesObjects(series), ...defs], null, 2) + '\n');
  return syncObjects().errors;
}

/** Catálogo compacto para el guionista y el director: qué objetos existen para la serie. */
export function objectsForPrompt(series: string): string {
  const list = Object.values(OBJECTS).filter((o) => o.series === series || o.series === '_comun');
  if (!list.length) return '';
  return list
    .map((o) => `- ${o.id} (${o.kind}): ${o.name} — ${o.description}${o.states ? ` Estados: ${Object.keys(o.states).join(', ')}.` : ''}${o.holdable ? ' Se puede sostener.' : ''}${o.sets?.length ? ` Sets: ${o.sets.join(', ')}.` : ''}${o.home ? ` Lugar: ${o.home.set}${o.home.mark ? '@' + o.home.mark : ''}.` : ''}`)
    .join('\n');
}
