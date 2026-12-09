import { BufferGeometry, MathUtils, Matrix4, SkinnedMesh, Vector3, type Object3D } from "three";
import { MeshBVH, type HitPointInfo } from "three-mesh-bvh";
import { warpWardrobeGeometry } from "./warpWardrobeGeometry";
import type { RookWardrobe } from "./rookWardrobe";
import { getRookLayer } from "./rookWardrobe";

const cutSurfaces = new WeakMap<Object3D, { tree: MeshBVH; rootToBody: Matrix4 }>();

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
    rootToBody: new Matrix4().copy(body.matrixWorld).invert().multiply(scene.matrixWorld) };
  cutSurfaces.set(scene, surface);
  return surface;
}

// Projection from the native wrist seam towards the elbow in bind metres.
// Mirroring X keeps the same cut and cuff displacement on both arms.
function wristDepth(x: number, y: number, z: number) {
  return (.42 - Math.abs(x)) * .35 + (y - 1.08) * .68 + (.119 - z) * .64;
}

// Shift Shirt 05 fabric, ties and studs together. Fade before the elbow.
// The warp returns an actor-owned copy and preserves split normals and UVs.
export const fitStuddedCuffs = warpWardrobeGeometry((x, y, z, point) => {
  const depth = wristDepth(x, y, z);
  const weight = MathUtils.smoothstep(Math.abs(x), .26, .34) * (1 - MathUtils.smoothstep(depth, .045, .15));
  // Give the opening 6% more room about its centre line before shifting it.
  const xOffset = Math.abs(x) - (.434 - .35 * depth);
  const yOffset = y - (1.084 + .68 * depth);
  const zOffset = z - (.116 - .64 * depth);
  return point.set(x + Math.sign(x) * (.06 * xOffset - .018) * weight,
    y + (.06 * yOffset + .003) * weight, z + (.06 * zOffset - .015) * weight);
});

function upperSkin(key: string, point: Vector3) {
  const short = key.includes("-vol-2") || key === "jacket-01" || key === "outfit-06";
  const open = ["kaftan-03", "jacket-01", "shirt-01"].includes(key);
  // The offline Rook fit uses these precise bind-space triangle-centre masks
  // for exposed arms and open collars. They act only within the shirt region.
  // Shirt 05 ends above the starter cut. Retain both wrists underneath
  // its open cuffs in the same metre-scale bind frame as the other masks.
  const wrist = key === "outfit-05" && Math.abs(point.x) > .34 && wristDepth(point.x, point.y, point.z) < .053;
  return wrist || (short && Math.abs(point.x) > .211 && point.y < 1.325)
    || (open && Math.abs(point.x) < .102 && point.z > .046 && point.y > 1.05);
}

/** Recompute from the immutable complete body, never from an earlier selection's cut. */
export function coverRookSkin(root: Object3D, state: RookWardrobe, donors: Map<string, Object3D>) {
  const owned: BufferGeometry[] = [];
  const outer = getRookLayer(state.slots.outer);
  const top = getRookLayer(state.slots.top) ?? (outer?.donorOutfit === "rook-leather-jacket" ? outer : undefined);
  const pants = getRookLayer(state.slots.pants), shoes = getRookLayer(state.slots.shoes);
  const cuts = [top, pants, shoes].map(item => item?.source === "original" ? cutSurface(donors.get(item.id)) : undefined);
  const centre = new Vector3(), local = new Vector3(), point = new Vector3();
  const hit: HitPointInfo = { point: new Vector3(), distance: 0, faceIndex: 0 };
  root.updateWorldMatrix(true, true);
  const rootInverse = root.matrixWorld.clone().invert();
  root.traverse(mesh => {
    if (!(mesh instanceof SkinnedMesh) || !mesh.userData.bodyPart) return;
    const coverage = mesh.userData.coverageGroup as string | undefined;
    const source = mesh.geometry, index = source.index, position = source.getAttribute("position");
    // A fixture or GLTF may store a consecutive triangle list instead of an index.
    const count = index?.count ?? position.count;
    const toRoot = new Matrix4().multiplyMatrices(rootInverse, mesh.matrixWorld);
    const selected: number[] = [];
    for (let i = 0; i + 2 < count; i += 3) {
      const a = index ? index.getX(i) : i, b = index ? index.getX(i + 1) : i + 1, c = index ? index.getX(i + 2) : i + 2;
      local.fromBufferAttribute(position, a).add(centre.fromBufferAttribute(position, b)).add(centre.fromBufferAttribute(position, c)).multiplyScalar(1 / 3);
      point.copy(local).applyMatrix4(toRoot);
      // Determine which article owns an originally exposed triangle, e.g. an
      // ankle or hand. The bounds are in the native body's metre-scale bind frame.
      const region = coverage ?? (local.y < .18 ? "shoes" : local.y > 1.05 || Math.abs(local.x) > .26 ? "shirt" : "pants");
      const cut = cuts[region === "shirt" ? 0 : region === "pants" ? 1 : 2];
      let visible = !coverage;
      if (cut) visible = Boolean(cut.tree.closestPointToPoint(point.applyMatrix4(cut.rootToBody), hit, 0, .00005)) && hit.distance < .00005;
      else if (coverage === "pants") visible = !pants;
      else if (coverage === "shoes") visible = !shoes;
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
