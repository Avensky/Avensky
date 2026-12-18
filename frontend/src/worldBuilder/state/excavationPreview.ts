import { create } from 'zustand';
import type { LayoutObject, V3, WorldLayout } from '../document/layoutDocument';
import type { excavateRoute } from '../generation/excavation';

export type RetailDriver = {
  item: LayoutObject; center: V3;
  onMove: (refresh: () => void) => () => void;
  pose: () => { x: number; z: number; yaw: number };
};

/** A landscape review shows the full material pass, including water. */
export const useValleyPreview = create<{ preview: { base: WorldLayout; doc: WorldLayout; addedPieces?: LayoutObject[]; retail?: { driver?: RetailDriver } } | null }>(() => ({ preview: null }));

export type ExcavationPreview = ReturnType<typeof excavateRoute> & { base: WorldLayout; points?: V3[] };
export const useExcavationPreview = create<{ preview: ExcavationPreview | null }>(() => ({ preview: null }));
