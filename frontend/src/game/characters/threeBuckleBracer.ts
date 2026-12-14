import { MathUtils, Vector3, type SkinnedMesh } from "three";
import { warpWardrobeGeometry } from "./warpWardrobeGeometry";

/** Fit the three authored layers together, including when the stock outfit cuts away the forearm. */
export function fitThreeBuckleBracer(meshes: readonly SkinnedMesh[]) {
  const rig = meshes[0]?.skeleton;
  if (!rig) return [];
  const [elbow, wrist, nearWrist, nearElbow] = ["lowerarm_l", "hand_l", "lowerarm_twist_01_l", "lowerarm_twist_02_l"]
    .map(name => rig.bones.findIndex(bone => bone.name === name));
  if (Math.min(elbow, wrist, nearWrist, nearElbow) < 0) return [];
  const bindPoint = (joint: number) => new Vector3().setFromMatrixPosition(rig.boneInverses[joint].clone().invert());
  const origin = bindPoint(elbow);
  const axis = bindPoint(wrist).sub(origin);
  const length = axis.length();
  if (length < 1e-5) return [];
  axis.divideScalar(length);
  const up = new Vector3(0, 1, 0).addScaledVector(axis, -axis.y).normalize();
  const station = (x: number, y: number, z: number) =>
    ((x - origin.x) * axis.x + (y - origin.y) * axis.y + (z - origin.z) * axis.z) / length;
  // The inner lip cuts into the top of the wrist. Recenter that end of the
  // cuff across its thickness, keeping the shell and the straps concentric.
  const seatWrist = warpWardrobeGeometry((x, y, z, target) =>
    target.set(x, y, z).addScaledVector(up, .006 * MathUtils.smoothstep(station(x, y, z), .75, .94)));

  return meshes.map(mesh => {
    const source = mesh.geometry;
    const fitted = seatWrist(source) ?? source.clone();
    const pos = source.getAttribute("position"), joints = fitted.getAttribute("skinIndex"), weights = fitted.getAttribute("skinWeight");
    for (let i = 0; i < pos.count; i++) {
      const t = MathUtils.clamp(station(pos.getX(i), pos.getY(i), pos.getZ(i)), 0, 1);
      // Match the measured Vesper forearm blend. Hand influence starts at the
      // distal cuff and rises as its rim approaches the wrist joint.
      const hand = .31 * MathUtils.smoothstep(t, .66, 1) ** 2;
      const twist = MathUtils.clamp(1.1 * t - .25, 0, 1) * (1 - hand);
      joints.setXYZW(i, nearElbow, nearWrist, wrist, 0);
      weights.setXYZW(i, 1 - hand - twist, twist, hand, 0);
    }
    mesh.geometry = fitted;
    return fitted;
  });
}
