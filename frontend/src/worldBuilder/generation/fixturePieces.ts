import { destructionDefaults, type DestructionSettings } from "../../combat/destruction.ts";
import type { LayoutObject, Piece, V3 } from "../document/layoutDocument.ts";

export const guideMarker: Piece = {
  id: "pass-marker",
  label: "Guide light",
  category: "props",
  description: "1 m · breakaway illuminated edge post",
  size: [.18, 1, .18],
  color: "#465159",
  parts: [
    { shape: "box", position: [0, .43, 0], size: [1, .86, 1] },
    { shape: "box", position: [0, .93, 0], size: [.94, .14, .94], color: "#ffd598", solid: false },
  ],
};

export function fixtureDamage(piece: string): DestructionSettings | undefined {
  if (piece !== guideMarker.id && piece !== "lamp" && piece !== "harbor-lamp" && piece !== "highway-lamp") return undefined;
  return { ...destructionDefaults, enabled: true, hp: piece === guideMarker.id ? 6 : 12 };
}

// Each Summit post powers two consecutive ceiling strips along the same row.
// Retain district prefixes when several generated routes share a layout.
export function fixtureFeed(stripId: string): string | undefined {
  const match = /^(.*?)(bore-light-[02]-|garage-strip-)(\d{1,2})$/.exec(stripId);
  if (!match) return undefined;
  const [, prefix, row, index] = match;
  return prefix + "feed-" + row + 2 * Math.floor(Number(index) / 2);
}

export function guidePost(stripId: string, position: V3): LayoutObject {
  const id = fixtureFeed(stripId);
  if (!id) throw Error("Expected a Summit ceiling strip ID");
  return {
    id, name: guideMarker.label, piece: guideMarker.id, position, yaw: 0,
    size: [...guideMarker.size], color: guideMarker.color, parts: structuredClone(guideMarker.parts),
    locked: false, solid: true, destruction: fixtureDamage(guideMarker.id),
  };
}
