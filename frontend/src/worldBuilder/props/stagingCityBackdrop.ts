import type { LayoutPart, V3 } from "../document/layoutDocument.ts";
import { timesSquareFit } from "../models/timesSquareFit.mjs";

import { TIMES_SQUARE_PIECE, timesSquareModel } from "./timesSquareSource.ts";

// Bounding boxes identify the structures on the editor plan. Rendering the
// street fallback and installing collisions both use the measured triangles.
const { origin, rawSize, size } = timesSquareFit.source;
const parts: LayoutPart[] = timesSquareFit.buildings.map(({ min, max }) => ({
  shape: "box", solid: false,
  position: min.map((low, axis) => (low + max[axis]) / (2 * size[axis])) as V3,
  size: min.map((low, axis) => (max[axis] - low) / size[axis]) as V3,
}));

export const timesSquareScenery = {
  id: TIMES_SQUARE_PIECE,
  label: timesSquareModel.label,
  kind: "backdrop" as const,
  urls: [timesSquareModel.url],
  origin, rawSize, size, parts,
};
