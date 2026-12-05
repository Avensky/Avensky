import definitions from "./stagingScenery.json" with { type: "json" };
import type { LayoutPart, Piece, V3 } from "../document/layoutDocument.ts";

export type StagingScenery = {
  id: string;
  label: string;
  kind: "prop" | "tree" | "industrial";
  urls: string[];
  node?: number;
  origin: V3;
  rawSize: V3;
  size: V3;
  parts: LayoutPart[];
};

export const stagingScenery = definitions as StagingScenery[];
const byPiece = new Map(stagingScenery.map(definition => [definition.id, definition]));
export const stagingSceneryFor = (piece: string) => byPiece.get(piece);

export const stagingSceneryPieces: Piece[] = stagingScenery.map(definition => {
  const { id, label, kind, size, parts } = definition;
  return {
    id, label, size,
    source: definition.urls[0],
    category: kind === "tree" ? "greenery" : kind === "industrial" ? "structures" : "props",
    collection: kind === "tree" ? "Staging trees" : kind === "industrial" ? "Staging refinery" : "Staging city props",
    description: kind === "tree" ? "Animated tree with a prototype trunk collider"
      : parts.length ? "Staging model with simplified collisions" : "Decorative staging model",
    color: kind === "tree" ? "#54794c" : "#788899",
    solid: parts.length > 0,
    parts: parts.length ? parts : [{ shape: "box", position: [0, .5, 0], size: [1, 1, 1], solid: false }],
  };
});
