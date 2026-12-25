import type { LayoutObject } from "../document/layoutDocument.ts";
import { isTorreyPine } from "../props/torreyPines.ts";
import { stagingSceneryFor } from "../props/stagingScenery.ts";

const landscapeTree = /(?:^|-)(?:aster-pine-\d+-\d+|(?:duck|park)-pond-tree-\d+)$/;
const waterfrontTree = /^(?:waterfront-gardens-tree|geo-block-\d+-curb|geo-bay-tree|geo-park-tree--?\d+|geo-ridge-prop-\d+|west-ridge-tree-(?:west|east)|west-ridge-park-tree)-\d+$/;

// These saved planting slots are suitable for batching. Respect a builder's
// choice of species, including a replacement with a non-tree piece.
export function geographicTreeDefinition(item: LayoutObject) {
  if (!isTorreyPine(item.piece) && !waterfrontTree.test(item.id) && !landscapeTree.test(item.id) &&
      !/^(?:new-)?tree-\d+$/.test(item.id) && !item.id.startsWith("scene-") && !/-waterfront-slot-\d+-\d+-\d+$/.test(item.id)) return;
  const definition = stagingSceneryFor(item.piece);
  return definition?.kind === "tree" ? definition : undefined;
}

// Keep legacy placements and collision parts intact. Render with the animated
// collection, including its wind-driven distance tiers.
export function animatedTreeDefinition(item: LayoutObject) {
  const piece = item.piece === "street-tree" ? "stage-tree-birch-1"
    : item.piece === "scenic-pine" ? "stage-tree-pine-1" : item.piece;
  const tree = stagingSceneryFor(piece);
  return tree?.kind === "tree" ? tree : undefined;
}
