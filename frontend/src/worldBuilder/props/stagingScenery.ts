import { torreyPinePieces } from "./torreyPines.ts";
import { timesSquareScenery } from "./stagingCityBackdrop.ts";
import definitions from "./stagingScenery.json" with { type: "json" };
import { stagingCraftModels } from "../../vehicles/stagingCraftModels.ts";
import type { LayoutPart, Piece, V3 } from "../document/layoutDocument.ts";

export type StagingScenery = {
  id: string;
  label: string;
  kind: "prop" | "tree" | "industrial" | "aircraft" | "boat" | "cargo" | "backdrop";
  urls: string[];
  node?: number;
  origin: V3;
  rawSize: V3;
  size: V3;
  parts: LayoutPart[];
};

const collections: Record<StagingScenery["kind"], string> = {
  backdrop: "Staging city backdrops",
  prop: "Staging city props",
  tree: "Staging trees",
  industrial: "Staging refinery",
  aircraft: "Staging aircraft",
  boat: "Staging boats and ships",
  cargo: "Staging dock props",
};

export const stagingScenery: StagingScenery[] = [
  ...definitions as StagingScenery[],
  timesSquareScenery,
  ...stagingCraftModels.map(model => ({
    id: model.placement.id,
    kind: model.placement.kind as StagingScenery["kind"],
    origin: model.placement.origin as V3,
    rawSize: model.placement.rawSize as V3,
    size: model.placement.size as V3,
    label: model.label,
    urls: model.urls ?? [model.url],
    parts: (model.parts ?? []) as LayoutPart[],
  })),
];
const sceneryPieces = [...stagingScenery, ...torreyPinePieces];
const byPiece = new Map(sceneryPieces.map(definition => [definition.id, definition]));
export const stagingSceneryFor = (piece: string) => byPiece.get(piece);

export const stagingSceneryPieces: Piece[] = sceneryPieces.map(definition => {
  const { id, label, kind, size, parts } = definition;
  const solid = parts.some(part => part.solid !== false);
  return {
    id, label, size,
    source: definition.urls[0],
    category: kind === "tree" ? "greenery" : (kind === "industrial" || kind === "backdrop") ? "structures" : kind === "boat" ? "boats" : "props",
    collection: definition.urls.length ? collections[kind] : "Coastal trees",
    description: id==="stage-prop-4" ? "Manual placement · 74 m play collection. Use Neighborhood parks for individual pieces."
      : id==="stage-prop-5" ? "Manual placement · 69 m plant strip. Use Planting for individual shrubs and continuous hedges."
      : (id==="stage-tree-pine-2" || id==="stage-tree-spruce-2") ? "Lake Aster ridge tree" : kind === "backdrop" ? "Decorative city streets and skyline · no road or building collision"
      : kind === "tree" ? "Animated tree with a prototype trunk collider"
      : solid ? "Staging model with simplified collisions" : "Decorative staging model",
    color: kind === "tree" ? "#54794c" : "#788899",
    solid,
    parts: parts.length ? parts : [{ shape: "box", position: [0, .5, 0], size: [1, 1, 1], solid: false }],
  };
});
