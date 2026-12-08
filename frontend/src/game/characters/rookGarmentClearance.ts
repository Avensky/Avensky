import { Box3, BufferGeometry, Matrix4, Mesh, Object3D, SkinnedMesh, Vector3 } from "three";
import { MeshBVH } from "three-mesh-bvh";

/**
 * Expensive opt-in garment diagnostic. Do not call from the animation loop.
 * Convert the CURRENT skinned pose to world-space triangles before comparing.
 */
function posedWorldGeometry(mesh: Mesh): BufferGeometry {
  mesh.updateWorldMatrix(true, false);
  const result = mesh.geometry.clone();
  const source = mesh.geometry.getAttribute("position");
  const target = result.getAttribute("position");
  const point = new Vector3();
  for (let vertex = 0; vertex < source.count; vertex++) {
    point.fromBufferAttribute(source, vertex);
    if (mesh instanceof SkinnedMesh) mesh.applyBoneTransform(vertex, point);
    point.applyMatrix4(mesh.matrixWorld);
    target.setXYZ(vertex, point.x, point.y, point.z);
  }
  target.needsUpdate = true;
  result.computeBoundingBox();
  return result;
}

export type GarmentCollision = {
  inner: string;
  outer: string;
  /** Bounding-box overlap is not evidence of actual garment clipping. */
  boundsOverlap: boolean;
  /** TRUE only when the garment surfaces cross in the inspected pose. */
  trianglesIntersect: boolean;
};

/** One result for every shirt/jacket submesh pair, including noncollisions. */
export function inspectGarmentClearance(inner: readonly Mesh[], outer: readonly Mesh[]): GarmentCollision[] {
  const preparedOuter = outer.filter(mesh => mesh.geometry.getAttribute("position")?.count)
    .map(mesh => ({ mesh, geometry: posedWorldGeometry(mesh) }));
  const results: GarmentCollision[] = [];
  try {
    for (const shirt of inner) {
      if (!shirt.geometry.getAttribute("position")?.count) continue;
      const shirtGeometry = posedWorldGeometry(shirt);
      try {
        const shirtBox = shirtGeometry.boundingBox ?? new Box3().setFromBufferAttribute(shirtGeometry.getAttribute("position"));
        const shirtBvh = new MeshBVH(shirtGeometry);
        for (const { mesh: jacket, geometry: jacketGeometry } of preparedOuter) {
          const boundsOverlap = shirtBox.intersectsBox(jacketGeometry.boundingBox!);
          const trianglesIntersect = boundsOverlap && shirtBvh.intersectsGeometry(jacketGeometry, new Matrix4());
          results.push({ inner: shirt.name, outer: jacket.name, boundsOverlap, trianglesIntersect });
        }
      } finally {
        shirtGeometry.dispose();
      }
    }
  } finally {
    for (const { geometry } of preparedOuter) geometry.dispose();
  }
  return results;
}

/** Inspect original Dorian 06 shirt against the separate leather-jacket coat. */
export function inspectRookLeatherJacket(shirtScene: Object3D, jacketScene: Object3D): GarmentCollision[] {
  const shirt: Mesh[] = [], jacket: Mesh[] = [];
  shirtScene.traverse(node => {
    if (node instanceof SkinnedMesh && node.userData.originalOutfitId === "dorian-original-06"
      && node.userData.clothingPiece === "shirt") shirt.push(node);
  });
  jacketScene.traverse(node => {
    if (node instanceof SkinnedMesh && node.userData.originalOutfitId === "rook-leather-jacket"
      && node.userData.clothingPiece === "coat") jacket.push(node);
  });
  if (!shirt.length || !jacket.length) throw new Error("Dorian 06 shirt and leather jacket must both be loaded before inspecting clearance");
  return inspectGarmentClearance(shirt, jacket);
}
