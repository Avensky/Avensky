import { BufferGeometry, MeshStandardMaterial, type Mesh } from "three";

// Intervals are half-open and bounds are in local metres. Validate every
// component before changing a draw that also contains functional parts.
export type Island = readonly [
  firstTriangle: number, endTriangle: number, firstVertex: number, endVertex: number,
  minX: number, maxX: number, minY: number, maxY: number, minZ: number, maxZ: number,
];
export type MarkFit = readonly [slot: string, vertices: number, indices: number, islands: readonly Island[]];

export function removeMarkIslands(mesh: Mesh, fit: MarkFit | undefined, layout: "compact" | "preserve" = "compact") {
  if (!fit || !mesh.visible || !(mesh.material instanceof MeshStandardMaterial)) return;
  const [material, vertices, indices, islands] = fit;
  const source = mesh.geometry, index = source.index, position = source.attributes.position;
  if (mesh.material.name !== material || source.groups.length ||
      index?.count !== indices || position?.count !== vertices) return;
  const kept: number[] = [];
  let cursor = 0;
  for (const [start,end,first,limit,x0,x1,y0,y1,z0,z1] of islands) {
    for (let i = start * 3; i < end * 3; i++) {
      const v = index.getX(i);
      if (v < first || v >= limit) return;
      const x = position.getX(v), y = position.getY(v), z = position.getZ(v);
      if (!(x >= x0 && x <= x1 && y >= y0 && y <= y1 && z >= z0 && z <= z1)) return;
    }
    for (; cursor < start * 3; cursor++) kept.push(index.getX(cursor));
    // Some assemblies address triangles by their original offsets. Collapse
    // the marked faces to zero area without changing any neighbouring face.
    if (layout === "preserve") {
      const anchor = index.getX(0);
      for (let i = start; i < end; i++) kept.push(anchor, anchor, anchor);
    }
    cursor = end * 3;
  }
  for (; cursor < index.count; cursor++) kept.push(index.getX(cursor));
  if (!kept.length) {
    if (mesh.children.length) return;
    mesh.visible = false;
    return () => { mesh.visible = true; };
  }
  const plain = new BufferGeometry();
  for (const [name, attribute] of Object.entries(source.attributes)) plain.setAttribute(name, attribute);
  plain.setIndex(kept);
  mesh.geometry = plain;
  return () => {
    if (mesh.geometry === plain) mesh.geometry = source;
    plain.dispose();
  };
}
