import { Bone, DoubleSide, MathUtils, Ray, Matrix4, Skeleton, Vector3, type BufferGeometry, type SkinnedMesh } from "three";

import { splitSkirtForBends } from "./wardrobeSurface";
import { wardrobeCoverageSurface } from "./wardrobeCoverage";
import { rebuildShortSkirtFabricNormals } from "./shortSkirtFabric";

export const sewnLining = "CLOTH_MEDIEVAL_LINING";

// Between the flared skirt and the hanging cuffs in the Vesper bind pose.
function inFreeSleeve(x: number, y: number) {
  return y > .675 && Math.abs(x) > .23 + .062 * (1 - MathUtils.smoothstep(y, .70, .86));
}

export function blendGownSkin(geometry: BufferGeometry, vertex: number, fit: Map<number, number>, original: number) {
  const joints = geometry.getAttribute("skinIndex"), weights = geometry.getAttribute("skinWeight");
  for (let c = 0; c < 4; c++) {
    const joint = joints.getComponent(vertex, c);
    fit.set(joint, (fit.get(joint) ?? 0) + weights.getComponent(vertex, c) * original);
  }
  const strongest = [...fit].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const total = strongest.reduce((sum, [, weight]) => sum + weight, 0);
  for (let c = 0; c < 4; c++) {
    const [joint, weight] = strongest[c] ?? [0, 0];
    joints.setComponent(vertex, c, joint);
    weights.setComponent(vertex, c, weight / total);
  }
}

export function gownLegJoints(mesh: SkinnedMesh) {
  const joints = ["pelvis", "thigh_l", "thigh_r", "calf_l", "calf_r"]
    .map(name => mesh.skeleton.bones.findIndex(bone => bone.name === name));
  return joints.includes(-1) ? undefined : joints;
}

export function weightGownSkirt(geometry: BufferGeometry, i: number, x: number, y: number, joints: number[]) {
  const [pelvis, leftThigh, rightThigh, leftCalf, rightCalf] = joints;
  const hip = MathUtils.smoothstep(y, .715, .965);
  const calf = 1 - MathUtils.smoothstep(y, .405, .60);
  const left = MathUtils.smoothstep(x, -.11, .11);
  const leg = 1 - hip;
  const blend = 1 - MathUtils.smoothstep(y, .94, 1.045);
  const shared = new Map<number, number>([[pelvis, hip * blend],
    [leftThigh, leg * (1 - calf) * left * blend], [rightThigh, leg * (1 - calf) * (1 - left) * blend],
    [leftCalf, leg * calf * left * blend], [rightCalf, leg * calf * (1 - left) * blend]]);
  blendGownSkin(geometry, i, shared, 1 - blend);
}

// The helper follows the forearm transform with a world-down offset. Blending it with
// the forearm joint gives each fold its own hanging length in ordinary GPU skinning.
class HangingCuffBone extends Bone {
  private readonly drop: number;

  constructor(drop: number) {
    super();
    this.drop = drop;
  }

  override updateMatrix() {
    if (!this.parent) return super.updateMatrix();
    // Express world gravity in the parent frame. This also handles a turned or scaled actor.
    const world = this.parent.matrixWorld;
    const scale = Math.hypot(world.elements[4], world.elements[5], world.elements[6]);
    const inverse = this.matrix.copy(world).invert().elements;
    this.matrix.makeTranslation(-this.drop * scale * inverse[4], -this.drop * scale * inverse[5], -this.drop * scale * inverse[6]);
    this.matrixWorldNeedsUpdate = true;
  }
}

/** Bind both faces of a hanging sleeve to one pair of actor-local joints. Meshes own their fitted geometry. */
export function fitHangingCuffs(meshes: readonly SkinnedMesh[], maxDrop: number) {
  const rig = meshes[0]?.skeleton;
  if (!rig || meshes.some(mesh => mesh.skeleton !== rig)) return;
  const sides = ["l", "r"].map(side => {
    const forearm = rig.bones.findIndex(bone => bone.name === "lowerarm_" + side);
    const hand = rig.bones.findIndex(bone => bone.name === "hand_" + side);
    if (forearm < 0 || hand < 0) return;
    const bind = rig.boneInverses[forearm].clone().invert();
    const elbow = new Vector3().setFromMatrixPosition(bind);
    const axis = new Vector3().setFromMatrixPosition(rig.boneInverses[hand].clone().invert()).sub(elbow);
    const horizontalLengthSq = axis.x * axis.x + axis.z * axis.z;
    if (horizontalLengthSq < 1e-8) return;
    return { forearm, elbow, axis, horizontalLengthSq, bind };
  });
  const [left, right] = sides;
  if (!left || !right) return;
  const cuffs = [left, right].map(({ forearm, bind }, i) => {
    const bone = new HangingCuffBone(maxDrop);
    bone.name = i ? "bell_cuff_r" : "bell_cuff_l";
    rig.bones[forearm].add(bone);
    bone.updateMatrixWorld(true);
    return { bone, inverse: bind.premultiply(new Matrix4().makeTranslation(0, -maxDrop, 0)).invert() };
  });
  const extended = new Skeleton([...rig.bones, ...cuffs.map(c => c.bone)], [...rig.boneInverses, ...cuffs.map(c => c.inverse)]);
  for (const mesh of meshes) {
    const geometry = mesh.geometry, position = geometry.getAttribute("position");
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      if (!inFreeSleeve(x, y) || y > 1.16) continue;
      const { elbow, axis, horizontalLengthSq, forearm } = x > 0 ? left : right;
      const along = MathUtils.clamp(((x - elbow.x) * axis.x + (z - elbow.z) * axis.z)
        / horizontalLengthSq, 0, 1);
      const belowArm = elbow.y + along * axis.y - y;
      if (belowArm <= .036) continue;
      const free = MathUtils.smoothstep(belowArm, .036, .079);
      const drop = MathUtils.clamp((belowArm - .030) / maxDrop, 0, 1);
      const helper = rig.bones.length + (x > 0 ? 0 : 1);
      blendGownSkin(geometry, i, new Map([[forearm, free * (1 - drop)], [helper, free * drop]]), 1 - free);
    }
    mesh.bind(extended, mesh.bindMatrix);
  }
  return () => {
    for (const mesh of meshes) mesh.bind(rig, mesh.bindMatrix);
    for (const { bone } of cuffs) bone.removeFromParent();
    extended.dispose();
  };
}

