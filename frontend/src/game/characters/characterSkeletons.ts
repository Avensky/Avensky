import { SkinnedMesh, type Object3D, type Skeleton } from "three";

function sameSkinning(a: Skeleton, b: Skeleton) {
  return a.bones.length > 0 && a.bones.length === b.bones.length
    && a.boneInverses.length === a.bones.length && b.boneInverses.length === b.bones.length
    && a.bones.every((bone, index) => bone === b.bones[index]
      && a.boneInverses[index].equals(b.boneInverses[index]));
}

/** SkeletonUtils clones a Skeleton for each mesh, even when those meshes use
 * the same actor bones and bind data. Share that palette inside one prepared
 * actor so Three updates/uploads it once per frame. Mesh bind matrices stay
 * unchanged; another actor's Bone objects can never match.
 *
 * Call only on owned prepared clones, after adding the outfit and hair. The
 * owned set also retains skeletons from any parts removed during preparation.
 * Redundant palettes are released here; the surviving set belongs to the
 * actor's final disposer. Prefer the body palette used by fitting controllers.
 */
export function shareCharacterSkeletons(roots: readonly Object3D[], owned: Set<Skeleton>, preferred?: Skeleton) {
  const meshes = new Set<SkinnedMesh>();
  for (const root of roots) root.traverse(object => {
    if (object instanceof SkinnedMesh) { meshes.add(object); owned.add(object.skeleton); }
  });
  const canonical: Skeleton[] = preferred && owned.has(preferred) ? [preferred] : [];
  const replacements = new Map<Skeleton, Skeleton>();
  for (const skeleton of owned) {
    const shared = canonical.find(candidate => candidate === skeleton || sameSkinning(candidate, skeleton));
    if (shared) replacements.set(skeleton, shared);
    else { canonical.push(skeleton); replacements.set(skeleton, skeleton); }
  }
  // Reassignment is deliberately not bind(): each mesh keeps its own bind
  // matrix, bind mode, skin indices, morph weights and material state.
  for (const mesh of meshes) mesh.skeleton = replacements.get(mesh.skeleton)!;
  for (const [skeleton, shared] of replacements) if (skeleton !== shared) {
    owned.delete(skeleton);
    skeleton.dispose();
  }
}
