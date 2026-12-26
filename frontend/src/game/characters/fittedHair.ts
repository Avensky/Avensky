import { rookHairDensity } from "./fittedWardrobe/rookHairDensity.ts";
import { Bone, type BufferGeometry, Group, MeshStandardMaterial, Skeleton, SkinnedMesh, type Object3D } from "three";

import { curlyLocksGeometry, isCurlyCut } from "./fittedWardrobe/curlyScalp.ts";
import { manePeakGeometry } from "./fittedWardrobe/manePeak.ts";
import { scalpContactGeometry } from "./fittedWardrobe/scalpContact.ts";
import { settledHairGeometry } from "./fittedWardrobe/settledHair.ts";

// Only the pinned Tied Locs export uses this cross-rig path. Its two weighted
// joints occupy the same slots in both palettes. Never borrow Rook's inverses.
const locsWeights = new WeakMap<BufferGeometry, boolean>();
function canTransferLocs(source: Object3D, actor: Skeleton): source is SkinnedMesh {
  if (source.name !== "RCut_08" || !(source instanceof SkinnedMesh) || source.children.length
    || actor.bones.length !== 88 || source.skeleton?.bones.length !== 209
    || Array.isArray(source.material) || source.material.name !== "Chestnut DREADLOCKS") return false;
  for (const rig of [source.skeleton, actor]) {
    if (rig.bones[5]?.name !== "spine_05" || rig.bones[8]?.name !== "head"
      || rig.boneInverses.length !== rig.bones.length) return false;
  }
  const geometry = source.geometry;
  const cached = locsWeights.get(geometry);
  if (cached !== undefined) return cached;
  const { position, skinIndex, skinWeight, uv } = geometry.attributes;
  if (position?.count !== 24012 || geometry.index?.count !== 108576 || uv?.count !== position.count
    || skinIndex?.count !== position.count || skinWeight?.count !== position.count
    || skinIndex.itemSize !== 4 || skinWeight.itemSize !== 4) return false;
  for (let i = 0; i < position.count; i++) {
    for (let j = 0; j < 4; j++) {
      const joint = skinIndex.getComponent(i, j);
      if (joint >= actor.bones.length || (skinWeight.getComponent(i, j) && joint !== 5 && joint !== 8)) {
        locsWeights.set(geometry, false);
        return false;
      }
    }
  }
  locsWeights.set(geometry, true);
  return true;
}

// Blender and the shipped Vesper GLB serialize the same bind pose in different joint orders.
function hairBindings(source: Object3D, actor: Skeleton) {
  const names = new Map(actor.bones.map((bone, index) => [bone.name, { bone, inverse: actor.boneInverses[index] }]));
  const bindings: { mesh: SkinnedMesh; bones: Bone[] }[] = [];
  let compatible = true;
  source.traverse(mesh => {
    if (!(mesh instanceof SkinnedMesh)) return;
    const bones = mesh.skeleton?.bones.map((bone, index) => {
      const match = names.get(bone.name), inverse = mesh.skeleton.boneInverses[index];
      return match && inverse && match.inverse.elements.every((n, i) => Math.abs(n - inverse.elements[i]) < .0001) ? match.bone : undefined;
    }) ?? [];
    if (!bones.length || bones.length !== actor.bones.length || new Set(bones).size !== bones.length ||
      !bones.every((bone): bone is Bone => bone !== undefined)) compatible = false;
    else bindings.push({ mesh, bones });
  });
  return compatible && bindings.length ? bindings : undefined;
}

export function fitsHairRig(source: Object3D | undefined, actor: Skeleton | undefined) {
  return Boolean(source && actor && (canTransferLocs(source, actor) || hairBindings(source, actor)));
}

export function bindFittedHair(source: Object3D | undefined, actor: Skeleton, scalpSurface?: BufferGeometry) {
  if (!source) return;
  if (canTransferLocs(source, actor)) {
    const geometry = scalpContactGeometry("VCut_08", source.geometry, "Chestnut DREADLOCKS", scalpSurface);
    if (!geometry) return;
    const group = new Group(), bound = source.clone(false);
    group.name = source.name;
    bound.geometry = geometry;
    bound.bind(actor, source.bindMatrix);
    bound.frustumCulled = false;
    group.add(bound);
    return group;
  }
  const bindings = hairBindings(source, actor);
  if (!bindings) return;
  const group = new Group();
  group.name = source.name;
  for (const { mesh, bones } of bindings) {
    if (!Array.isArray(mesh.material) && mesh.material.name.endsWith("Crown backing")) continue;
    const bound = mesh.clone(false);
    if (!Array.isArray(mesh.material)) {
      bound.geometry = scalpContactGeometry(source.name, mesh.geometry, mesh.material.name, scalpSurface)
        ?? settledHairGeometry(source.name, mesh.geometry, mesh.material.name) ?? mesh.geometry;
      if (mesh.material.name === "Chestnut STRAIGHT") bound.geometry = rookHairDensity(source.name, bound.geometry);
    }
    if (isCurlyCut(source.name) && mesh.material instanceof MeshStandardMaterial && mesh.material.map?.channel === 3) {
      const locks = curlyLocksGeometry(source.name, mesh.geometry);
      if (locks) {
        bound.geometry = locks;
        group.userData.curlyScalp = source.name;
      }
    }
    bound.bind(new Skeleton(bones, mesh.skeleton.boneInverses), mesh.bindMatrix);
    bound.frustumCulled = false;
    group.add(bound);
    if (source.name === "Curly_01" && scalpSurface && bound.geometry !== mesh.geometry && !group.userData.manePeak) {
      const geometry = manePeakGeometry(scalpSurface, bones.findIndex(bone => bone.name === "head"));
      if (geometry) {
        const peak = bound.clone(false);
        peak.name = "Mane frontal roots";
        peak.geometry = geometry;
        peak.userData.manePeak = true;
        peak.bind(bound.skeleton, mesh.bindMatrix);
        group.add(peak);
        group.userData.manePeak = true;
      }
    }
  }
  return group;
}
