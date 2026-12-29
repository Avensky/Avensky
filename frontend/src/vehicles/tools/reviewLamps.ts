import { Box3, BufferAttribute, BufferGeometry, InstancedMesh, Matrix4, Mesh, SkinnedMesh, Vector3, type Object3D } from "three";

// Match individual GLTF primitives in the normalized scene, before paint,
// body-origin compensation or world placement. A material alone can also
// name the fog lamps, reverse lights, auxiliary pods or an entire cluster.
type Part = [slot: string, vertices: number, indices: number, role: 1 | 4,
  left: number, right: number, bottom: number, top: number, back: number, front: number];

export const sportProjectorLimit = .64;
const sportCover: Part = ["Outer_glass", 5586, 0, 1, -.918, .918, .856, 1.075, 1.557, 1.710];

const parts = new Map<string, Part[]>([
  // Main front polycarbonate shell and rear red cells only. The grille,
  // fog lamps, reverse strip, roof stop and side markers have separate draws.
  ["review-tacoma-trd-pro-2024", [
    ["Clear polycarbonate lamp cover", 1440, 7464, 1, -.875, .877, .964, 1.173, 1.958, 2.355],
    ["Plastic_Red_R0.15_SphericalNormalMap", 874, 3144, 4, -.833, .835, .911, 1.240, -2.694, -2.529],
  ]],
  // The E46 rotates its lamps. Use actual vertex extrema, since rotating the
  // accessor box projects empty corners beyond the three millimetre guard.
  ["review-bmw-m3-e46-m2-motoring", [
    ["b:M_LightGlassNormal_OuterClear_Low1", 311, 1125, 1, .321, .773, .520, .647, 1.747, 2.018],
    ["b:M_LightGlassNormal_OuterClear_Low1", 310, 1125, 1, -.773, -.321, .520, .647, 1.747, 2.018],
    ["b:M_LightGlass_Red_Low1", 74, 249, 4, .476, .741, .597, .723, -2.261, -2.057],
    ["b:M_LightGlass_Red_Low1", 74, 249, 4, -.741, -.476, .597, .723, -2.261, -2.057],
  ]],
  // The rear cover spans several chambers with different functions.
  ["review-wrx-sti-spec-c", [
    ["mat_9", 46, 192, 1, .410, .742, .564, .746, 1.733, 2.052],
    ["mat_9", 46, 192, 1, -.734, -.402, .564, .746, 1.733, 2.052],
  ]],
  ["review-civic-ek9-spoon", [
    ["reflector_main", 832, 4098, 1, -.640, .640, .513, .649, 1.774, 1.916],
    ["chrome_red_tails", 6368, 36096, 4, -.778, .778, .704, .810, -1.856, -1.707],
  ]],
  ["review-wrangler-rubicon-4xe-2024", [
    ["projector_lamp", 1320, 0, 1, -.511, .511, .976, 1.024, 1.895, 1.911],
    ["red_ridges_tex", 1176, 0, 4, -.814, .814, .951, 1.137, -2.215, -2.197],
  ]],
  ["review-wrangler-sport-s-1941-2025", [
    sportCover,
    ["Red_Glass", 1332, 0, 4, -.816, .815, .925, 1.062, -1.929, -1.814],
  ]],
]);

function matches({ min, max }: Box3, [left, right, bottom, top, back, front]: number[]) {
  return Math.max(Math.abs(min.x - left), Math.abs(max.x - right),
    Math.abs(min.y - bottom), Math.abs(max.y - top),
    Math.abs(min.z - back), Math.abs(max.z - front)) < .003;
}

// The Sport S shares one unindexed primitive between two round headlights
// and two fender indicators. A 12 cm gap separates the pairs. Check every
// triangle, both pairs' mirrored extents and their welded vertex counts.
export function sportProjectors(geometry: BufferGeometry, matrix: Matrix4) {
  const position = geometry.getAttribute("position"), point = new Vector3();
  if (geometry.index || position?.itemSize !== 3 || position.count !== sportCover[1]) return;
  const groups = Array.from({ length: 4 }, () => ({
    bounds: new Box3(), vertices: new Set<string>(), count: 0,
  }));
  const selected: number[] = [];
  let group = 0;
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i).applyMatrix4(matrix);
    const slot = (point.x < 0 ? 1 : 0) + (Math.abs(point.x) > sportProjectorLimit ? 2 : 0);
    if (i % 3 !== 0 && slot !== group) return;
    group = slot;
    point.x = Math.abs(point.x);
    groups[slot].bounds.expandByPoint(point);
    groups[slot].vertices.add(point.x + "," + point.y + "," + point.z);
    groups[slot].count++;
    if (slot < 2) selected.push(i);
  }
  for (const [i, { bounds, vertices, count }] of groups.entries()) {
    if (i < 2) {
      if (count !== 512 * 3 || vertices.size !== 273 ||
          !matches(bounds, [.382, .579, .878, 1.075, 1.602, 1.652])) return;
    } else if (count !== 419 * 3 || vertices.size !== 230 ||
        !matches(bounds, [.705, .918, .856, .920, 1.557, 1.710])) return;
  }
  return selected;
}

