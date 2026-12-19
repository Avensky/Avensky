import { Matrix4, Mesh, type BufferGeometry, type Material, type Object3D } from "three";
import type { Role } from "../roadKit/roadKitCore";
import { roleAt, type RoadAsset } from "./roadCatalog";
import { roadPixelRows } from "./roadPixelRows";

export type RoadDraw = {
  geometry: BufferGeometry;
  material: Material;
  role: Role;
  rows: ReturnType<typeof roadPixelRows>;
};
const markingMaterials = new WeakMap<Material, Material>();
function displayMaterial(source: Material) {
  if (source.name !== "MarkingRoad") return source;
  let material = markingMaterials.get(source);
  if (!material) {
    material = source.clone();
    material.polygonOffset = true;
    material.polygonOffsetFactor = -1;
    material.polygonOffsetUnits = -4;
    markingMaterials.set(source, material);
  }
  return material;
}
const cache = new WeakMap<Object3D, RoadDraw[]>();
const ownedMaterials = new WeakMap<Object3D, Set<Material>>();
export function roadDraws(scene: Object3D, asset: RoadAsset): RoadDraw[] {
  const cached = cache.get(scene);
  if (cached) return cached;
  scene.updateMatrixWorld(true);
  const normalization = new Matrix4()
    .makeScale(...(asset.size.map((v) => 1 / v) as [number, number, number]))
    .multiply(new Matrix4().makeRotationY(asset.source_yaw))
    .multiply(
      new Matrix4().makeTranslation(
        -asset.origin[0],
        -asset.origin[1],
        -asset.origin[2],
      ),
    );
  const draws: RoadDraw[] = [], owned = new Set<Material>();
  scene.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const source = node.geometry
        .clone()
        .applyMatrix4(
          new Matrix4().multiplyMatrices(normalization, node.matrixWorld),
        ),
      p = source.getAttribute("position"),
      materials: Material[] = Array.isArray(node.material)
        ? node.material
        : [node.material];
    const groups = source.groups.length
      ? source.groups
      : [{ start: 0, count: source.index?.count ?? p.count, materialIndex: 0 }];
    for (const group of groups) {
      const material = materials[group.materialIndex ?? 0],
        byRole = new Map<Role, number[]>();
      for (let i = group.start; i < group.start + group.count; i += 3) {
        const triangle = [0, 1, 2].map((k) =>
          source.index ? source.index.getX(i + k) : i + k,
        );
        const x = triangle.reduce((n, v) => n + p.getX(v), 0) / 3,
          z = triangle.reduce((n, v) => n + p.getZ(v), 0) / 3;
        const role = roleAt(material.name, x, z, asset.id),
          indices = byRole.get(role) ?? [];
        indices.push(...triangle);
        byRole.set(role, indices);
      }
      for (const [role, indices] of byRole) {
        const geometry = source.clone();
        geometry.clearGroups();
        geometry.setIndex(indices);
        geometry.computeBoundingSphere();
        const slot = displayMaterial(material);
        if (slot !== material) owned.add(slot);
        draws.push({ geometry, material: slot, role, rows: roadPixelRows(geometry, slot) });
      }
    }
    source.dispose();
  });
  cache.set(scene, draws);
  ownedMaterials.set(scene, owned);
  return draws;
}
export function releaseRoadDraws(scene: Object3D) {
  cache.get(scene)?.forEach(draw => draw.geometry.dispose());
  ownedMaterials.get(scene)?.forEach(material => material.dispose());
  scene.traverse(node => {
    if (!(node instanceof Mesh)) return;
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) markingMaterials.delete(material);
  });
  cache.delete(scene); ownedMaterials.delete(scene);
}
