import type { WorldLayout } from "../../worldBuilder/document/layoutDocument";

export const harborGateOrigin = [-54, 0.08, -286] as const;
export type ApproachBox = [number, number, number, number, number, number, string];
const scenery = new Set(["coastal-building", "coastal-road", "coastal-land", "coastal-water-visual"]);

/** Project the same placed harbor geometry into the private garage's coordinates. */
export function gateApproachBoxes(layout: WorldLayout): ApproachBox[] {
  const [ox, oy, oz] = harborGateOrigin;
  const boxes: ApproachBox[] = [];
  for (const item of layout.objects) {
    const [x, y, z] = item.position;
    const [w, h, d] = item.size;
    const gate = item.id.startsWith("gate-") && !/^gate-(back|wall|roof|bay)/.test(item.id);
    const nearby = Math.abs(x - ox) < 155 && z - oz < 217 && z - oz + d / 2 > 0;
    if ((!gate && !(scenery.has(item.piece) && nearby)) || item.yaw !== 0) continue;
    for (const part of item.parts) {
      if (part.shape !== "box") continue;
      const [px, py, pz] = part.position;
      const [pw, ph, pd] = part.size;
      boxes.push([x - ox + px * w, y - oy + py * h, z - oz + pz * d,
        pw * w, ph * h, pd * d, part.color ?? item.color]);
    }
  }
  return boxes;
}
