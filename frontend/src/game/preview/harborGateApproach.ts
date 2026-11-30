import type { WorldLayout } from "../../worldBuilder/document/layoutDocument";

export const harborGateOrigin = [-54, 0.08, -286] as const;
export type ApproachBox = [number, number, number, number, number, number, string, number];
const scenery = new Set(["coastal-building", "coastal-road", "coastal-land", "coastal-water-visual"]);

/** Project the same placed harbor geometry into the private garage's coordinates. */
export function gateApproachBoxes(layout: WorldLayout): ApproachBox[] {
  const [ox, oy, oz] = harborGateOrigin;
  const boxes: ApproachBox[] = [];
  for (const item of layout.objects) {
    const [x, y, z] = item.position;
    const [w, h, d] = item.size;
    const gate = item.id.startsWith("gate-") && !/^gate-(back|wall|roof|bay)/.test(item.id);
    const yaw = item.yaw * Math.PI / 180;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const halfWidth = (Math.abs(c) * w + Math.abs(s) * d) / 2;
    const halfDepth = (Math.abs(s) * w + Math.abs(c) * d) / 2;
    const nearby = Math.abs(x - ox) - halfWidth < 155 && z - oz - halfDepth < 217 && z - oz + halfDepth > 0;
    if (!gate && !(scenery.has(item.piece) && nearby)) continue;
    for (const part of item.parts) {
      if (part.shape !== "box") continue;
      const [px, py, pz] = part.position;
      const [pw, ph, pd] = part.size;
      boxes.push([x - ox + c * px * w + s * pz * d, y - oy + py * h, z - oz - s * px * w + c * pz * d,
        pw * w, ph * h, pd * d, part.color ?? item.color, yaw]);
    }
  }
  return boxes;
}
