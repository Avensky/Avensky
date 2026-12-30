import { hasStockProjectors, measureStockProjectors } from "./stockRoadDetails.ts";
import { model3VisualId } from "./model3Optics.ts";
import { torreyProjectors } from "./torreyOptics.ts";
import { Box3, BufferAttribute, BufferGeometry, InstancedMesh, Matrix4, Mesh, SkinnedMesh, Vector3, type Object3D } from "three";

// Match individual GLTF primitives in the normalized scene, before paint,
// body-origin compensation or world placement. A material alone can also
// name the fog lamps, reverse lights, auxiliary pods or an entire cluster.
type Part = [slot: string, vertices: number, indices: number, role: 1 | 4,
  left: number, right: number, bottom: number, top: number, back: number, front: number];

export const sportProjectorLimit = .64;
const sportCover: Part = ["Outer_glass", 5586, 0, 1, -.918, .918, .856, 1.075, 1.557, 1.710];

// Both Model 3 exports share the same projector and brake strip geometry.
// The standard car uses one atlas for many unrelated parts.
function model3Lights(atlas = ""): Part[] {
  return [
    [atlas || "right_front_light", 170, 879, 1, -.676, -.497, .614, .683, 1.832, 1.917],
    [atlas || "left_front_light", 167, 858, 1, .497, .677, .614, .683, 1.832, 1.917],
    [atlas || "breaklight_l", 302, 1632, 4, -.740, .740, .869, .878, -2.284, -2.225],
  ];
}

const miataLeft: Part = ["RLA_miata_brakelight", 622, 1644, 4, .333, .663, .531, .678, -1.881, -1.690];
const miataRight: Part = ["RLA_miata_brakelight", 622, 1644, 4, -.670, -.340, .531, .678, -1.881, -1.690];

const truenoBrakes: Part = ["AE86:MI_Light1", 726, 2820, 4, -.722, .722, .648, .778, -2.100, -1.959];
const torreyCover: Part = ["Light_glass", 1923, 6858, 1, -.93508, .86687, .58210, .86340, -2.18045, 2.15343];
const wrxStop: Part = ["Brake Light Glass", 352, 528, 4, -.09150, .09772, 1.25370, 1.29533, -1.71291, -1.70801];
const c8Brakes: Part = ["Brake Lights", 108, 294, 4, -.802, .802, .742, .871, -2.164, -1.933];

