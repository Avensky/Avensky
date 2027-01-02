import {
  BufferGeometry, Float32BufferAttribute, InstancedMesh, Matrix4, Mesh,
  SkinnedMesh, Uint8BufferAttribute, Vector3, type Object3D,
} from "three";
import { indexFingerprint } from "../damage/roadPartSlices.ts";

// The cab, lenses and even tire faces use the same atlas. Match the body
// and the indexed lamp surfaces before reading any of them. Landmarks are
// triangle number, its first corner in vehicle mm and atlas UV in 900ths.
type Landmark = [number, number, number, number, number, number];
type Atlas = [string, string, number, number, number, Landmark[]];
const plans = new Map<string, Atlas>([
  ["stage-van", ["Van01_Van01_0", "Van01", 3826, 9831, 3552700336, [
    [381,888,1048,2599,94.4,741.6], [1377,-888,1048,2599,10.4,741.6],
    [334,631,889,2738,870,632.9], [331,-905,890,2657,869.8,796.3],
    [1751,-829,1819,-2719,483.9,551.4], [1765,872,1613,-2761,502.6,554.8],
  ]]],
  ["stage-heavy-truck-03", ["BigTruck002_BigTruck03_0", "BigTruck03", 6704, 15477, 3915320244, [
    [3640,1061,1131,3873,380.8,144.8], [3396,-1061,1131,3873,426.9,144.8],
    [2552,1027,1665,3741,305.2,262], [2324,-1027,1665,3741,305.2,262],
    [2700,24,2445,2236,418.3,240.7], [3160,207,1197,-4484,250.6,335.1],
    [4008,-1150,573,-4454,78.2,506], [4116,1150,573,-4454,204.4,506],
  ]]],
  ["stage-garbage-truck", ["GarbageTruck01_GarbageTruck01_0", "GarbageTruck01", 6258, 13338, 1263155551, [
    [362,657,1001,3961,583.4,710.1], [423,-657,1001,3961,583.4,710.1],
    [2570,963,1242,3958,632.4,706.3], [3006,-823,1293,3958,619.1,701.4],
    [2378,138,2091,-4047,682.5,409.8], [2442,-1161,1161,-3386,152.8,232.1],
    [2466,-1118,3134,-3237,711.3,44.4], [192,-221,2017,-4070,742,461.5],
  ]]],
]);

export function hasWorkLampPlan(id: string) {
  return plans.has(id);
}

// The hopper is extracted lazily, sometimes after many lamp updates. Keep
// its motion local to this clone. The door rig supplies the actual matrix,
// so a changed lift curve cannot leave the lights hanging on the chassis.
type Follow = (gate?: Object3D) => void;
const followers = new WeakMap<Mesh, Set<Follow>>();
export function syncWorkHopperLamps(body: Mesh, gate?: Object3D) {
  const bindings = followers.get(body);
  if (!bindings) return;
  gate?.updateMatrix();
  for (const follow of bindings) follow(gate);
}

function followHopper(body: Mesh, geometry: BufferGeometry, frame: Matrix4, first: number) {
  const position = geometry.attributes.position;
  const parked = new Float32Array(position.array.slice(3 * first));
  const inverse = frame.clone().invert(), movement = new Matrix4(), point = new Vector3();
  const follow: Follow = gate => {
    if (gate) movement.multiplyMatrices(frame, gate.matrix).multiply(inverse);
    for (let i = first; i < position.count; i++) {
      point.fromArray(parked, 3 * (i - first));
      if (gate) point.applyMatrix4(movement);
      position.setXYZ(i, point.x, point.y, point.z);
    }
    position.needsUpdate = true;
  };
  const bindings = followers.get(body) ?? new Set<Follow>();
  followers.set(body, bindings);
  bindings.add(follow);
  geometry.addEventListener("dispose", () => bindings.delete(follow));
  // InstancedMesh caches its culling sphere. Cover the full lift at rest.
  geometry.computeBoundingSphere();
  geometry.boundingSphere!.radius += 1.55;
}

type Role = 1 | 4 | 5 | 6 | 7 | 8 | 9 | 11 | 15 | 16;

// Clip at the atlas color boundaries on the actual curved cover rather
// than projecting a single plane across the van's wraparound corners.
export function clipLampBand(vertices: Vector3[], y: number, above: boolean) {
  const result: Vector3[] = [];
  let a = vertices.at(-1);
  for (const b of vertices) {
    if (a && (a.y > y) !== (b.y > y)) result.push(a.clone().lerp(b, (y - a.y) / (b.y - a.y)));
    if ((b.y > y) === above) result.push(b);
    a = b;
  }
  return result;
}

