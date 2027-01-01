import { BufferGeometry, DoubleSide, Float32BufferAttribute, MathUtils, Mesh, MeshStandardMaterial, type Object3D } from "three";

// Section A. Height and depth in millimetres, then the vertical change in
// normal across the pressed shoulder. The outer rows blend into the repaired
// steel. Cut the strip into the existing panels so gaps and arches stay open.
const center = -.059;
const section = [
  [-125,0,0], [-75,0,-.055], [-35,0,-.12], [-23,-.40,-.16], [-18,-1.26,-.34],
  [-15,-2.57,-.54], [-13.8,-3,-.40], [-13,-3.05,.08], [-11.4,-.65,-1.5],
  [-10,1.05,-.67], [-8.4,1.60,-.15], [-6.5,1.73,-.07], [6.2,1.73,.01],
  [8.4,1.6,.12], [10,1.05,.29], [11.4,-.65,1.5], [13,-3.05,.32],
  [13.8,-3,-.33], [15,-2.57,-.55], [18,-1.26,-.40], [23,-.40,-.075],
  [30,0,.12], [49,0,.12], [102,0,0],
].map(([height, depth, slope]) => ({ y: center + height / 1000, depth: depth / 1000, slope }));

// The hood mask uses the original vertex numbers. Only accept a replacement
// made here and validate its source against the existing panel registry.
const sources = new WeakMap<BufferGeometry, BufferGeometry>();
export function timecarMoldingSource(geometry: BufferGeometry) {
  return sources.get(geometry) ?? geometry;
}

type Point = number[]; // x, y, z, nx, ny, nz, u, v
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
function slice(poly: Point[], y: number) {
  const below: Point[] = [], above: Point[] = [];
  let a = poly[poly.length - 1];
  for (const b of poly) {
    if ((a[1] < y && b[1] > y) || (a[1] > y && b[1] < y)) {
      // Always interpolate from the lower endpoint on shared edges.
      const [lo, hi] = a[1] < b[1] ? [a, b] : [b, a];
      const t = (y - lo[1]) / (hi[1] - lo[1]);
      const point = lo.map((x, i) => i === 1 ? y : mix(x, hi[i], t));
      below.push(point);
      above.push(point);
    }
    if (b[1] <= y) below.push(b);
    if (b[1] >= y) above.push(b);
    a = b;
  }
  return [below, above];
}

function press(source: BufferGeometry) {
  const { position: p, normal: n, uv } = source.attributes;
  const input = Array.from({ length: p.count }, (_, i) => [
    p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), uv.getX(i), uv.getY(i),
  ]);
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [];
  const steel: number[] = [], rubber: number[] = [];
  const ids = new Map<Point, number>();
  const bottom = section[0].y, top = section[section.length - 1].y;
  function vertex(point: Point) {
    const known = ids.get(point);
    if (known !== undefined) return known;
    const [px, y, z, nx, py, nz, u, v] = point;
    let x = px, ny = py;
    const side = Math.sign(x), width = Math.abs(x);
    if (width > .68 && y >= bottom && y <= top) {
      const i = Math.max(1, section.findIndex(row => row.y >= y));
      const a = section[i - 1], b = section[i], t = (y - a.y) / (b.y - a.y);
      const radius = z < 0 ? Math.hypot(z + 1.161, y + .336) - .392 : Math.hypot(z - 1.271, y + .360) - .336;
      const depth = MathUtils.smoothstep(width, .68, .755) * MathUtils.smoothstep(radius, 0, .021) *
        (.74 + .26 * MathUtils.smoothstep(z, -1.62, -1.52));
      x += side * depth * mix(a.depth, b.depth, t);
      ny += Math.abs(nx) * MathUtils.smoothstep(nx * side, .40, .92) * mix(a.slope, b.slope, t);
    }
    const id = positions.length / 3, length = Math.hypot(nx, ny, nz) || 1;
    positions.push(x, y, z);
    normals.push(nx / length, ny / length, nz / length);
    uvs.push(u, v);
    ids.set(point, id);
    return id;
  }
  input.forEach(vertex);
  const index = source.index!;
  for (let f = 0; f < index.count; f += 3) {
    let poly = [0, 1, 2].map(j => input[index.getX(f + j)]);
    const low = Math.min(...poly.map(v => v[1])), high = Math.max(...poly.map(v => v[1]));
    if (high <= bottom || low >= top || poly.every(v => Math.abs(v[0]) <= .68)) {
      steel.push(index.getX(f), index.getX(f + 1), index.getX(f + 2));
      continue;
    }
    const side = Math.sign(poly[0][0]);
    const cutoff = poly.every(v => Math.abs(v[2]) < .8) ? .40 : .67;
    const outer = poly.every(v => side * v[0] > .74 && side * v[3] > cutoff);
    const emit = (part: Point[]) => {
      if (part.length < 3) return;
      const y = part.reduce((sum, v) => sum + v[1], 0) / part.length;
      const target = outer && Math.abs(y - center) < .013 ? rubber : steel;
      const start = vertex(part[0]);
      for (let j = 2; j < part.length; j++) target.push(start, vertex(part[j - 1]), vertex(part[j]));
    };
    for (const row of section) if (row.y > low && row.y < high) {
      const [here, next] = slice(poly, row.y);
      emit(here);
      poly = next;
    }
    emit(poly);
  }
  // Two disjoint index buffers keep paint and rubber independent without
  // duplicating attributes or covering the steel with a coplanar decal.
  const panel = new BufferGeometry(), strip = new BufferGeometry();
  panel.setAttribute("position", new Float32BufferAttribute(positions, 3));
  panel.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  panel.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  for (const [name, attr] of Object.entries(panel.attributes)) strip.setAttribute(name, attr);
  panel.setIndex(steel);
  strip.setIndex(rubber);
  return { panel, strip };
}