const parts = new Map<string, Part[]>([
  ["review-trueno-ae86-1985", [truenoBrakes]],
  ["review-corvette-stingray-harlows", [torreyCover]],
  ["review-corvette-stingray-c8-2019", [
    ["Headlights", 246, 1164, 1, -.744, .744, .602, .645, 1.851, 1.885],
    c8Brakes,
  ]],
  ["review-wrangler-adventure-rubicon", [
    ["t_light_d", 120, 480, 1, .3916, .5722, .9307, 1.1113, 1.851, 1.8673],
    ["t_light_d", 120, 480, 1, -.5722, -.3916, .9307, 1.1113, 1.851, 1.8673],
    ["t_light_d.001", 86, 258, 4, .6644, .825, .9162, 1.0981, -2.2527, -2.244],
    ["t_light_d.001", 85, 255, 4, -.825, -.6644, .9162, 1.0981, -2.2527, -2.244],
  ]],
  ["review-wrx-sti-sti", [
    ["Light Bulb", 140, 576, 1, -.7533, .7603, .7279, .7822, 2.0404, 2.0438],
    ["Bright Lights.001", 812, 3072, 4, -.6712, .6813, .9614, 1.0973, -2.2257, -2.1454],
    wrxStop,
  ]],
  ["review-granvia-hybrid", [
    ["Light_Mat", 601, 1128, 1, -.8184, .8184, .9204, .9703, 2.0306, 2.0451],
    ["Light_Mat", 445, 840, 1, -.7162, .7162, .9026, .9488, 2.0852, 2.0984],
    ["Red_Metal", 1178, 4866, 4, -.8882, .8882, .971, 1.1195, -2.5567, -2.1746],
    ["Red_Metal", 1109, 3372, 4, -.7368, .7368, 1.0318, 1.1084, -2.6431, -2.5406],
  ]],
  ["review-model-3-realistic-graphics", model3Lights()],
  ["review-model-3-standard-source", model3Lights("AL_MATERIAL_00001")],
  ["review-miata-mx5-mx5", [
    ["RLA_miata_halo_L", 6144, 6144, 1, -.574, .566, .603, .747, 1.632, 1.642],
    miataLeft, miataRight,
  ]],
  // Main front polycarbonate shell and rear red cells only. The grille,
  // fog lamps, reverse strip, roof stop and side markers have separate draws.
  ["review-tacoma-trd-pro-2024", [
    ["Clear polycarbonate lamp cover", 1440, 7464, 1, -.875, .877, .964, 1.173, 1.958, 2.355],
    ["Plastic_Red_R0.15_SphericalNormalMap", 874, 3144, 4, -.833, .835, .911, 1.240, -2.694, -2.529],
  ]],
  // The TT27 retains the TRD lamp assemblies on a raised, shifted body.
  ["review-tacoma-baja", [
    ["Clear polycarbonate lamp cover", 1440, 7464, 1, -.88416, .88670, 1.22884, 1.43711, 2.11628, 2.51351],
    ["Plastic_Red_R0.15_SphericalNormalMap", 874, 3144, 4, -.83252, .83457, 1.17530, 1.50503, -2.53540, -2.37081],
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

function lampPlan(id: string, root: Object3D) {
  // The original Baja still loads when the optional truck is unavailable.
  if (id === "review-tacoma-baja" && !root.getObjectByName("TT27_Sprung")) return;
  return parts.get(model3VisualId(id, root));
}

// The STI's four high bulbs protrude up to 3.22 mm from their cover.
// Reuse only the 64 rear-facing cap triangles instead of the 8,192 bulb
// triangles. Skip this optional signal if its layout changes.
function wrxCap(mesh: Mesh, transform: Matrix4) {
  const p = mesh.geometry.getAttribute("position"), index = mesh.geometry.index!;
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  const ids: number[] = [];
  for (let i = 192; i < 384; i += 3) {
    const x = index.getX(i), y = index.getX(i+1), z = index.getX(i+2);
    a.fromBufferAttribute(p, x).applyMatrix4(transform);
    b.fromBufferAttribute(p, y).applyMatrix4(transform);
    c.fromBufferAttribute(p, z).applyMatrix4(transform);
    if (!((b.x-a.x)*(c.y-a.y) - (c.x-a.x)*(b.y-a.y) < -1e-6)) return;
    ids.push(x, y, z);
  }
  return ids;
}

/** Owns only the overlay. The GLTF scene, materials and geometry stay shared. */
export function measureReviewLamps(id: string, root: Object3D) {
  if (hasStockProjectors(id)) return measureStockProjectors(id, root);
  const plan = lampPlan(id, root);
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
  if (plan.some(part => part !== wrxStop && found.get(part)?.length !== 1)) return;

  const xyz: number[] = [], roles: number[] = [], indices: number[] = [];
  let headlights = 0, brakes = 0;
  for (const part of plan) {
    // A missing auxiliary stop must never disable the primary lamps.
    if (part === wrxStop && found.get(part)?.length !== 1) continue;
    const mesh = found.get(part)![0], role = part[3];
    const position = mesh.geometry.getAttribute("position");
    matrix.multiplyMatrices(local, mesh.matrixWorld);
    const selected = part === sportCover ? sportProjectors(mesh.geometry, matrix) :
      part === torreyCover ? torreyProjectors(mesh.geometry) :
      part === wrxStop ? wrxCap(mesh, matrix) : undefined;
    if (part === wrxStop && !selected) continue;
    if ((part === sportCover || part === torreyCover) && !selected) return;
    // A selection already lists vertex IDs in triangle order.
    const index = selected ? null : mesh.geometry.index;
    // Weld coincident vertices only within one primitive. In particular,
    // both Jeeps supply unindexed triangles, including the paired lamps.
    const welded = new Map<string, number>(), remap: number[] = [];
    for (let i = 0; i < (selected?.length ?? position.count); i++) {
      const { x, y, z } = point.fromBufferAttribute(position, selected?.[i] ?? i).applyMatrix4(matrix);
      if (part === torreyCover && !(x > (i < 444 ? .626 : -.782) && x < (i < 444 ? .714 : -.694) &&
          y > .629 && y < .682 && z > 1.853 && z < 1.894)) return;
      const high = part === c8Brakes && i < 24;
      if (!Number.isFinite(x + y + z) || (part !== wrxStop && (high ?
          Math.abs(x) > .283 || y < .847 || y > .874 || z > -2.122 : Math.abs(x) < .2))) return;
      const key = x + "," + y + "," + z;
      if (!welded.has(key)) {
        welded.set(key, roles.length);
        xyz.push(x, y, part === wrxStop ? z - .004 : z);
        roles.push(high || part === wrxStop ? 5 : role);
      }
      remap.push(welded.get(key)!);
    }
    // The Miata rear atlas also contains the neutral center and amber
    // turn chamber. Use only the red annulus and check its indexed island.
    const annulus = part === miataLeft || part === miataRight;
    // The Trueno atlas holds trim, turn, red and reverse sections in order.
    const trueno = part === truenoBrakes;
    const count = index?.count ?? remap.length;
    let used = 0;
    let sides = 0;
    for (let i = 0; i < count; i += 3) {
      if (annulus || trueno) {
        if (!index) return;
        const isRed = (v: number) => trueno ? v >= 374 && v < 654 : v >= 182 && v <= 311;
        const red = isRed(index.getX(i));
        if (isRed(index.getX(i + 1)) !== red || isRed(index.getX(i + 2)) !== red ||
            red !== (trueno ? i >= 1308 && i < 2532 : i >= 594 && i < 1062)) return;
        if (!red) continue;
      }
      const a = remap[index?.getX(i) ?? i], b = remap[index?.getX(i + 1) ?? i + 1];
      const c = remap[index?.getX(i + 2) ?? i + 2];
      if (a === undefined || b === undefined || c === undefined) return;
      const x = xyz[a * 3], y = xyz[a * 3 + 1];
      if (part === wrxStop) {
        indices.push(a, b, c);
        used++;
        continue;
      }
      // The C8 high stop is the first isolated island. Keep both high
      // stops off when just the running lights are on.
      if (part === c8Brakes) {
        const high = i < 66;
        if ((roles[a] === 5) !== high || (roles[b] === 5) !== high || (roles[c] === 5) !== high) return;
        if (high) {
          indices.push(a, b, c);
          used++;
          continue;
        }
      }
      if (x * xyz[b * 3] < 0 || x * xyz[c * 3] < 0) return;
      const area = (xyz[b * 3] - x) * (xyz[c * 3 + 1] - y) - (xyz[c * 3] - x) * (xyz[b * 3 + 1] - y);
      if (Math.abs(area) > 1e-10) sides |= x < 0 ? 1 : 2;
      indices.push(a, b, c);
      used++;
    }
    if ((annulus && used !== 156) || (trueno && used !== 408) ||
        (part === torreyCover && used !== 296)) return;
    if (part === wrxStop ? used !== 64 : sides !== ((part[4] < 0 ? 1 : 0) | (part[5] > 0 ? 2 : 0))) return;
    if (role === 1) headlights += used;
    else brakes += used;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(xyz), 3));
  geometry.setAttribute("lensRole", new BufferAttribute(new Uint8Array(roles), 1));
  geometry.setIndex(indices);
  return { geometry, headlights, brakes };
}

// Return only aggregate counts to the signed-in staging comparison.
export function auditReviewLamps(id: string, root: Object3D) {
  if (!hasStockProjectors(id) && !lampPlan(id, root)) return null;
  const measured = measureReviewLamps(id, root);
  if (!measured) return { ok: false, headlights: 0, brakes: 0 };
  const { geometry, headlights, brakes } = measured;
  geometry.dispose();
  return { ok: true, headlights, brakes };
}
