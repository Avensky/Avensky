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

function landmark(mesh: Mesh, x: number, y: number, z: number, index = 0) {
  const p = mesh.geometry.getAttribute("position");
  return Math.abs(p.getX(index) - x) < .00001 && Math.abs(p.getY(index) - y) < .00001 &&
    Math.abs(p.getZ(index) - z) < .00001;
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
  ["HBX_40", [hatch, ["HBX_40", "chrome", 1494, 2892, 250.604034, 65.520370, 65.966125]]],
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

// BODY_43 is the printed overlay handled by fleetBadges. The chrome relief
// behind the lens has no solid backing. Its dedicated lens covers all 996
// relief vertices, so retain that curved surface as an opaque grille insert.
function fitGrille(root: Object3D) {
  const mark = root.getObjectByName("BODY_42");
  const rim = root.getObjectByName("BODY_83");
  const lens = root.getObjectByName("BODY_84");
  if (!mark || !rim || !lens || !mark.parent || mark.parent !== rim.parent || mark.parent !== lens.parent ||
      !matches(mark, ["BODY_42", "chrome", 996, 3516]) || mark.material.map ||
      !matches(rim, ["BODY_83", "Black_SH", 262, 720]) ||
      !matches(lens, ["BODY_84", "glass_light", 303, 918]) || !lens.material.transparent ||
      lens.material.map || lens.material.alphaMap || lens.material.alphaTest ||
      !landmark(mark, -254.860107, 88.25145, .91745) ||
      !landmark(rim, -253.945984, 89.659424, 7.511047) ||
      !landmark(lens, -253.982468, 92.292618, 1.639084) ||
      !landmark(lens, -254.148941, 89.648895, -7.169495, 302)) return;
  const source = lens.material;
  const insert = new MeshStandardMaterial({
    name: "Granvia grille insert", color: 0x22272c, metalness: .25, roughness: .43, side: source.side,
  });
  lens.material = insert;
  mark.visible = false;
  return () => {
    mark.visible = true;
    if (lens.material === insert) lens.material = source;
    insert.dispose();
  };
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
      if (!landmark(part, mark[4], mark[5], mark[6])) return;
      group.push(part);
    }
    hidden.push(...group);
  });
  let restoreGrille = fitGrille(root);
  if (!hidden.length && !restoreGrille) return;
  for (const mesh of hidden) mesh.visible = false;
  return () => {
    restoreGrille?.();
    restoreGrille = undefined;
    for (const mesh of hidden.splice(0)) mesh.visible = true;
  };
}
