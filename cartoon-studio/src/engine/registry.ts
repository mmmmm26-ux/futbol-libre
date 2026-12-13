/** Registro de sets y personajes disponibles para los episodios JSON. */
import type React from 'react';
import { DonaTere, type CharacterRenderProps } from '../characters/DonaTere';
import { Carter, Warren } from '../characters/Gentleman';
import { Lucia, LuciaOtra, makeModernPerson } from '../characters/Modern';
import { DATA_CHARACTERS } from '../characters/custom.generated';
import type { SetModule } from '../sets/common';
import { PupuseriaInterior } from '../sets/PupuseriaInterior';
import { VillageNight } from '../sets/VillageNight';
import { SwampCemetery } from '../sets/SwampCemetery';
import { TombStairs } from '../sets/TombStairs';
import { ApartmentNight } from '../sets/ApartmentNight';
import { PeepholeView } from '../sets/PeepholeView';
import { CaminoRural } from '../sets/CaminoRural';

export const SETS: Record<string, SetModule> = {
  [PupuseriaInterior.id]: PupuseriaInterior,
  [VillageNight.id]: VillageNight,
  [SwampCemetery.id]: SwampCemetery,
  [TombStairs.id]: TombStairs,
  [ApartmentNight.id]: ApartmentNight,
  [PeepholeView.id]: PeepholeView,
  [CaminoRural.id]: CaminoRural,
};

export const CHARACTERS: Record<string, React.FC<CharacterRenderProps>> = {
  dona_tere: DonaTere,
  carter: Carter,
  warren: Warren,
  lucia: Lucia,
  lucia_otra: LuciaOtra,
};

/** Metadatos de personajes para encuadres automáticos y para la biblioteca. */
export interface CharacterMeta {
  name: string;
  description: string;
  /** Altura de la cabeza (centro de los ojos) en unidades del rig, negativa hacia arriba. */
  headY: number;
  /** Altura total aproximada (con sombrero) en unidades del rig. */
  height: number;
  series: string[];
}

export const CHARACTER_META: Record<string, CharacterMeta> = {
  dona_tere: {
    name: 'Doña Tere',
    description: 'Pupusera salvadoreña de mediana edad, delantal, trenza; expresiva y trabajadora.',
    headY: -960,
    height: 1250,
    series: ['dona-tere'],
  },
  carter: {
    name: 'Randolph Carter',
    description: 'Narrador de 1920: gabardina beige, fedora, bigote fino, corbata roja.',
    headY: -1068,
    height: 1330,
    series: ['voz-tumba'],
  },
  warren: {
    name: 'Harley Warren',
    description: 'Erudito ocultista de 1920: abrigo negro, bombín, anteojos redondos, barba gris.',
    headY: -1068,
    height: 1330,
    series: ['voz-tumba'],
  },
  lucia: {
    name: 'Lucía',
    description: 'Veinteañera que vive sola: pelo largo negro, suéter mostaza de dormir, pantuflas. Rig moderno (makeModernPerson).',
    headY: -1066,
    height: 1240,
    series: ['tres-diecisiete'],
  },
  lucia_otra: {
    name: 'La otra Lucía',
    description: 'Doble de Lucía: misma ropa y cara, sin brillo en los ojos, pupilas mínimas, piel apagada, sonrisa fija y no parpadea.',
    headY: -1066,
    height: 1240,
    series: ['tres-diecisiete'],
  },
};

/**
 * Registra personajes definidos por datos (rig moderno). Se usa al cargar el módulo generado y
 * también justo después de añadir personajes nuevos (factory/lib/characters.ts → addCharacters),
 * para que estén disponibles en el MISMO proceso sin reiniciar (compilación y validación finales).
 */
export function registerDataCharacters(defs: Record<string, { series: string; name: string; description: string; look: Parameters<typeof makeModernPerson>[0] }>): string[] {
  const added: string[] = [];
  for (const [id, c] of Object.entries(defs)) {
    if (CODE_CHARACTERS.has(id)) continue; // los de código tienen prioridad
    CHARACTERS[id] = makeModernPerson(c.look);
    CHARACTER_META[id] = { name: c.name, description: c.description, headY: -1066, height: 1240, series: [c.series] };
    added.push(id);
  }
  return added;
}
const CODE_CHARACTERS = new Set(Object.keys(CHARACTERS));
// Personajes definidos por datos (series/*/characters.json → custom.generated.ts).
registerDataCharacters(DATA_CHARACTERS);

