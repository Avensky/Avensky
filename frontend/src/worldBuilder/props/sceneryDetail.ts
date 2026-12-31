import type { LayoutObject } from "../document/layoutDocument.ts";

import { TIMES_SQUARE_PIECE } from "./timesSquareSource.ts";
import { footprintDistance } from "../scene/transitFit.ts";

export const isCityScenery = (piece: string) =>
  piece === TIMES_SQUARE_PIECE || piece.startsWith("stage-prop-") || piece === "stage-refinery" || piece === "stage-container-ship";

// Distance to the rotated footprint keeps the refinery visible at its loading
// gate even when the camera is hundreds of metres from the model's pivot.
export const isMooredMarinaBoat = (item: { id?: string; piece?: string }) =>
  item.piece?.startsWith("stage-marina-") === true || /^(?:land-\d+-)*(?:marina-moored-|scene-cargo-berth-\d+-1$)/.test(item.id ?? "");

// The phone's close view uses the dock mesh. Separate entry and exit distances
// keep the visible tier stable while a player walks along a berth or follows a wave.
export function marinaDetailTier(distance: number, previous: number, low: boolean): number {
  if (!low && distance <= (previous === 0 ? 27 : 20)) return 0;
  const dockRange = low ? 42 : 78;
  return distance <= dockRange + (previous === 0 || previous === 1 ? 12 : 0) ? 1 : 2;
}

export function nearScenery(item: LayoutObject, camera: { x: number; y: number; z: number }, retained: boolean, low = false) {
  const range = (isMooredMarinaBoat(item) ? (low ? 85 : 180) :
    item.piece === TIMES_SQUARE_PIECE ? 260 : item.piece === "stage-refinery" || item.piece === "stage-container-ship" ? 165 : 95) + (retained ? 25 : 0);
  return footprintDistance(item, camera) <= range;
}

export const treeWindPlayback = (windMps: number) => Math.min(2.2, .4 + Math.max(0, windMps) * .095);
