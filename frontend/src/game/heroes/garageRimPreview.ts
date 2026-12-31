import type {WrapPreview} from '../preview/garageWraps';
import { create } from 'zustand';
import type { Setup } from './wheelStudio';

type RimPreview = { id: string; setup: Setup; fitted?: boolean };
export const useGarageRimPreview = create<{
  wrap: WrapPreview | null;
  wrapBound: string | null;
  preview: RimPreview | null;
  bound: string | null;
}>(() => ({ preview: null, bound: null, wrap:null, wrapBound:null }));
