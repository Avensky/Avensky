import type { Vector3 } from "three";
import type { MeshBVH } from "three-mesh-bvh";
import { prepareWardrobeCoverage } from "./wardrobeCoverage";

export type LacedTrouser = "pants-01" | "pants-02";

// The slit follows the outside of the knee up to the hip in Vesper's bind pose.
// Keep the skin under both rows of eyelets, including faces that cross the edge.
function underSideLacing(p: Vector3) {
  if (Math.abs(p.x) < .104 || p.y < .44 || p.y > 1.015) return false;
  const alongKnee = Math.min(1, Math.max(0, (p.y - .46) / .24));
  const centerZ = -.025 + .044 * alongKnee;
  return Math.abs(p.z - centerZ) < .034;
}

export function prepareLacedTrouserCoverage(item: LacedTrouser, surfaces: readonly MeshBVH[]) {
  if (!surfaces.length) return;
  const coversRim = prepareWardrobeCoverage(surfaces, -.012, 1);
  const waist = item === "pants-02" ? .985 : 1.01;
  return (center: Vector3, a: Vector3, b: Vector3, c: Vector3) => {
    if (Math.abs(center.x) > .24 || center.y < .08 || center.y > 1.10) return false;
    if (item === "pants-02" && (underSideLacing(center) || underSideLacing(a) || underSideLacing(b) || underSideLacing(c))) return false;
    // The closed cloth from cuff to waistband continues to cover these faces when the knee bends.
    if (Math.min(a.y, b.y, c.y) > .135 && Math.max(a.y, b.y, c.y) < waist) return true;
    return coversRim(center, a, b, c, true);
  };
}
