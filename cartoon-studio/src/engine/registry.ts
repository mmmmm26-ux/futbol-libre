/** Registro de sets y personajes disponibles para los episodios JSON. */
import type React from 'react';
import { DonaTere, type CharacterRenderProps } from '../characters/DonaTere';
import { Carter, Warren } from '../characters/Gentleman';
import type { SetModule } from '../sets/common';
import { PupuseriaInterior } from '../sets/PupuseriaInterior';
import { VillageNight } from '../sets/VillageNight';
import { SwampCemetery } from '../sets/SwampCemetery';
import { TombStairs } from '../sets/TombStairs';

export const SETS: Record<string, SetModule> = {
  [PupuseriaInterior.id]: PupuseriaInterior,
  [VillageNight.id]: VillageNight,
  [SwampCemetery.id]: SwampCemetery,
  [TombStairs.id]: TombStairs,
};

export const CHARACTERS: Record<string, React.FC<CharacterRenderProps>> = {
  dona_tere: DonaTere,
  carter: Carter,
  warren: Warren,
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
};
