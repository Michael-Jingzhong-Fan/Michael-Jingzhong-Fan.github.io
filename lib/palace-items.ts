import type { Memory } from './contracts';
/** A spatial representation is not a persisted memory entry or a second webpage. */
export type PalaceItem = Pick<Memory, 'id' | 'title' | 'imageUrl' | 'note' | 'room'> & {
  subtitle?: string;
};
