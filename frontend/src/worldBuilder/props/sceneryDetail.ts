import type { LayoutObject } from "../document/layoutDocument.ts";

import { timesSquareScenery } from "./stagingCityBackdrop.ts";
import { footprintDistance } from "../scene/transitFit.ts";

export const isCityScenery = (piece: string) =>
  piece === timesSquareScenery.id || piece.startsWith("stage-prop-") || piece === "stage-refinery" || piece === "stage-container-ship";

// Distance to the rotated footprint keeps the refinery visible at its loading
// gate even when the camera is hundreds of metres from the model's pivot.
export function nearScenery(item: LayoutObject, camera: { x: number; y: number; z: number }, retained: boolean) {
  const range = (item.piece === timesSquareScenery.id ? 260 : item.piece === "stage-refinery" || item.piece === "stage-container-ship" ? 165 : 95) + (retained ? 25 : 0);
  return footprintDistance(item, camera) <= range;
}

export const treeWindPlayback = (windMps: number) => Math.min(2.2, .4 + Math.max(0, windMps) * .095);
