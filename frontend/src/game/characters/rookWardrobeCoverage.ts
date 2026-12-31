import { BufferGeometry, Matrix4, SkinnedMesh, Vector3, type Object3D } from "three";
import { MeshBVH, type HitPointInfo } from "three-mesh-bvh";
import type { RookWardrobe } from "./rookWardrobe";
import { getRookLayer, rookLeatherJacketPair } from "./rookWardrobe";

const cutSurfaces = new WeakMap<Object3D, { tree: MeshBVH; rootToBody: Matrix4 }>();

// Coverage runs before animation. A skinned vertex follows its rest bone and
// inverse bind, even when an exporter bakes the ground lift into its positions.
// The object transform alone can put the hands outside the donor's cut.
function bindToRoot(root: Object3D, mesh: SkinnedMesh) {
  const { bones, boneInverses } = mesh.skeleton;
  return root.matrixWorld.clone().invert().multiply(bones[0].matrixWorld)
    .multiply(boneInverses[0]).multiply(mesh.bindMatrix);
}

/** Native originals carry the exact skin cut that belongs under their clothing. */
function cutSurface(scene?: Object3D) {
  if (!scene) return;
  const cached = cutSurfaces.get(scene);
  if (cached) return cached;
  let body: SkinnedMesh | undefined;
  scene.traverse(mesh => { if (mesh instanceof SkinnedMesh && mesh.userData.rookOriginalBody) body = mesh; });
  if (!body) return;
  scene.updateWorldMatrix(true, true);
  const geometry = body.geometry.clone();
  // Native FBX metre-space vertices live under a centimetre-scale armature.
  // Measure the tolerance in donor vertex space, independent of that root scale.
  const surface = { tree: new MeshBVH(geometry),
    rootToBody: bindToRoot(scene, body).invert() };
  cutSurfaces.set(scene, surface);
  return surface;
}

function upperSkin(key: string, point: Vector3) {
  const short = key.includes("-vol-2") || key === "jacket-01" || key === "outfit-06";
  const open = ["kaftan-03", "jacket-01", "shirt-01"].includes(key);
  // The offline Rook fit uses these precise bind-space triangle-centre masks
  // for exposed arms and open collars. They act only within the shirt region.
  return (short && Math.abs(point.x) > .211 && point.y < 1.325)
    || (open && Math.abs(point.x) < .102 && point.z > .046 && point.y > 1.05);
}

/** Recompute from the immutable complete body, never from an earlier selection's cut. */
export function coverRookSkin(root: Object3D, state: RookWardrobe, donors: Map<string, Object3D>) {
  const owned: BufferGeometry[] = [];
  const outer = getRookLayer(state.slots.outer);
  const collaredLeather = rookLeatherJacketPair(state.slots.top, state.slots.outer);
  const top = getRookLayer(state.slots.top) ?? (outer?.donorOutfit === "rook-leather-jacket" ? outer : undefined);
  const pants = getRookLayer(state.slots.pants), shoes = getRookLayer(state.slots.shoes);
  const cuts = [top, pants, shoes].map(item => item?.source === "original" ? cutSurface(donors.get(item.id)) : undefined);
  const centre = new Vector3(), local = new Vector3(), point = new Vector3();
  const hit: HitPointInfo = { point: new Vector3(), distance: 0, faceIndex: 0 };
  root.updateWorldMatrix(true, true);
  const openCoat = !top && outer?.source === "original";
  root.traverse(mesh => {
    if (!(mesh instanceof SkinnedMesh) || !mesh.userData.bodyPart) return;
    const coverage = mesh.userData.coverageGroup as string | undefined;
    const source = mesh.geometry, index = source.index, position = source.getAttribute("position");
    // A fixture or GLTF may store a consecutive triangle list instead of an index.
    const count = index?.count ?? position.count;
    const toRoot = bindToRoot(root, mesh);
    // The open coat exposes the chest. Cull only the skin of its long sleeves.
    // Sum all four influences so joint ordering at the elbow doesn't matter.
    const sleeve = openCoat && coverage === "shirt" ? new Uint8Array(position.count) : undefined;
    if (sleeve) {
      const arms = mesh.skeleton.bones.map(bone => /^(upperarm|lowerarm)_[lr]$/.test(bone.name));
      const { skinIndex, skinWeight } = source.attributes;
      for (let v = 0; v < sleeve.length; v++) {
        let weight = 0;
        for (let k = 0; k < 4; k++) {
          if (arms[skinIndex.getComponent(v, k)]) weight += skinWeight.getComponent(v, k);
        }
        if (weight >= .5) sleeve[v] = 1;
      }
    }
    const selected: number[] = [];
    for (let i = 0; i + 2 < count; i += 3) {
      const a = index ? index.getX(i) : i, b = index ? index.getX(i + 1) : i + 1, c = index ? index.getX(i + 2) : i + 2;
      local.fromBufferAttribute(position, a).add(centre.fromBufferAttribute(position, b)).add(centre.fromBufferAttribute(position, c)).multiplyScalar(1 / 3);
      point.copy(local).applyMatrix4(toRoot);
      // Determine which article owns an originally exposed triangle, e.g. an
      // ankle or hand. The bounds are in the native body's metre-scale bind frame.
      const region = coverage ?? (local.y < .18 ? "shoes" : local.y > 1.05 || Math.abs(local.x) > .26 ? "shirt" : "pants");
      const cut = cuts[region === "shirt" ? 0 : region === "pants" ? 1 : 2];
      // The coat-cut shirt leaves a V at the throat. Cover the chest below
      // its new neckline, keeping the centre of the neck and hands intact.
      if (collaredLeather && region === "shirt" && Math.abs(point.x) < .13 && point.z > .022
        && point.y > 1.36 && point.y < 1.478 + Math.min(.062, Math.abs(point.x) * 1.5)) continue;
      let visible = !coverage;
      if (cut) visible = Boolean(cut.tree.closestPointToPoint(point.applyMatrix4(cut.rootToBody), hit, 0, .00005)) && hit.distance < .00005;
      else if (coverage === "pants") visible = !pants;
      else if (coverage === "shoes") visible = !shoes;
      else if (sleeve) visible = sleeve[a] + sleeve[b] + sleeve[c] < 2;
      else if (coverage === "shirt") visible = !top || (top.source === "medieval" && upperSkin(top.meshPiece, local));
      if (visible) selected.push(a, b, c);
    }
    mesh.visible = selected.length > 0;
    if (mesh.visible && selected.length < count) {
      const geometry = source.clone();
      geometry.setIndex(selected);
      mesh.geometry = geometry;
      owned.push(geometry);
    }
  });
  return () => owned.forEach(geometry => geometry.dispose());
}
