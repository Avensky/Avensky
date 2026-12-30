import { Mesh, MeshStandardMaterial, Vector3, type Object3D } from "three";

const blue = "Deep Ocean Blue | Metallic flake + clearcoat";
const finishes = new Map([
  ["review-tacoma-trd-pro-2024", blue], ["review-tacoma-single-cab", blue],
  ["review-tacoma-baja-sprint", blue], ["review-strand-rescue-08", "Strand yellow | Metallic flake + clearcoat"],
  ["review-tacoma-baja", "Midnight blue | TRD metallic"],
]);

// Local coordinates in the exported panel, before the tailgate hinge. The
// handle lettering and the lower badge sit on intact plastic and paint.
const lettering = (x: number, y: number, z: number) =>
  x >= 3148 && x <= 3514 && y >= 2352 && y <= 2412 && z >= 7845 && z <= 7853 ||
  x >= 1199 && x <= 1777 && y >= 1366 && y <= 1446 && z >= 7939 && z <= 8008;
const stamping = (x: number, y: number, z: number) =>
  x > 1450 && x < 5213 && y > 1531 && y < 2050 && z < 8000;

function partition(mesh: Mesh, panel: boolean) {
  const { index, attributes: { position } } = mesh.geometry;
  if (!index) return;
  const inside = panel ? stamping : lettering;
  const marked = new Uint8Array(position.count);
  for (let i = 0; i < position.count; i++) {
    if (inside(position.getX(i), position.getY(i), position.getZ(i))) marked[i] = 1;
  }
  const keep: number[] = [], cut = new Set<number>();
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    const hit = marked[a] + marked[b] + marked[c];
    if (!hit) keep.push(a, b, c);
    else if (panel || hit === 3) cut.add(a).add(b).add(c);
    else return; // An attached badge would leave an opening.
  }
  return { keep, cut };
}

// The stamping is part of the painted sheet. Retain its entire perimeter,
// including the handle notch. Sweep the lower crown along the two unmarked
// side profiles, reusing slots vacated by the recessed lettering.
function resurface(mesh: Mesh, keep: number[], cut: Set<number>) {
  const used = new Set(keep), source = mesh.geometry;
  const p = source.attributes.position;
  const edge = [...cut].filter(i => used.has(i)).sort((a, b) => p.getX(a) - p.getX(b));
  const free = [...cut].filter(i => !used.has(i));
  const bottom = edge.filter(i => p.getY(i) === 1531), top = edge.filter(i => p.getY(i) > 2100);
  const sides = [1760, 2000].map(y => edge.filter(i => p.getY(i) === y));
  if (edge.length !== 31 || free.length !== 2234 || bottom.length !== 13 || top.length !== 14 ||
      sides.some(row => row.length !== 2 || p.getX(row[0]) !== 1450 || p.getX(row[1]) !== 5213) ||
      p.getZ(bottom[6]) !== 7898 || p.getZ(top[6]) !== 7867 || !source.attributes.normal || !source.attributes.uv) return;
  const copy = source.clone();
  const { position, normal, tangent, uv } = copy.attributes;
  const rows = [bottom];
  for (const [left, right] of sides) {
    const dz = p.getZ(left) - p.getZ(bottom[0]);
    const row = bottom.slice(1, -1).map(base => {
      const i = free.pop()!;
      position.setXYZ(i, p.getX(base), p.getY(left), p.getZ(base) + dz);
      uv.setXY(i, uv.getX(base), uv.getY(left));
      const n = new Vector3(normal.getX(base), normal.getY(left), normal.getZ(base)).normalize();
      normal.setXYZ(i, n.x, n.y, n.z);
      if (tangent) {
        const t = new Vector3(1, 0, 0).projectOnPlane(n).normalize();
        tangent.setXYZW(i, t.x, t.y, t.z, tangent.getW(base));
      }
      for (const color of [copy.attributes.color, copy.attributes.color_1]) {
        if (color) for (let c = 0; c < color.itemSize; c++) color.setComponent(i, c, color.getComponent(base, c));
      }
      return i;
    });
    rows.push([left, ...row, right]);
  }
  rows.push(top);
  // The notch adds one extra point to the upper row. Advance along whichever
  // edge comes next to avoid skipping the short diagonal under the handle.
  const outward = new Vector3().fromBufferAttribute(normal, bottom[6]).normalize();
  const origin = new Vector3(), u = new Vector3(), v = new Vector3();
  for (let row = 1; row < rows.length; row++) {
    const a = rows[row - 1], b = rows[row];
    for (let i = 0, j = 0; i + 1 < a.length || j + 1 < b.length;) {
      const lower = j + 1 === b.length || i + 1 < a.length && position.getX(a[i + 1]) < position.getX(b[j + 1]);
      const first = a[i], second = b[j], third = lower ? a[++i] : b[++j];
      origin.fromBufferAttribute(position, first);
      u.fromBufferAttribute(position, second).sub(origin);
      v.fromBufferAttribute(position, third).sub(origin);
      if (!(u.cross(v).normalize().dot(outward) > .95)) {
        copy.dispose();
        return;
      }
      keep.push(first, second, third);
    }
  }
  copy.setIndex(keep);
  return copy;
}

export function cleanPickupTailgate(root: Object3D, id: string) {
  const paint = finishes.get(id);
  if (!paint) return;
  const panel = root.getObjectByName("OpenTailgate")?.getObjectByName("trunk_41");
  if (!panel) return;
  const meshes: Mesh[] = [];
  panel.traverse(node => {
    if (node instanceof Mesh && !node.geometry.groups.length) meshes.push(node);
  });
  const find = (name: string, vertices: number, indices: number) => meshes.find(m =>
    m.material instanceof MeshStandardMaterial && m.material.name === name &&
    m.geometry.attributes.position?.count === vertices && m.geometry.index?.count === indices);
  const shell = find(paint, 2741, 10764), trim = find("Plastic_Black_R0.6_", 8547, 26823);
  const chrome = find("Metal_Chrome_R0.0_", 775, 1671);
  if (meshes.length !== 4 || !shell || !trim || !chrome || !find("Clear polycarbonate lamp cover", 136, 360)) return;
  const face = partition(shell, true), plastic = partition(trim, false), metal = partition(chrome, false);
  if (face?.keep.length !== 2109 || plastic?.keep.length !== 18801 || metal?.keep.length !== 126) return;
  const skin = resurface(shell, face.keep, face.cut);
  if (!skin) return;
  const changes = [
    { mesh: shell, copy: skin },
    { mesh: trim, copy: trim.geometry.clone().setIndex(plastic.keep) },
    { mesh: chrome, copy: chrome.geometry.clone().setIndex(metal.keep) },
  ].map(({ mesh, copy }) => {
    const source = mesh.geometry;
    mesh.geometry = copy;
    return () => {
      if (mesh.geometry === copy) mesh.geometry = source;
      copy.dispose();
    };
  });
  return () => { for (const restore of changes.splice(0)) restore(); };
}