/** Owns only the overlay. The GLTF scene, materials and geometry stay shared. */
export function measureReviewLamps(id: string, root: Object3D) {
  const plan = parts.get(id);
  if (!plan) return;
  root.updateWorldMatrix(true, true);
  const local = root.parent ? root.parent.matrixWorld.clone().invert() : new Matrix4();
  const found = new Map<Part, Mesh[]>();
  const matrix = new Matrix4(), box = new Box3(), point = new Vector3();
  root.traverseVisible(mesh => {
    if (!(mesh instanceof Mesh) || mesh instanceof SkinnedMesh || mesh instanceof InstancedMesh ||
        Array.isArray(mesh.material) || !mesh.material.visible) return;
    const { geometry, material } = mesh, position = geometry.getAttribute("position");
    if (!position || position.itemSize !== 3 || geometry.drawRange.start !== 0 ||
        geometry.drawRange.count < (geometry.index?.count ?? position.count)) return;
    const candidates = plan.filter(([name, vertices, indices]) => name === material.name &&
      position.count === vertices && (geometry.index?.count ?? 0) === indices);
    if (!candidates.length) return;
    matrix.multiplyMatrices(local, mesh.matrixWorld);
    box.makeEmpty();
    for (let i = 0; i < position.count; i++) {
      box.expandByPoint(point.fromBufferAttribute(position, i).applyMatrix4(matrix));
    }
    for (const part of candidates) {
      const [, , , , ...bounds] = part;
      if (!matches(box, bounds)) continue;
      if (!found.has(part)) found.set(part, []);
      found.get(part)!.push(mesh);
    }
  });
  if (plan.some(part => found.get(part)?.length !== 1)) return;

  const xyz: number[] = [], roles: number[] = [], indices: number[] = [];
  let headlights = 0, brakes = 0;
  for (const part of plan) {
    const mesh = found.get(part)![0], role = part[3];
    const position = mesh.geometry.getAttribute("position"), index = mesh.geometry.index;
    matrix.multiplyMatrices(local, mesh.matrixWorld);
    const selected = part === sportCover ? sportProjectors(mesh.geometry, matrix) : undefined;
    if (part === sportCover && !selected) return;
    // Weld coincident vertices only within one primitive. In particular,
    // both Jeeps supply unindexed triangles, including the paired lamps.
    const welded = new Map<string, number>(), remap: number[] = [];
    for (let i = 0; i < (selected?.length ?? position.count); i++) {
      const { x, y, z } = point.fromBufferAttribute(position, selected?.[i] ?? i).applyMatrix4(matrix);
      if (Math.abs(x) < .2 || !Number.isFinite(x + y + z)) return;
      const key = x + "," + y + "," + z;
      if (!welded.has(key)) {
        welded.set(key, roles.length);
        xyz.push(x, y, z);
        roles.push(role);
      }
      remap.push(welded.get(key)!);
    }
    const count = index?.count ?? remap.length;
    let sides = 0;
    for (let i = 0; i < count; i += 3) {
      const a = remap[index?.getX(i) ?? i], b = remap[index?.getX(i + 1) ?? i + 1];
      const c = remap[index?.getX(i + 2) ?? i + 2];
      if (a === undefined || b === undefined || c === undefined) return;
      const x = xyz[a * 3], y = xyz[a * 3 + 1];
      if (x * xyz[b * 3] < 0 || x * xyz[c * 3] < 0) return;
      const area = (xyz[b * 3] - x) * (xyz[c * 3 + 1] - y) - (xyz[c * 3] - x) * (xyz[b * 3 + 1] - y);
      if (Math.abs(area) > 1e-10) sides |= x < 0 ? 1 : 2;
      indices.push(a, b, c);
    }
    if (sides !== ((part[4] < 0 ? 1 : 0) | (part[5] > 0 ? 2 : 0))) return;
    if (role === 1) headlights += count / 3;
    else brakes += count / 3;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(xyz), 3));
  geometry.setAttribute("lensRole", new BufferAttribute(new Uint8Array(roles), 1));
  geometry.setIndex(indices);
  return { geometry, headlights, brakes };
}

// Return only aggregate counts to the signed-in staging comparison.
export function auditReviewLamps(id: string, root: Object3D) {
  if (!parts.has(id)) return null;
  const measured = measureReviewLamps(id, root);
  if (!measured) return { ok: false, headlights: 0, brakes: 0 };
  const { geometry, headlights, brakes } = measured;
  geometry.dispose();
  return { ok: true, headlights, brakes };
}
