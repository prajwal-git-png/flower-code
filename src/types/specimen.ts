import type { PaletteId, RenderStyle, SpeciesId } from '../engine/species';

export interface SavedSpecimen {
  id: string;
  species: SpeciesId;
  palette: PaletteId;
  style: RenderStyle;
  seed: number;
  label: string;
  createdAt: number;
}

export interface EnsembleSlot {
  id: string;
  species: SpeciesId;
  palette: PaletteId;
  seed: number;
  muted: boolean;
}

export type AppView = 'instrument' | 'collection' | 'ensemble' | 'about';
