import { BufferGeometry, MeshStandardMaterial, Vector2, Vector3, type Mesh } from "three";

// Half-open triangle spans in the released shells. The A90 and Motoring
// bodies already have continuous paint under the raised trim. On the A91
// and Palomar R the badge itself covers a through-hole in the painted skin.
type Detail = {
  start: number; end: number; anchor: number; point: [number, number, number];
  // A socket starts on its inside lip. Two bevels lead to intact bodywork.
  opening?: [seed: number, insideEdges: number, outsideEdges: number];
};
type Shell = {
  prefix: string; material: string; vertices: number; indices: number; details: Detail[];
};
const shells: Record<string, Shell[]> = {
  supra: [
    { prefix: "tKit6_Coloured_", material: "t:Toyota_GRSupraTNR6_2020Coloured_Material1", vertices: 23661, indices: 83676, details: [
      { start: 17601, end: 17841, anchor: 16068, point: [-.054986,-2.089118,-.857686] },
      { start: 25937, end: 26177, anchor: 22187, point: [.055489,2.121892,-.627895] },
    ] },
    { prefix: "tKit6_Paint_", material: "t:Toyota_GRSupraTNR6_2020PaintTNR_Material1", vertices: 26183, indices: 110085, details: [
      { start: 10973, end: 11053, anchor: 7343, point: [0,2.158153,-.596825] },
    ] },
    { prefix: "tWing6a_Paint_", material: "t:Toyota_GRSupraTNR6_2020PaintTNR_Material1", vertices: 3452, indices: 15789, details: [
      { start: 4885, end: 4965, anchor: 3136, point: [0,-2.076166,-.808905] },
    ] },
  ],
  "review-gr-supra-a91-cf": [
    { prefix: "SupraKit0_Coloured_", material: "Supra:Toyota_GRSupraV2TNR0_2021Coloured_Material1", vertices: 32283, indices: 132912, details: [
      { start: 17508, end: 17612, anchor: 12689, point: [0,2.147229,-.571347] },
      { start: 42280, end: 42384, anchor: 30679, point: [-.006739,-2.09165,-.824049] },
    ] },
    { prefix: "SupraKit0_Paint_", material: "Supra:Toyota_GRSupraV2TNR0_2021PaintTNR_Material1", vertices: 23723, indices: 105732, details: [
      { start: 28127, end: 28359, anchor: 19014, point: [.043277,2.089224,-.616515], opening: [19018,40,46] },
    ] },
    { prefix: "SupraWing0a_Paint_", material: "Supra:Toyota_GRSupraV2TNR0_2021PaintTNR_Material1", vertices: 1174, indices: 6246, details: [
      { start: 1814, end: 2082, anchor: 1022, point: [-.046856,-2.097489,-.900115], opening: [1029,52,52] },
    ] },
  ],
  "review-bmw-m3-e46-gtr-2005": [
    { prefix: "mSM_RearKit_", material: "m:MAT_Carpaint_Blue1", vertices: 5679, indices: 28392, details: [
      { start: 8501, end: 8628, anchor: 5131, point: [.01213,-2.062679,-.739235], opening: [5137,24,24] },
    ] },
    { prefix: "mSM_Hood_", material: "m:MAT_Carpaint_Blue1", vertices: 2641, indices: 11841, details: [
      { start: 2416, end: 2543, anchor: 1396, point: [-.023814,2.229629,-.562553], opening: [1406,24,24] },
    ] },
  ],
  "review-bmw-m3-e46-m2-motoring": [
    { prefix: "bBoot6_", material: "b:M_CarPaint_Max1", vertices: 591, indices: 2538, details: [
      { start: 814, end: 846, anchor: 561, point: [.034261,-2.167748,-.831418] },
    ] },
    { prefix: "Mesh102_1", material: "b:M_CarPaint_Max1", vertices: 1413, indices: 7200, details: [
      { start: 1558, end: 1590, anchor: 939, point: [.030539,2.07996,-.603885] },
    ] },
  ],
};

