import type { LayoutObject } from "../document/layoutDocument.ts";
import { onDeck, type DeckPanel } from "../../navigation/lanes/viaductLaneSurface.ts";

const decks = new Set(["excavated-road", "intersection", "sidewalk", "garage-apron", "garage-podium",
  "harbor-forecourt", "pier", "runway", "apron"]);
const water = new Set(["coastal-water-visual", "excavated-water"]);

/** Uppermost authored terrain, pavement or water plane, in layout metres. */
export function authoredSurfaceHeight(objects: LayoutObject[], x: number, z: number): number | undefined {
  let highest = -Infinity;
  for (const item of objects) {
    if (!item.terrain && !decks.has(item.piece) && !water.has(item.piece)) continue;
    const [ox, oy, oz] = item.position;
    const [width, height, depth] = item.size;
    const angle = item.yaw * Math.PI / 180;
    const dx = x - ox, dz = z - oz;
    const u = (Math.cos(angle) * dx - Math.sin(angle) * dz) / width;
    const v = (Math.sin(angle) * dx + Math.cos(angle) * dz) / depth;
    if (item.terrain) {
      if (Math.abs(u) > .500001 || Math.abs(v) > .500001) continue;
      const { columns, points } = item.terrain;
      const query = { x: u, y: -Infinity, z: v };
      const corners = points.map(([x, y, z]) => ({ x, y, z }));
      for (let i = 0; i + columns + 1 < points.length; i++) {
        if ((i + 1) % columns === 0) continue;
        const cell: DeckPanel = [corners[i], corners[i + 1], corners[i + columns], corners[i + columns + 1]];
        const level = onDeck(query, cell).y;
        highest = Math.max(highest, oy + level * height);
      }
    } else {
      for (const part of item.parts) {
        if (part.shape !== "box" || (part.solid === false && !water.has(item.piece))) continue;
        const [px, py, pz] = part.position, [w, h, d] = part.size;
        if (Math.abs(u - px) > w / 2 + 1e-7 || Math.abs(v - pz) > d / 2 + 1e-7) continue;
        const top = py + h / 2 + (part.rise ?? 0) * (u - px) / w;
        highest = Math.max(highest, oy + top * height);
      }
    }
  }
  return Number.isFinite(highest) ? highest : undefined;
}
