import type { BufferGeometry, Skeleton, Vector3 } from "three";
import type { MeshBVH } from "three-mesh-bvh";
import { prepareWardrobeCoverage } from "./wardrobeCoverage";

export type LacedTrouser = "pants-01" | "pants-02";

// The fabric's actual cut edges define what is visible. Keep a margin of donor
// skin underneath the bands so the opening stays filled as the hips turn.
export function waistLacingSkinVertices(geometry: BufferGeometry, skeleton: Skeleton) {
  const position = geometry.getAttribute("position");
  const joints = geometry.getAttribute("skinIndex"), weights = geometry.getAttribute("skinWeight");
  const hipBones = skeleton.bones.map(({ name }) => /^(pelvis$|spine_|thigh)/.test(name));
  const keep = new Uint8Array(position.count);
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i), x = Math.abs(position.getX(i));
    if (y < .835 || y > 1.085 || x < .075 || x > .23) continue;
    const alongHip = Math.min(1, Math.max(0, (y - .84) / .115));
    const centerZ = .013 + .009 * alongHip;
    if (Math.abs(position.getZ(i) - centerZ) > .028 + .053 * alongHip) continue;
    // The resting fingers and wrists can occupy the same space as the hip.
    let hipWeight = 0;
    for (let channel = 0; channel < weights.itemSize; channel++) {
      if (hipBones[joints.getComponent(i, channel)]) hipWeight += weights.getComponent(i, channel);
    }
    if (hipWeight >= .5) keep[i] = 1;
  }
  return keep;
}

// The slit follows the outside of the knee up to the hip in Vesper's bind pose.
// Keep the skin under both rows of eyelets, including faces that cross the edge.
function underSideLacing(p: Vector3) {
  if (Math.abs(p.x) < .104 || p.y < .44 || p.y > 1.015) return false;
  const alongKnee = Math.min(1, Math.max(0, (p.y - .46) / .24));
  const centerZ = -.025 + .044 * alongKnee;
  return Math.abs(p.z - centerZ) < .034;
}

// Retain a margin of the actual shin and knee behind each row of front eyelets.
function underFrontLacing(p: Vector3) {
  if (p.y < .145 || p.y > .685) return false;
  const knee = Math.min(1, Math.max(0, (p.y - .29) / .25));
  return Math.abs(Math.abs(p.x) - (.136 - .029 * knee)) < .057 && p.z > -.056 + .051 * knee;
}

export function prepareLacedTrouserCoverage(item: LacedTrouser, surfaces: readonly MeshBVH[]) {
  if (!surfaces.length) return;
  const coversRim = prepareWardrobeCoverage(surfaces, -.012, 1);
  const waist = item === "pants-02" ? .985 : 1.01;
  return (center: Vector3, a: Vector3, b: Vector3, c: Vector3) => {
    if (Math.abs(center.x) > .24 || center.y < .08 || center.y > 1.10) return false;
    if (item === "pants-01" && (underFrontLacing(center) || underFrontLacing(a) || underFrontLacing(b) || underFrontLacing(c))) return false;
    if (item === "pants-02" && (underSideLacing(center) || underSideLacing(a) || underSideLacing(b) || underSideLacing(c))) return false;
    // The closed cloth from cuff to waistband continues to cover these faces when the knee bends.
    if (Math.min(a.y, b.y, c.y) > .135 && Math.max(a.y, b.y, c.y) < waist) return true;
    return coversRim(center, a, b, c, true);
  };
}
