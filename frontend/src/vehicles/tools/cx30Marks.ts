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

export function removeCx30Marks(mesh: Mesh) {
  const source = mesh.geometry, index = source.index, position = source.attributes.position;
  if (!(mesh.material instanceof MeshStandardMaterial) || !index || !position || source.groups.length) return;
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
  const plain=new BufferGeometry();
  for (const [name,attribute] of Object.entries(source.attributes)) plain.setAttribute(name,attribute);
  plain.setIndex(new BufferAttribute(kept,1));
  mesh.geometry=plain;
  return ()=>{
    if (mesh.geometry===plain) mesh.geometry=source;
    plain.dispose();
  };
}
