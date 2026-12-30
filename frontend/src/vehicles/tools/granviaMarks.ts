import { Mesh, MeshStandardMaterial, type Object3D } from "three";

type Part = [name: string, material: string, vertices: number, indices: number];
type Mark = [...Part, x: number, y: number, z: number];

function matches(node: Object3D, [name, material, vertices, indices]: Part | Mark): node is Mesh & { material: MeshStandardMaterial } {
  if (!(node instanceof Mesh) || !node.visible || node.name !== name ||
      !(node.material instanceof MeshStandardMaterial) || !node.material.visible ||
      node.material.name !== material || node.material.emissiveMap) return false;
  const g = node.geometry;
  return !g.groups.length && g.getAttribute("position")?.count === vertices && g.index?.count === indices;
}

// The two doors use different local units. Both carry a chrome word and a
// small blue inlay. Require both pieces and the matching painted panel.
const hatch: Part = ["HBX_34", "CarPaint", 2368, 11931];
const marks = new Map<string, [backing: Part, ...letters: Mark[]]>([
  ["YQ_30", [
    ["YQ_17", "CarPaint", 594, 3276],
    ["YQ_30", "chrome", 1266, 2703, -.980553, .998562, -.41272],
    ["YQ_31", "Blue_Metal", 109, 240, -.981422, 1.041416, -.415977],
  ]],
  ["ZQ_38", [
    ["ZQ_25", "CarPaint", 594, 3276],
    ["ZQ_38", "chrome", 1277, 2703, -96.783783, 41.351425, 98.055298],
    ["ZQ_39", "Blue_Metal", 107, 240, -92.521088, 41.899048, 98.141922],
  ]],
  ["HBX_35", [hatch, ["HBX_35", "chrome", 1381, 3270, 258.486298, 107.607925, 14.123169]]],
  ["HBX_36", [hatch, ["HBX_36", "chrome", 1080, 3618, 258.809113, 116.705429, -4.565308]]],
  ["HBX_38", [
    hatch,
    ["HBX_38", "chrome", 1181, 2358, 251.325836, 66.127136, -63.516998],
    ["HBX_39", "Blue_Metal", 118, 240, 249.821503, 66.151505, -67.944366],
  ]],
]);

// The center emblem and black cap remain separate from the moving tire.
// GLTFLoader strips dots from the numeric suffix on the mirrored wheels.
for (const suffix of ["", "001", "002", "003"]) {
  const name = "lun_5" + suffix;
  marks.set(name, [
    ["lun_6" + suffix, "Black_SH", 161, 840],
    [name, "chrome", 877, 4542, -162.259964, 36.764091, 94.954056],
  ]);
}

export function cleanGranviaMarks(id: string, root: Object3D) {
  if (id !== "review-granvia-hybrid") return;
  const hidden: Mesh[] = [];
  root.traverse(node => {
    const row = marks.get(node.name);
    if (!row || !node.parent) return;
    const [backing, ...letters] = row, siblings = node.parent.children;
    if (!siblings.some(child => matches(child, backing))) return;
    const group: Mesh[] = [];
    for (const mark of letters) {
      const part = siblings.find(child => child.name === mark[0]);
      if (!part || !matches(part, mark) || part.material.map) return;
      const p = part.geometry.getAttribute("position");
      if (!(Math.abs(p.getX(0) - mark[4]) < .00001 && Math.abs(p.getY(0) - mark[5]) < .00001 &&
            Math.abs(p.getZ(0) - mark[6]) < .00001)) return;
      group.push(part);
    }
    hidden.push(...group);
  });
  if (!hidden.length) return;
  for (const mesh of hidden) mesh.visible = false;
  return () => {
    for (const mesh of hidden.splice(0)) mesh.visible = true;
  };
}
