import { Mesh, MeshStandardMaterial, type Object3D } from "three";

// Original and 2K Fortuner exports share these individual hub pieces. Check
// landmarks in mesh coordinates so garage rotation and steering cancel.
type Part = [suffix: number, vertices: number, indices: number, x: number, y: number, z: number];
const hubs: [badge: Part, cap: Part][] = [
  [[43, 1345, 4653, 3.76537, .87323,  .85863], [69, 238, 1170, 3.74970, .87182,  .85835]],
  [[51, 1345, 4653, 3.73414, .87341, -.85836], [70, 231, 1170, 3.74368, .86890, -.85848]],
  [[57, 1344, 4647, 1.00051, .86258,  .85402], [71, 241, 1284,  .98394, .86115,  .85078]],
  [[63, 1346, 4659,  .99945, .86276, -.85374], [72, 244, 1284, 1.01423, .88181, -.84816]],
];

function part(root: Object3D, material: string, [suffix, vertices, indices, x, y, z]: Part) {
  const mesh = root.getObjectByName("polySurface" + suffix);
  if (!(mesh instanceof Mesh) || !mesh.visible || mesh.children.length ||
      !(mesh.material instanceof MeshStandardMaterial) || mesh.material.name !== material ||
      mesh.geometry.groups.length || mesh.geometry.index?.count !== indices) return;
  const p = mesh.geometry.getAttribute("position");
  if (p?.count === vertices && Math.hypot(p.getX(0) - x, p.getY(0) - y, p.getZ(0) - z) < .0001) {
    return { mesh, source: mesh.material };
  }
}

// Only the raised oval is detached. The domed insert underneath closes the
// rim and carries a second, baked shadow of that oval in the shared atlas.
export function cleanFortunerMarks(id: string, root: Object3D) {
  if (id !== "review-fortuner-sigma4") return;
  const changes: Array<() => void> = [];
  const copies = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  for (const [badge, cap] of hubs) {
    const mark = part(root, "Ext_Chrome", badge);
    const insert = part(root, "Ext_Plastic_S", cap);
    if (!mark || !insert || !insert.source.map || insert.source.alphaMap || insert.source.transparent) continue;
    const { mesh, source } = insert;
    const uv = mesh.geometry.getAttribute("uv");
    if (uv?.count !== cap[1]) continue;
    let matched = true;
    for (let i = 0; i < uv.count; i++) {
      if (!(uv.getX(i) > .244 && uv.getX(i) < .252 && uv.getY(i) > .639 && uv.getY(i) < .647)) {
        matched = false;
        break;
      }
    }
    if (!matched) continue;
    const clean = copies.get(source) ?? source.clone();
    clean.map = null;
    copies.set(source, clean);
    mesh.material = clean;
    mark.mesh.visible = false;
    changes.push(() => {
      mark.mesh.visible = true;
      if (mesh.material === clean) mesh.material = source;
    });
  }
  if (!changes.length) return;
  return () => {
    for (const restore of changes.splice(0)) restore();
    for (const copy of copies.values()) copy.dispose();
    copies.clear();
  };
}
