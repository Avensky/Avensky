import type {southBaySource} from './southBayCorridors.ts';

export type HStreetProfile = {
  roadId: string;
  changedRows: number[];
  maximumHeightChange: number;
};

export function applyHStreetCrossing<T extends typeof southBaySource>(source: T): T & {hStreetProfile: HStreetProfile[]};