// Trace the hole by canceling opposed edges. Only follow the cycle through
// the measured seed: the search window can also cross unrelated panel seams.
function closeSocket(geometry: BufferGeometry, {start, end, opening}: Detail) {
  const { position, normal, uv } = geometry.attributes;
  if (!normal || !uv || !opening) return false;
  const [center, size, perimeter] = opening;
  const indices = geometry.index!.array;
  const edges = new Map<number, number>();
  for (let i = start * 3; i < end * 3; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = indices[i+j], b = indices[i+(j+1)%3];
      if (!edges.delete(b * position.count + a)) edges.set(a * position.count + b, b);
    }
  }
  const next = new Map<number, number>();
  for (const [key, b] of edges) next.set(Math.floor(key / position.count), b);
  const lip = new Set<number>();
  let id = center;
  do {
    lip.add(id);
    const dest = next.get(id);
    if (dest === undefined || lip.has(dest) && dest !== center) return false;
    id = dest;
  } while (id !== center);
  if (lip.size !== size) return false;

  const bevel = new Set(lip), faces: number[] = [];
  const vertices = (i: number) => [indices[i], indices[i+1], indices[i+2]];
  for (let i = start * 3; i < end * 3; i += 3) {
    const ids = vertices(i);
    if (ids.some(v => lip.has(v))) for (const v of ids) bevel.add(v);
  }
  const border = new Map<number,number>();
  for (let i = start * 3; i < end * 3; i += 3) {
    const ids = vertices(i);
    if (!ids.some(v => bevel.has(v))) continue;
    faces.push(i);
    for (let j = 0; j < 3; j++) {
      const a = ids[j], b = ids[(j+1)%3];
      if (!bevel.has(a) && !bevel.has(b)) border.set(a, b);
    }
  }
  if (border.size !== perimeter || faces.length < perimeter || new Set(border.values()).size !== perimeter) return false;
  for (let i = 0; i < indices.length; i++)
    if ((i < start*3 || i >= end*3) && indices[i] === center) return false;

  // Reuse one redundant lip vertex. Interpolate the paint atlas, shading
  // normal and crown from the undisturbed perimeter of the actual panel.
  const p = new Vector3(), n = new Vector3(), tex = new Vector2();
  for (const [a,b] of border) {
    if (!border.has(b)) return false;
    p.add(new Vector3().fromBufferAttribute(position,a));
    n.add(new Vector3().fromBufferAttribute(normal,a));
    tex.add(new Vector2(uv.getX(a),uv.getY(a)));
  }
  p.multiplyScalar(1 / perimeter);
  n.normalize();
  tex.multiplyScalar(1 / perimeter);
  let crown = 0;
  for (const a of border.keys()) {
    const tangent = new Vector3().fromBufferAttribute(normal,a);
    crown += tangent.dot(new Vector3().fromBufferAttribute(position,a).sub(p));
  }
  p.addScaledVector(n, crown / (2*perimeter));
  position.setXYZ(center,p.x,p.y,p.z);
  normal.setXYZ(center,n.x,n.y,n.z);
  uv.setXY(center,tex.x,tex.y);
  for (const i of faces) indices.fill(center,i,i+3);
  let cursor = 0;
  for (const edge of border) indices.set(edge,faces[cursor++]);
  return true;
}

export function repairBadgeSockets(model: string, mesh: Mesh) {
  if (!(mesh.material instanceof MeshStandardMaterial) || !mesh.visible) return;
  const source: BufferGeometry = mesh.geometry;
  const index = source.index, p = source.attributes.position;
  if (!index || !p || source.groups.length || source.drawRange.start || source.drawRange.count < index.count) return;
  const slot = mesh.material.name;
  const fit = shells[model]?.find(s => mesh.name.startsWith(s.prefix) && slot === s.material &&
    p.count === s.vertices && index.count === s.indices);
  if (!fit || !fit.details.every(({start,anchor,point}) => index.getX(3*start) === anchor &&
    point.every((v,i) => Math.abs(p.getComponent(anchor,i) - v) < .00005))) return;
  // Preserve the indexed layout used by road damage, plate fits and door
  // masks. Only the recessed sockets require owned vertex buffers.
  const copy = fit.details.some(d => d.opening) ? source.clone() : new BufferGeometry();
  if (!copy.index) {
    for (const [name, attr] of Object.entries(source.attributes)) copy.setAttribute(name, attr);
    copy.setIndex(index);
    copy.setAttribute("position", p.clone());
  }
  for (const detail of fit.details) {
    if (detail.opening) {
      if (!closeSocket(copy,detail)) { copy.dispose(); return; }
    } else {
      // Collapse only the detached ring. The continuous painted panel
      // below stays untouched, including its original normals and UVs.
      const { anchor } = detail;
      const move = copy.attributes.position;
      for (let i = detail.start*3; i < detail.end*3; i++) {
        move.setXYZ(index.getX(i), p.getX(anchor), p.getY(anchor), p.getZ(anchor));
      }
    }
  }
  mesh.geometry = copy;
  return () => {
    if (mesh.geometry === copy) mesh.geometry = source;
    copy.dispose();
  };
}