function needsSeatSubdivision(geometry: BufferGeometry, height: number) {
  const index = geometry.getIndex(), points = geometry.getAttribute("position");
  if (!index) return false;
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    if ((points.getZ(a) + points.getZ(b) + points.getZ(c)) / 3 >= -.025) continue;
    const low = Math.min(points.getY(a), points.getY(b), points.getY(c));
    const high = Math.max(points.getY(a), points.getY(b), points.getY(c));
    if (low < height && high > height && high - low > .18) return true;
  }
  return false;
}

/** Match the motion of nested skirt panels and the sewn-in shorts across a hip or knee bend. */
export function fitGownSkirts(meshes: readonly SkinnedMesh[]) {
  const shorts = meshes.find(mesh => mesh.name === sewnLining && mesh.userData.wardrobeRole === "shorts");
  const legs = shorts && gownLegJoints(shorts);
  if (!shorts || !legs) return [];
  const ribbonOverdress = meshes.find(mesh => mesh.name === "CLOTH_MEDIEVAL_03_0_1");
  const shell = ribbonOverdress && wardrobeCoverageSurface(ribbonOverdress.geometry, [.36, 1.16]);
  const radial = new Ray();
  const geometries: BufferGeometry[] = [];
  for (const mesh of meshes) {
    // Add rings before skinning so long triangles cannot bridge the knee or hip
    // bend while the adjacent layer follows its curve.
    const layeredRibbon = mesh === ribbonOverdress || mesh.name === "CLOTH_MEDIEVAL_03_2_0";
    const split = layeredRibbon ? splitSkirtForBends(mesh.geometry, [-Infinity, .42, .50, .58, .68, .76, .84, .92, 1.00, Infinity])
      : mesh.name === "CLOTH_MEDIEVAL_04_5_0" && needsSeatSubdivision(mesh.geometry, .85)
      ? splitSkirtForBends(mesh.geometry, [-Infinity, .85, Infinity]) : undefined;
    const source = split ?? mesh.geometry, position = source.getAttribute("position");
    const ribbonBase = shell && mesh.name === "CLOTH_MEDIEVAL_03_2_0";
    let geometry: BufferGeometry | undefined = split;
    let reshaped = false;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      if (inFreeSleeve(x, y)) continue;
      if (ribbonBase && y > .375 && y < 1.115) {
        // The overdress is open between its four outer panels and below their hems.
        // Tuck only where the same radial line intersects an actual panel.
        radial.origin.set(0, y, .018);
        radial.direction.set(x, 0, z - .018);
        const radius = radial.direction.length();
        radial.direction.normalize();
        const cover = shell.raycastFirst(radial, DoubleSide);
        // Leave bend allowance at the rear hip, where the outer panel rolls over the seat.
        const clearance = .015 + .025 * MathUtils.smoothstep(-radial.direction.z, .15, .8)
          * MathUtils.smoothstep(y, .80, .92) * (1 - MathUtils.smoothstep(y, 1.01, 1.10));
        if (cover && radius > cover.distance - clearance) {
          geometry ??= source.clone();
          const inset = Math.max(.025, cover.distance - clearance);
          geometry.getAttribute("position").setXYZ(i, radial.direction.x * inset, y, .018 + radial.direction.z * inset);
          reshaped = true;
        }
      }
      if (y >= 1.045) continue;
      geometry ??= source.clone();
      if (mesh === shorts) geometry.getAttribute("position").setXYZ(i, x * .70, y, .018 + (z - .018) * .70);
      if (mesh !== shorts && !mesh.name.startsWith("CLOTH_LINEN_NIGHTGOWN_") && z < -.02) {
        const ease = MathUtils.smoothstep(y, .66, .80) * (1 - MathUtils.smoothstep(y, .92, 1.04))
          * MathUtils.smoothstep(-z, .02, .09);
        if (ease > 0) {
          const fitted = geometry.getAttribute("position");
          fitted.setZ(i, fitted.getZ(i) - .022 * ease);
          reshaped = true;
        }
      }
      weightGownSkirt(geometry, i, x, y, legs);
    }
    if (geometry) {
      if (reshaped) rebuildShortSkirtFabricNormals(source, geometry);
      if (mesh === shorts || reshaped) {
        if (mesh === shorts) geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
        geometry.computeBoundingBox();
      }
      mesh.geometry = geometry;
      geometries.push(geometry);
    }
  }
  shell?.geometry.dispose();
  return geometries;
}