export function fitTimecarMolding(root: Object3D, hinges: readonly { pivot: Object3D }[] = []) {
  const body = root.getObjectByName("Mesh046_18"), trim = root.getObjectByName("Mesh046_2");
  if (!(body instanceof Mesh) || !(trim instanceof Mesh) ||
      body.material.name !== "Time:BTTF_TimeMachine1_1985Paint_Material1" ||
      trim.material.name !== "Time:BTTF_TimeMachine1_1985Coloured_Material1" ||
      body.geometry.attributes.position?.count !== 2019 || trim.geometry.attributes.position?.count !== 15957 ||
      body.geometry.index?.count !== (hinges.length ? 4266 : 8775) || (hinges.length && hinges.length !== 2)) return;
  const skins: Mesh[] = [body];
  for (const { pivot } of hinges) {
    const door = pivot.children.find(m => m instanceof Mesh && m.material.name === body.material.name);
    if (!(door instanceof Mesh)) return;
    skins.push(door);
  }
  if (skins.some(m => !m.geometry.index || !m.geometry.hasAttribute("uv") || !m.geometry.hasAttribute("normal")) ||
      skins.reduce((n, m) => n + m.geometry.index!.count, 0) !== 8775) return;

  // Remove only the two short backing strips. The same draw holds marker
  // surrounds, bumper ends and headlamp bezels addressed by vertex ID.
  const raw: BufferGeometry = trim.geometry, index = raw.index;
  if (!index) return;
  const keep: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    if (Math.min(a, b, c) < 207 || Math.max(a, b, c) > 218) keep.push(a, b, c);
  }
  if (index.count - keep.length !== 30) return;
  const clean = raw.clone().setIndex(keep);
  trim.geometry = clean;
  const satin = new MeshStandardMaterial({
    name: "Satin black inlay", color: 0x222730, roughness: .48, metalness: .09, side: DoubleSide,
  });
  const parts = skins.map(mesh => {
    const original: BufferGeometry = mesh.geometry;
    const { panel, strip } = press(original);
    const bar = new Mesh(strip, satin);
    bar.name = "timecar-side-molding";
    bar.castShadow = mesh.castShadow;
    bar.receiveShadow = mesh.receiveShadow;
    mesh.add(bar);
    mesh.geometry = panel;
    sources.set(panel, original);
    return { mesh, original, panel, bar };
  });
  return () => {
    if (!parts.length) return;
    for (const { mesh, original, panel, bar } of parts.splice(0)) {
      if (mesh.geometry === panel) mesh.geometry = original;
      sources.delete(panel);
      bar.removeFromParent();
      bar.geometry.dispose();
      panel.dispose();
    }
    if (trim.geometry === clean) trim.geometry = raw;
    clean.dispose();
    satin.dispose();
  };
}
