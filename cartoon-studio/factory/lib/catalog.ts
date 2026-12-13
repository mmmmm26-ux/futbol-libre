/**
 * Catálogo del motor: qué personajes, acciones, expresiones, objetos, sets, overlays,
 * transiciones y efectos de voz existen realmente. Lo usan el validador, el compilador
 * de guiones, la biblioteca y el panel. Se lee del código, no de una lista manual,
 * para que nunca se desincronice.
 */
import { ACTIONS } from '../../src/characters/actions';
import { PROP_NAMES } from '../../src/characters/props';
import { EXPRESSIONS } from '../../src/characters/rig';
import { LOOKS } from '../../src/engine/Episode';
import { OVERLAYS } from '../../src/engine/overlays';
import { CHARACTERS, CHARACTER_META, SETS } from '../../src/engine/registry';
import { VOICE_FX } from '../../pipeline/lib/ffmpeg';
import { OBJECTS } from '../../src/objects/registry';

export const TRANSITIONS = ['cut', 'fade', 'flash', 'iris', 'whip', 'zoomBlur'] as const;
export const GRADES = ['none', 'freeze', 'cold', 'eerie', 'blood', 'void'] as const;
export const SUBTITLE_POSITIONS = ['bottom', 'top', 'center', 'none'] as const;
export const EASES = ['linear', 'in', 'out', 'inOut', 'back', 'elastic', 'step'] as const;
export const CHOICE_ICONS = ['tile', 'run', 'stairs', 'slab', 'door', 'room'] as const;

export function catalog() {
  return {
    characters: Object.keys(CHARACTERS).map((id) => ({ id, ...(CHARACTER_META[id] ?? { name: id, description: '', headY: -1000, height: 1300, series: [] }) })),
    actions: Object.keys(ACTIONS),
    expressions: Object.keys(EXPRESSIONS),
    props: [...PROP_NAMES],
    /** Objetos narrativos por datos (se sostienen con hold "obj:<id>[@estado]" y se colocan en sets). */
    objects: Object.values(OBJECTS).map((o) => ({ id: o.id, name: o.name, kind: o.kind, series: o.series, description: o.description, states: Object.keys(o.states ?? {}), sets: o.sets ?? [], holdable: !!o.holdable, home: o.home ?? null })),
    sets: Object.values(SETS).map((s) => ({
      id: s.id,
      width: s.width,
      height: s.height,
      description: s.description ?? '',
      stateKeys: s.stateKeys ?? [],
      eventKeys: s.eventKeys ?? [],
      marks: s.marks ?? {},
      cameras: s.cameras ?? {},
    })),
    overlays: Object.keys(OVERLAYS),
    transitions: [...TRANSITIONS],
    grades: [...GRADES],
    looks: Object.keys(LOOKS),
    voiceFx: Object.keys(VOICE_FX),
    choiceIcons: [...CHOICE_ICONS],
  };
}
export type Catalog = ReturnType<typeof catalog>;
