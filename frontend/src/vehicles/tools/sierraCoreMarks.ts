import { BufferAttribute, BufferGeometry, MeshStandardMaterial, type Mesh } from "three";

// In the full Sierra release the grille and tailgate letters are raised
// geometry split across trim materials used by unrelated parts of the truck.
type Island = readonly [
  firstTriangle: number, endTriangle: number, firstVertex: number, endVertex: number,
  minX: number, maxX: number, minY: number, maxY: number, minZ: number, maxZ: number,
];
const chrome: readonly Island[] = [
  [191, 959, 273, 726, -.209, .232, -.094, -.061, -2.822, -2.807],
  [959, 1766, 726, 1219, -.234, .258, .087, .170, -2.841, -2.827],
  [1766, 2242, 1219, 1804, -.752, -.498, -.263, -.225, -2.796, -2.770],
  [2242, 3004, 1804, 2994, .361, .508, -.196, -.175, 2.794, 2.823],
  [3004, 3970, 2994, 4609, -.227, .227, -.035, .053, 2.874, 2.895],
];
const black: readonly Island[] = [
  [5600, 6066, 5451, 6259, -.219, .221, -.028, .046, 2.879, 2.895],
];
const red: readonly Island[] = [
  [0, 11, 0, 27, .433, .472, -.194, -.178, 2.802, 2.811],
  [48, 259, 96, 228, -.228, .251, .093, .164, -2.841, -2.830],
  [259, 280, 228, 271, -.692, -.622, -.258, -.230, -2.786, -2.779],
];

export function removeSierraMarks(mesh: Mesh) {
  const source = mesh.geometry, index = source.index, position = source.attributes.position;
  if (!(mesh.material instanceof MeshStandardMaterial) || !mesh.visible || mesh.children.length ||
      !index || !position || source.groups.length || source.drawRange.start || source.drawRange.count < index.count) return;
  const slot = mesh.material.name;
  const matches = (name: string, vertices: number, indices: number) =>
    slot === name && position.count === vertices && index.count === indices;
  if ((mesh.name === "TRIM_GEO_17" && matches("GMC_Bump", 8, 12)) ||
      (mesh.name === "TRIM_GEO_15" && matches("Colour_Text", 495, 852)) ||
      (mesh.name === "INTERIOR_GEO_24" && matches("bose", 24, 24)) ||
      (/^SPIN_[FR][LR]_GEO_4$/.test(mesh.name) && matches("GMC_RED", 116, 540))) {
    mesh.visible = false;
    return () => { mesh.visible = true; };
  }
  const islands = mesh.name === "TRIM_GEO_8" && matches("chrome", 9842, 29934) ? chrome :
    mesh.name === "TRIM_GEO_4" && matches("BlackPaint", 9599, 31065) ? black :
    mesh.name === "TRIM_GEO_22" && matches("Plastic_Red", 271, 840) ? red : undefined;
  if (!islands) return;
  // Verify each mark independently so a changed side badge cannot disable a
  // correctly matched central emblem. Keep the backing, lights and reflectors.
  const kept: number[] = [];
  let cursor = 0;
  for (const [start,end,first,limit,x0,x1,y0,y1,z0,z1] of islands) {
    let i = start * 3;
    for (; i < end * 3; i++) {
      const v = index.getX(i);
      if (v < first || v >= limit) break;
      const x = position.getX(v), y = position.getY(v), z = position.getZ(v);
      if (!(x >= x0 && x <= x1 && y >= y0 && y <= y1 && z >= z0 && z <= z1)) break;
    }
    if (i !== end * 3) continue;
    for (; cursor < start * 3; cursor++) kept.push(index.getX(cursor));
    cursor = end * 3;
  }
  if (!cursor) return;
  for (; cursor < index.count; cursor++) kept.push(index.getX(cursor));
  const plain = new BufferGeometry();
  for (const [name, attribute] of Object.entries(source.attributes)) plain.setAttribute(name, attribute);
  plain.setIndex(new BufferAttribute(new Uint16Array(kept), 1));
  mesh.geometry = plain;
  return () => {
    if (mesh.geometry === plain) mesh.geometry = source;
    plain.dispose();
  };
}
