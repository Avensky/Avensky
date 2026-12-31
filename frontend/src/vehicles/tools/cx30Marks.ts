import { BufferAttribute, BufferGeometry, MeshStandardMaterial, type Mesh } from "three";

// The grille emblem, tailgate emblem, model letters and right-hand script
// share indexed trim draws with the grille, exhausts and window surrounds.
// These are isolated components of the full CX30 release, in local metres.
type Island = readonly [
  firstTriangle: number, endTriangle: number, firstVertex: number, endVertex: number,
  minX: number, maxX: number, minY: number, maxY: number, minZ: number, maxZ: number,
];
const chrome: readonly Island[] = [
  [2721, 3029, 1625, 1828, .426, .578, .004, .033, -2.063, -2.026],
  [3029, 3288, 1828, 1986, -.077, .077, -.217, -.092, 2.100, 2.129],
  [3288, 3548, 1986, 2143, -.061, .061, .172, .272, -2.124, -2.090],
  [3548, 3757, 2143, 2271, -.581, -.459, .002, .018, -2.058, -2.027],
];
const dark: readonly Island[] = [
  [17564, 17716, 11306, 11390, -.088, .088, -.228, -.080, 2.083, 2.126],
  [17716, 18706, 11390, 12015, -.579, -.463, .003, .017, -2.060, -2.030],
];

// Two raised islands sit above the dark centre cap. Their faces are
// interleaved with spokes and wheel bolts, but use isolated vertices.
const wheelMarks = new Map<string, [number, number, number, number, number]>([
  ["Mazda_CX_30_2020_brakedisk_004001_1", [808, 3852, 589, 685, 156]],
  ["Mazda_CX_30_2020_brakedisk_003001_2", [810, 3852, 592, 687, 154]],
  ["Mazda_CX_30_2020_brakedisk_001001_2", [812, 3849, 590, 687, 156]],
  ["Mazda_CX_30_2020_brakedisk_002001_2", [808, 3852, 590, 686, 156]],
]);

function replaceIndex(mesh: Mesh, kept: Uint16Array) {
  const source = mesh.geometry;
  const plain = new BufferGeometry();
  for (const [name, attribute] of Object.entries(source.attributes)) plain.setAttribute(name, attribute);
  plain.setIndex(new BufferAttribute(kept, 1));
  mesh.geometry = plain;
  return () => {
    if (mesh.geometry === plain) mesh.geometry = source;
    plain.dispose();
  };
}

export function removeCx30Marks(mesh: Mesh) {
  const source = mesh.geometry, index = source.index, position = source.attributes.position;
  if (!(mesh.material instanceof MeshStandardMaterial) || !index || !position || source.groups.length) return;
  const wheel = wheelMarks.get(mesh.name);
  if (wheel && mesh.material.name === "rim") {
    const [vertices, indices, start, end, faces] = wheel;
    if (position.count !== vertices || index.count !== indices) return;
    const keep: number[] = [];
    for (let i = 0; i < indices; i += 3) {
      let inside = 0;
      for (let j = i; j < i + 3; j++) {
        const v = index.getX(j);
        if (v < start || v >= end) continue;
        const x = Math.abs(position.getX(v));
        if (!(x >= .089 && x <= .099 && Math.abs(position.getY(v)) < .022 && Math.abs(position.getZ(v)) < .028)) return;
        inside++;
      }
      if (!inside) keep.push(index.getX(i), index.getX(i + 1), index.getX(i + 2));
      else if (inside !== 3) return;
    }
    if (keep.length !== indices - faces * 3) return;
    return replaceIndex(mesh, Uint16Array.from(keep));
  }
  const islands = mesh.name === "bottom001_1" && mesh.material.name === "chrome" &&
    position.count === 2725 && index.count === 13464 ? chrome :
    mesh.name === "bottom001" && mesh.material.name === "black" &&
    position.count === 16639 && index.count === 80433 ? dark : undefined;
  if (!islands) return;
  for (const [start,end,first,limit,x0,x1,y0,y1,z0,z1] of islands) {
    for (let i=start*3; i<end*3; i++) {
      const v=index.getX(i);
      if (v<first || v>=limit) return;
      const x=position.getX(v), y=position.getY(v), z=position.getZ(v);
      if (!(x>=x0 && x<=x1 && y>=y0 && y<=y1 && z>=z0 && z<=z1)) return;
    }
  }
  // Each draw's badge islands are contiguous. Only the instance index changes.
  const start=islands[0][0]*3, end=islands[islands.length-1][1]*3;
  const kept=new Uint16Array(index.count-(end-start));
  kept.set(index.array.subarray(0,start));
  kept.set(index.array.subarray(end),start);
  return replaceIndex(mesh, kept);
}