export function measureWorkLamps(id: string, root: Object3D) {
  const plan = plans.get(id);
  if (!plan) return;
  const [name, material, vertices, indices, fingerprint, landmarks] = plan;
  const bodies: Mesh[] = [];
  root.traverseVisible(node => {
    if (node.name === name && node instanceof Mesh && !(node instanceof InstancedMesh) &&
        !(node instanceof SkinnedMesh)) bodies.push(node);
  });
  const body = bodies[0];
  if (bodies.length !== 1 || Array.isArray(body.material) || !body.material.visible ||
      body.material.name !== material) return;
  const source: BufferGeometry = body.geometry, index = source.index;
  const { position, uv } = source.attributes;
  // The open van masks only door triangles, leaving all lamp addresses fixed.
  const signature = index ? indexFingerprint(source) : 0;
  if (source.groups.length || source.drawRange.start || source.drawRange.count < indices ||
      index?.count !== indices || position?.count !== vertices || position.itemSize !== 3 ||
      uv?.count !== vertices || uv.itemSize !== 2 ||
      (signature !== fingerprint && !(id === "stage-van" && signature === 663266279))) return;

  body.updateWorldMatrix(true, false);
  const frame = root.parent ? root.parent.matrixWorld.clone().invert() : new Matrix4();
  frame.multiply(body.matrixWorld);
  const point = (i: number) => new Vector3().fromBufferAttribute(position, index.getX(i)).applyMatrix4(frame);
  if (!landmarks.every(([t,x,y,z,u,v]) => {
    const i = index.getX(3*t);
    return point(3*t).multiplyScalar(1000).distanceTo(new Vector3(x,y,z)) < 1 &&
      Math.abs(uv.getX(i)*900-u) < .1 && Math.abs(uv.getY(i)*900-v) < .1;
  })) return;

  const xyz: number[] = [], roles: number[] = [], faces: number[] = [];
  const welded = new Map<string, number>();
  let headlights = 0, brakes = 0, hopper = -1;
  function pane(role: Role, polygon: Vector3[]) {
    const ids = polygon.map(p => {
      const key = [role, Math.round(p.x*1e5), Math.round(p.y*1e5), Math.round(p.z*1e5)].join(",");
      const prior = welded.get(key);
      if (prior !== undefined) return prior;
      const i = roles.length;
      welded.set(key, i);
      xyz.push(p.x, p.y, p.z);
      roles.push(role);
      return i;
    });
    for (let k = 2; k < ids.length; k++) {
      const a = ids[0], b = ids[k-1], c = ids[k];
      if (a === b || b === c || c === a) continue;
      faces.push(a, b, c);
      if (role === 1) headlights++;
      if (role === 4 || role === 5 || role === 8 || role === 9) brakes++;
    }
  }
  function band(role: Role, start: number, count: number, bottom?: number, top?: number) {
    for (let t = start; t < start + count; t++) {
      let triangle = [point(3*t), point(3*t+1), point(3*t+2)];
      if (bottom !== undefined) triangle = clipLampBand(triangle, bottom / 1000, true);
      if (top !== undefined) triangle = clipLampBand(triangle, top / 1000, false);
      if (triangle.length >= 3) pane(role, triangle);
    }
  }
  // On flat housings the source has one large face across the whole
  // painted assembly. Keep the individual painted cells and dark gaskets.
  function cell(role: Role, triangle: number, x: number, y: number, width: number, height = width) {
    const z = point(3*triangle).z;
    const round = width === height;
    const rim = round ? Array.from({length:12}, (_,i) =>
      [Math.cos(i*Math.PI/6), Math.sin(i*Math.PI/6)]) :
      [[-1,-.7],[-.84,-1],[.84,-1],[1,-.7],[1,.7],[.84,1],[-.84,1],[-1,.7]];
    pane(role, rim.map(([a,b]) => new Vector3((x + a*width/2)/1000, (y + b*height/2)/1000, z)));
  }
  if (id === "stage-van") {
    for (const t of [381,1377]) band(1,t,8);
    for (const t of [277,334,252]) band(6,t,t === 334 ? 6 : 2,779,861);
    for (const t of [300,326,324]) band(7,t,t === 326 ? 6 : 2,779,861);
    for (const t of [1751,1763]) {
      band(4,t,12,1600,1744);
      band(11,t,12,1538,1585);
      // The original lower red cells combine stop and turn.
      band(t === 1763 ? 8 : 9,t,12,1425,1517);
    }
  } else if (id === "stage-heavy-truck-03") {
    // Recessed lamps sit above two dark grille slats in the same quad.
    for (const t of [3640,3396]) band(1,t,2,1224,1358);
    band(6,2552,2);
    band(7,2324,2);
    for (const t of [2680,2690,2700,2710,2720]) band(15,t,2);
    cell(8,4116,1077,739,63);
    cell(9,4008,-1077,739,63);
    cell(15,3160,-139,1236,92,48);
    cell(5,3160,0,1236,92,48);
    cell(11,3160,139,1236,92,48);
  } else {
    for (const side of [-1,1]) {
      for (const x of [740,883]) cell(1,side > 0 ? 362 : 423,x*side,1049,99,95);
    }
    band(6,2570,2);
    band(7,3006,2);
    for (const t of [1334,1344,1364,1374,1354,1384,1700,1710,1754,1764]) band(15,t,2);
    hopper = roles.length;
    for (const side of [-1,1]) {
      const signal = side > 0 ? 6 : 7;
      cell(4,2442,1076*side,1075,91);
      cell(signal,2442,945*side,1075,91);
      cell(11,2442,811*side,1075,91);
      cell(4,2466,1023*side,3228,41);
      cell(4,2466,861*side,3228,75);
      cell(signal,2466,739*side,3228,75);
    }
    for (const x of [-43,57,157]) cell(4,2466,x,3228,41);
    cell(5,2378,0,2035,208,34);
    for (const t of [192,216]) band(16,t,8);
  }
  if (!headlights || !brakes || !xyz.every(Number.isFinite)) return;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(xyz, 3));
  geometry.setAttribute("lensRole", new Uint8BufferAttribute(roles, 1));
  geometry.setIndex(faces);
  geometry.userData.reverseLamps = true;
  if (hopper >= 0) followHopper(body, geometry, frame, hopper);
  return { geometry, headlights, brakes };
}
