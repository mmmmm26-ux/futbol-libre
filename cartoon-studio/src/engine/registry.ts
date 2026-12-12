/** Registro de sets y personajes disponibles para los episodios JSON. */
import type React from 'react';
import { DonaTere, type CharacterRenderProps } from '../characters/DonaTere';
import type { SetModule } from '../sets/common';
import { PupuseriaInterior } from '../sets/PupuseriaInterior';
import { VillageNight } from '../sets/VillageNight';

export const SETS: Record<string, SetModule> = {
  [PupuseriaInterior.id]: PupuseriaInterior,
  [VillageNight.id]: VillageNight,
};

export const CHARACTERS: Record<string, React.FC<CharacterRenderProps>> = {
  dona_tere: DonaTere,
};
