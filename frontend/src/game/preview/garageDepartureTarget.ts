/** Identity confirmed for one garage departure. Rendering must not replace
 * this expectation with whichever player/model happens to arrive later. */
export type GarageDepartureTarget = {
  worldId: number;
  map: string;
  playerId: string;
  vehicle: string;
  ownerId: string;
  roadView?: true;
  walking?: boolean;
  origin?: string;
  careerId?: string | null;
};
