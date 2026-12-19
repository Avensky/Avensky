import type { LayoutObject } from "../document/layoutDocument.ts";
import { isTorreyPine } from "../props/torreyPines.ts";
import { stagingSceneryFor } from "../props/stagingScenery.ts";

const landscapeTree = /(?:^|-)(?:aster-pine-\d+-\d+|(?:duck|park)-pond-tree-\d+)$/;
const waterfrontTree = /^(?:waterfront-gardens-tree|geo-block-\d+-curb|geo-bay-tree|geo-park-tree--?\d+|geo-ridge-prop-\d+|west-ridge-tree-(?:west|east)|west-ridge-park-tree)-\d+$/;

// These saved planting slots are suitable for batching. Respect a builder's
// choice of species, including a replacement with a non-tree piece.
export function geographicTreeDefinition(item: LayoutObject) {
  if (!item.id.startsWith(item.piece+"-") && !isTorreyPine(item.piece) && !waterfrontTree.test(item.id) && !landscapeTree.test(item.id) &&
      !/^(?:new-)?tree-\d+$/.test(item.id) && !item.id.startsWith("scene-") && !/-waterfront-slot-\d+-\d+-\d+$/.test(item.id)) return;
  const definition = stagingSceneryFor(item.piece);
  return definition?.kind === "tree" ? definition : undefined;
}
