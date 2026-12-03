import { create } from 'zustand';
import type { WorldLayout } from '../document/layoutDocument';
import type { excavateRoute } from '../generation/excavation';

/** A landscape review shows the full material pass, including water. */
export const useValleyPreview = create<{ preview: { base: WorldLayout; doc: WorldLayout } | null }>(() => ({ preview: null }));

export type ExcavationPreview = ReturnType<typeof excavateRoute> & { base: WorldLayout };
export const useExcavationPreview = create<{ preview: ExcavationPreview | null }>(() => ({ preview: null }));
