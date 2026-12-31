import { BufferGeometry, Float32BufferAttribute, MathUtils, SkinnedMesh, Triangle, Vector3, type Object3D } from "three";
import { MeshBVH, type HitPointInfo } from "three-mesh-bvh";
import { wardrobeFitCache } from "./wardrobeFitCache";
import { warpWardrobeGeometry } from "./warpWardrobeGeometry";

export const ROOK_SHIRT_FIT = "rook-starter-shirt-tailored-v1";
const fitScope = {};
const clearance = .009;

function bodySurface(parts: readonly BufferGeometry[]) {
  const positions: number[] = [], indices: number[] = [];
  for (const part of parts) {
    const position = part.getAttribute("position"), index = part.getIndex();
    if (!position || !index) continue;
    const offset = positions.length / 3;
    for (let vertex = 0; vertex < position.count; vertex++) {
      // The deployed GLB interleaves positions, UVs and skin weights.
      positions.push(position.getX(vertex), position.getY(vertex), position.getZ(vertex));
    }
    for (let vertex = 0; vertex < index.count; vertex++) indices.push(offset + index.getX(vertex));
  }
  if (!indices.length) return;
  return new BufferGeometry().setAttribute("position", new Float32BufferAttribute(positions, 3)).setIndex(indices);
}

/** Tailor the native shirt in its authored metre-scale bind coordinates. */
function buildShirtFit(source: BufferGeometry, body: readonly BufferGeometry[]) {
  const support = bodySurface(body);
  if (!support) return;
  try {
    const surface = new MeshBVH(support), position = support.getAttribute("position"), indices = support.getIndex()!;
    const hit: HitPointInfo = { point: new Vector3(), distance: 0, faceIndex: 0 };
    const point = new Vector3(), inward = new Vector3(), normal = new Vector3(), triangle = new Triangle();
    return warpWardrobeGeometry((x, y, z, target) => {
      target.set(x, y, z);
      const across = Math.abs(x);
      // Pin the collar, button placket above the chest, tucked hem and cuff openings.
      // Smooth transitions keep the original shoulder and elbow folds connected.
      const torso = (1 - MathUtils.smoothstep(across, .18, .245))
        * MathUtils.smoothstep(y, 1.105, 1.18) * (1 - MathUtils.smoothstep(y, 1.27, 1.35));
      const sleeve = MathUtils.smoothstep(across, .19, .25) * MathUtils.smoothstep(y, 1.145, 1.22)
        * (1 - MathUtils.smoothstep(y, 1.48, 1.535));
      const amount = Math.max(torso * .56, sleeve * .4);
      if (!amount) return target;
      point.set(x, y, z);
      if (!surface.closestPointToPoint(point, hit, 0, .08) || hit.distance <= clearance) return target;
      triangle.setFromAttributeAndIndices(position, indices.getX(hit.faceIndex * 3),
        indices.getX(hit.faceIndex * 3 + 1), indices.getX(hit.faceIndex * 3 + 2));
      triangle.getNormal(normal);
      inward.copy(hit.point).sub(point);
      // Do not pull an existing covered-body contact farther into the body.
      if (inward.dot(normal) >= 0) return target;
      const distance = Math.min(.012 * torso + .007 * sleeve, (hit.distance - clearance) * amount);
      return target.addScaledVector(inward, distance / hit.distance);
    }, undefined, { reuseExactPositions: true })(source);
  } finally {
    support.dispose();
  }
}

/** Uses the same bounded snapshots and independent geometry ownership as Vesper's fits. */
export function fitRookStarterShirt(source: BufferGeometry, body: readonly BufferGeometry[]) {
  if (source.userData.rookShirtFit === ROOK_SHIRT_FIT || !source.hasAttribute("position") || !body.length) return;
  const [geometry] = wardrobeFitCache.fit(fitScope, ROOK_SHIRT_FIT, [source], body, () => [buildShirtFit(source, body)]);
  // Three's geometry clone shares userData; an in-place write would tag the source
  // and suppress fitting on every subsequent actor that reuses the loader geometry.
  if (geometry) geometry.userData = { ...geometry.userData, rookShirtFit: ROOK_SHIRT_FIT };
  return geometry;
}

/** Prepare once before posing; return the matching per-actor cleanup. */
export function prepareRookShirtFit(root: Object3D) {
  let native: Object3D | undefined;
  root.traverse(part => { if (part.userData.avenskyRig === "rook-dorian-v1") native = part; });
  if (!native) return;
  let shirt: SkinnedMesh | undefined;
  const body: SkinnedMesh[] = [];
  native.traverse(part => {
    if (!(part instanceof SkinnedMesh)) return;
    if (part.userData.bodyPart) body.push(part);
    if (part.userData.clothingPiece === "shirt" && part.userData.wardrobeBundle === "rook-starter-v1") shirt = part;
  });
  if (!shirt || !body.length) return;
  const mesh = shirt;
  root.updateMatrixWorld(true);
  // Future independently transformed garments need an explicit conversion recipe.
  if (body.some(part => !part.matrixWorld.equals(mesh.matrixWorld) || !part.bindMatrix.equals(mesh.bindMatrix))) return;
  const source = mesh.geometry, fitted = fitRookStarterShirt(source, body.map(part => part.geometry));
  if (!fitted) return;
  mesh.geometry = fitted;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (mesh.geometry === fitted) mesh.geometry = source;
    fitted.dispose();
  };
}
