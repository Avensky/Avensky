import { Bone, DoubleSide, MathUtils, Matrix4, Ray, Skeleton, Vector3, type BufferGeometry, type SkinnedMesh } from "three";
import { rebuildShortSkirtFabricNormals } from "./shortSkirtFabric";
import { wardrobeCoverageSurface } from "./wardrobeCoverage";

const contrastPanel = "CLOTH_MEDIEVAL_02_0_0";
const overdress = "CLOTH_MEDIEVAL_02_1_1";
const lining = "CLOTH_MEDIEVAL_LINING";

/** Skin continuously enclosed by the sewn-in shorts or the front of the elbow binding. */
export function insideBellGown(point: Vector3) {
  const across = Math.abs(point.x);
  return (across < .212 && point.y > .72 && point.y < 1.02)
    || (across > .26 && across < .355 && point.y > 1.095 && point.y < 1.212 && point.z > -.02 && point.z < .085);
}

function blendSkin(geometry: BufferGeometry, vertex: number, fit: Map<number, number>, original: number) {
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

function fitSkirtLayers(mesh: SkinnedMesh, geometry: BufferGeometry, shell?: ReturnType<typeof wardrobeCoverageSurface>) {
  const ray = new Ray();
  const source = mesh.geometry;
  const position = geometry.getAttribute("position");
  const lowerJoints = ["pelvis", "thigh_l", "thigh_r", "calf_l", "calf_r"]
    .map(name => mesh.skeleton.bones.findIndex(bone => bone.name === name));
  if (lowerJoints.includes(-1)) return;
  const [pelvis, leftThigh, rightThigh, leftCalf, rightCalf] = lowerJoints;
  const isLining = mesh.name === lining, insetPanel = mesh.name === contrastPanel;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    // The contrast mesh contains both the inset panels and the two separate sleeves.
    if (insetPanel && Math.abs(x) > .18) continue;
    const radius = Math.hypot(x, z - .018);
    const bodice = MathUtils.smoothstep(y, .86, 1.08) * (1 - MathUtils.smoothstep(y, 1.30, 1.365))
      * (1 - MathUtils.smoothstep(Math.abs(x), .122, .16));
    const clearance = isLining ? -.29 * radius : (insetPanel ? -.004 : .004) * bodice;
    if (radius && clearance) position.setXYZ(i, x + x / radius * clearance, y, z + (z - .018) / radius * clearance);
    if (insetPanel && y < 1.11) {
      // The long inserts end at the folded lips of the outer cloth. Give their
      // side edges an underlap so a stride cannot open a slit between vertices.
      const seam = MathUtils.smoothstep(Math.abs(x), .025, .078) * (1 - MathUtils.smoothstep(y, .98, 1.11));
      position.setX(i, position.getX(i) + Math.sign(x) * .011 * seam);
      const side = Math.sign(z - .018);
      let depth = (position.getZ(i) - .018) * side - .005 * seam;
      if (seam && shell) {
        ray.origin.set(position.getX(i), y, .018);
        ray.direction.set(0, 0, side);
        const lip = shell.raycastFirst(ray, DoubleSide);
        if (lip) depth = Math.min(depth, lip.distance - .009);
      }
      position.setZ(i, .018 + side * depth);
    }
    if (y >= 1.045) continue;
    // A continuous weight field across the three overlapping layers keeps both skirt
    // seams together while the hips and knees bend. Preserve the authored upper bodice.
    const hip = MathUtils.smoothstep(y, .715, .965);
    const calf = 1 - MathUtils.smoothstep(y, .405, .60);
    const left = MathUtils.smoothstep(x, -.11, .11);
    const leg = 1 - hip;
    const blend = 1 - MathUtils.smoothstep(y, .94, 1.045);
    const shared = new Map<number, number>([[pelvis, hip * blend],
      [leftThigh, leg * (1 - calf) * left * blend], [rightThigh, leg * (1 - calf) * (1 - left) * blend],
      [leftCalf, leg * calf * left * blend], [rightCalf, leg * calf * (1 - left) * blend]]);
    blendSkin(geometry, i, shared, 1 - blend);
  }
  rebuildShortSkirtFabricNormals(source, geometry);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}

const maxDrop = .30;

// The helper follows the forearm transform with a world-down offset. Blending it with
// the forearm joint gives each fold its own hanging length in ordinary GPU skinning.
class HangingCuffBone extends Bone {
  override updateMatrix() {
    if (!this.parent) return super.updateMatrix();
    // Express world gravity in the parent frame. This also handles a turned or scaled actor.
    const world = this.parent.matrixWorld;
    const scale = Math.hypot(world.elements[4], world.elements[5], world.elements[6]);
    const inverse = this.matrix.copy(world).invert().elements;
    this.matrix.makeTranslation(-maxDrop * scale * inverse[4], -maxDrop * scale * inverse[5], -maxDrop * scale * inverse[6]);
    this.matrixWorldNeedsUpdate = true;
  }
}

function fitHangingCuffs(mesh: SkinnedMesh) {
  const rig = mesh.skeleton;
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
    const bone = new HangingCuffBone();
    bone.name = i ? "bell_cuff_r" : "bell_cuff_l";
    rig.bones[forearm].add(bone);
    bone.updateMatrixWorld(true);
    return { bone, inverse: bind.premultiply(new Matrix4().makeTranslation(0, -maxDrop, 0)).invert() };
  });
  const extended = new Skeleton([...rig.bones, ...cuffs.map(c => c.bone)], [...rig.boneInverses, ...cuffs.map(c => c.inverse)]);
  const geometry = mesh.geometry, position = geometry.getAttribute("position");
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    if (Math.abs(x) < .23 || y > 1.16) continue;
    const { elbow, axis, horizontalLengthSq, forearm } = x > 0 ? left : right;
    const along = MathUtils.clamp(((x - elbow.x) * axis.x + (z - elbow.z) * axis.z)
      / horizontalLengthSq, 0, 1);
    const belowArm = elbow.y + along * axis.y - y;
    if (belowArm <= .036) continue;
    const free = MathUtils.smoothstep(belowArm, .036, .079);
    const drop = MathUtils.clamp((belowArm - .030) / maxDrop, 0, 1);
    const helper = rig.bones.length + (x > 0 ? 0 : 1);
    blendSkin(geometry, i, new Map([[forearm, free * (1 - drop)], [helper, free * drop]]), 1 - free);
  }
  mesh.bind(extended, mesh.bindMatrix);
  return () => {
    mesh.bind(rig, mesh.bindMatrix);
    for (const { bone } of cuffs) bone.removeFromParent();
    extended.dispose();
  };
}

export function fitBellSleeveGown(meshes: readonly SkinnedMesh[]) {
  const names = [contrastPanel, overdress, lining];
  const parts = meshes.filter(mesh => names.includes(mesh.name));
  const outer = parts.find(mesh => mesh.name === overdress);
  const shell = outer && wardrobeCoverageSurface(outer.geometry, [.09, 1.12]);
  const geometries = parts.map(mesh => {
    const geometry = mesh.geometry.clone();
    fitSkirtLayers(mesh, geometry, shell);
    mesh.geometry = geometry;
    return geometry;
  });
  shell?.geometry.dispose();
  const sleeves = parts.find(mesh => mesh.name === contrastPanel);
  const lined = names.every(name => parts.some(mesh => mesh.name === name));
  return { geometries, lined, disposeCuffs: sleeves && fitHangingCuffs(sleeves) };
}
