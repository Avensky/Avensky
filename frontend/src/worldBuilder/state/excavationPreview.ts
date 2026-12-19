import { create } from 'zustand';
import type { LayoutObject, V3, WorldLayout } from '../document/layoutDocument';
import type { excavateRoute } from '../generation/excavation';
import type { StreetAccessConnection } from '../generation/streetAccess';

/** A landscape review shows the full material pass, including water. */
export const useValleyPreview = create<{ preview: { base: WorldLayout; doc: WorldLayout; addedPieces?: LayoutObject[]; driveway?: StreetAccessConnection } | null }>(() => ({ preview: null }));

export type ExcavationPreview = ReturnType<typeof excavateRoute> & { base: WorldLayout; points?: V3[] };
export const useExcavationPreview = create<{ preview: ExcavationPreview | null }>(() => ({ preview: null }));
