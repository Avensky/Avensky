import { BufferGeometry, Triangle, Vector3, type Mesh } from "three";
import { MeshBVH } from "three-mesh-bvh";
import { rebuildShortSkirtFabricNormals as rebuildClothNormals } from "./shortSkirtFabric";

/** Keep complete outward bands; the double-sided cloth already renders their underside. */
export function outerKaftanTrimIndices(source: BufferGeometry, fabric: BufferGeometry) {
  const position = source.getAttribute("position"), normal = source.getAttribute("normal"), index = source.getIndex();
  const fabricPosition = fabric.getAttribute("position"), fabricNormal = fabric.getAttribute("normal");
  if (!position || !normal || !index || !fabricPosition || !fabricNormal || !fabric.index) return;

  // Weld only for component discovery. UV seams and all authored attributes
  // remain separate in the returned index and in the cached source geometry.
  const keys = new Map<string, number>(), canonical = new Uint32Array(position.count);
  const parent = Uint32Array.from({ length: position.count }, (_, i) => i);
  const root = (i: number): number => {
    while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; }
    return i;
  };
  for (let i = 0; i < position.count; i++) {
    const key = [position.getX(i), position.getY(i), position.getZ(i)]
      .map(value => Math.round(value * 1e5)).join(",");
    if (!keys.has(key)) keys.set(key, i);
    canonical[i] = keys.get(key)!;
    parent[i] = canonical[i];
  }
  const used = new Set<number>();
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    parent[root(b)] = root(a);
    parent[root(c)] = root(a);
    used.add(canonical[a]); used.add(canonical[b]); used.add(canonical[c]);
  }

  // A private index lets the BVH reorder triangles without touching the source.
  const surface = new BufferGeometry().setAttribute("position", fabricPosition).setIndex(fabric.index.clone());
  const scores = new Map<number, { total: number; count: number }>();
  try {
    const bvh = new MeshBVH(surface), fabricIndex = surface.getIndex()!;
    const point = new Vector3(), sampled = new Vector3(), scratch = new Vector3(), bary = new Vector3(), triangle = new Triangle();
    for (const i of used) {
      point.fromBufferAttribute(position, i);
      const hit = bvh.closestPointToPoint(point);
      if (!hit) continue;
      const a = fabricIndex.getX(hit.faceIndex * 3), b = fabricIndex.getX(hit.faceIndex * 3 + 1), c = fabricIndex.getX(hit.faceIndex * 3 + 2);
      triangle.setFromAttributeAndIndices(fabricPosition, a, b, c);
      if (!triangle.getBarycoord(hit.point, bary)) continue;
      sampled.set(0, 0, 0).addScaledVector(scratch.fromBufferAttribute(fabricNormal, a), bary.x)
        .addScaledVector(scratch.fromBufferAttribute(fabricNormal, b), bary.y)
        .addScaledVector(scratch.fromBufferAttribute(fabricNormal, c), bary.z).normalize();
      const component = root(i), score = scores.get(component) ?? { total: 0, count: 0 };
      score.total += sampled.dot(scratch.fromBufferAttribute(normal, i));
      score.count++;
      scores.set(component, score);
    }
  } finally { surface.dispose(); }

  const inner = new Set([...scores].filter(([, score]) => score.total / score.count < -.35).map(([component]) => component));
  // Missing or uniformly inward references are not proof of redundant layers.
  if (!inner.size || ![...scores.values()].some(score => score.total / score.count > .35)) return;
  const faces: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    if (!inner.has(root(index.getX(i)))) faces.push(index.getX(i), index.getX(i + 1), index.getX(i + 2));
  }
  return faces.length && faces.length < index.count ? faces : undefined;
}

/** Before contour subdivision: remove only the proven redundant collar/hem copies. */
export function fitKaftanOuterTrim(meshes: readonly Mesh[], sources: ReadonlyMap<string, BufferGeometry>) {
  const geometries: BufferGeometry[] = [];
  for (const mesh of meshes) {
    const style = /^CLOTH_KAFTAN_(01|03|04)_BODY_TRIM$/.exec(mesh.name)?.[1];
    if (!style) continue;
    const source = sources.get(mesh.name), fabric = sources.get(`CLOTH_KAFTAN_${style}_BODY_FABRIC`);
    if (!source || !fabric || mesh.geometry.getAttribute("position")?.count !== source.getAttribute("position")?.count) continue;
    const indices = outerKaftanTrimIndices(source, fabric), current = mesh.geometry.getIndex();
    if (!indices || !current || (current.count === indices.length && indices.every((value, i) => current.getX(i) === value))) continue;
    const fitted = mesh.geometry.clone().setIndex(indices);
    rebuildClothNormals(source, fitted);
    fitted.computeBoundingBox();
    fitted.computeBoundingSphere();
    mesh.geometry = fitted;
    geometries.push(fitted);
  }
  return geometries;
}
