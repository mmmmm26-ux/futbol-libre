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
