import { Box3, BufferAttribute, BufferGeometry, InstancedMesh, Matrix4, Mesh, SkinnedMesh, Vector3, type Object3D } from "three";
import { isEmsVan } from "../emergency/emergencyLenses.ts";
import { stagingTestVehicle } from "../stagingTestVehicles.ts";
import { hasLampPlan, reviewBeamMounts, type measureReviewLamps } from "./reviewLamps.ts";

type Pair = NonNullable<ReturnType<typeof measureReviewLamps>>;

// Preserve hand-fit optics. For missing pairs use only actual end-facing
// triangles on dedicated light surfaces, never generic window/paint meshes.
const optical = /head.?light|head.?lamp|tail.?light|tail.?lamp|brake.?light|(?:^|[^a-z])lights?|\dlight[A-Z_]|red.?glass|projector|glows?|glass.?light/i;
const exclude = /interior|in_light|cabin|dashboard|window|windshield|surr|fog|underlight|ambient|license|plate|reverse|back.?up|indicator|blink|signal|turn|reflector|side.?marker|police|light.?bar|steer|emblem|badge/i;

type Chamber = {points: Vector3[]; faces: number[]; box: Box3};
function chamber(): Chamber { return {points: [], faces: [], box: new Box3()}; }
function paired(parts: Chamber[]) {
  const [a, b] = parts.map(part => part.box.getCenter(new Vector3()));
  return parts.every(({ box, faces }) => {
    const size = box.getSize(new Vector3());
    return faces.length >= 6 && size.x >= .035 && size.x < .65 && size.y >= .015 &&
      size.y < .42 && size.z < .56 && faces.length < 48000;
  }) && Math.abs(a.x + b.x) < .12 && Math.abs(a.y - b.y) < .09 && Math.abs(a.z - b.z) < .12;
}

export function completeRoadLamps(id: string, root: Object3D, measured?: Pair): Pair | undefined {
  if (measured?.headlights && measured.brakes) return measured;
  const car = stagingTestVehicle(id);
  if (!car || car.motion !== "ground" || car.transform || /forklift|excavator/.test(id)) return measured;
  // These releases have strict paired signatures. A broken signature is a
  // failed fit and must stay visible to their existing diagnostics.
  if (!measured && hasLampPlan(id,root)) return;
  const [width, height, length] = car.dimensions;
  const candidates = new Map<number, Chamber[]>();
  root.updateWorldMatrix(true, true);
  const local = root.parent ? root.parent.matrixWorld.clone().invert() : new Matrix4();
  root.traverseVisible(mesh => {
    if (!(mesh instanceof Mesh) || mesh instanceof InstancedMesh || mesh instanceof SkinnedMesh ||
        Array.isArray(mesh.material) || !mesh.material.visible || mesh.material.userData.cabinWindow) return;
    const name = mesh.material.name;
    if (!optical.test(name) || exclude.test(name)) return;
    const g: BufferGeometry = mesh.geometry, p = g.attributes.position, idx = g.index;
    if (!p || p.itemSize !== 3 || g.drawRange.start || g.drawRange.count < (idx?.count ?? p.count)) return;
    const frame = new Matrix4().multiplyMatrices(local, mesh.matrixWorld);
    const remap = new Map<string, number>();
    const pts = Array.from({length:p.count}, (_, i) => new Vector3().fromBufferAttribute(p,i).applyMatrix4(frame));
    const direction = (v: Vector3) => {
      const lateral = Math.abs(v.x) / width;
      if (lateral < .16 || lateral > .49 || v.y < .29 * height || v.y > .76 * height) return 0;
      if (v.z > length * .34 && !measured?.headlights && !/tail|brake|red.?glass/i.test(name)) return 1;
      if (v.z < -length * .34 && !measured?.brakes && !/head|projector/i.test(name)) return 4;
      return 0;
    };
    const roles = pts.map(direction);
    for (let i = 0; i < (idx?.count ?? p.count); i += 3) {
      const a = idx?.getX(i) ?? i, b = idx?.getX(i+1) ?? i+1, c = idx?.getX(i+2) ?? i+2;
      const role = roles[a];
      if (!role || role !== roles[b] || role !== roles[c]) continue;
      const u = pts[a], v = pts[b], w = pts[c];
      if (u.x * v.x <= 0 || u.x * w.x <= 0 ||
          Math.abs((v.x-u.x)*(w.y-u.y)-(v.y-u.y)*(w.x-u.x)) < 1e-9) continue;
      let sides = candidates.get(role);
      if (!sides) { sides = [chamber(), chamber()]; candidates.set(role, sides); }
      const side = sides[u.x < 0 ? 0 : 1];
      for (const j of [a,b,c]) {
        const key = `${pts[j].x},${pts[j].y},${pts[j].z}`;
        if (!remap.has(key)) {
          remap.set(key, side.points.length);
          side.points.push(pts[j]);
          side.box.expandByPoint(pts[j]);
        }
        side.faces.push(remap.get(key)!);
      }
    }
  });
  const additions = [...candidates].filter(([, sides]) => paired(sides));
  if (!additions.length) return measured;
  const geometry = measured?.geometry ?? new BufferGeometry();
  const xyz = Array.from(geometry.attributes.position?.array ?? []), roles = Array.from(geometry.attributes.lensRole?.array ?? []);
  const indices = Array.from(geometry.index?.array ?? []);
  let headlights = measured?.headlights ?? 0, brakes = measured?.brakes ?? 0;
  for (const [role, sides] of additions) for (const side of sides) {
    const first = roles.length;
    for (const p of side.points) { xyz.push(p.x,p.y,p.z); roles.push(role); }
    for (const i of side.faces) indices.push(first+i);
    if (role === 1) headlights += side.faces.length/3;
    else brakes += side.faces.length/3;
  }
  geometry.setAttribute("position",new BufferAttribute(new Float32Array(xyz),3));
  geometry.setAttribute("lensRole",new BufferAttribute(new Uint8Array(roles),1));
  geometry.setIndex(indices);
  return {geometry,headlights,brakes};
}

// Bind lights to the current entity only, even during an asynchronous car swap.
const mounts = new Map<string, { model: string; points: number[][]; ride?: Vector3 }>();
const listeners = new Set<() => void>();
export const subscribeLampFit = (notify: () => void) => { listeners.add(notify); return () => { listeners.delete(notify); }; };
export function fittedBeamMounts(entity: string, model: string) {
  const fit = mounts.get(entity);
  return fit?.model === model ? fit.points : undefined;
}
// Read the current pickup height without rebuilding the spotlights or
// dispatching a React update for every suspension sample.
export function fittedBeamHeight(entity: string, model: string) {
  const fit = mounts.get(entity);
  return fit?.model === model ? fit.ride?.y ?? 0 : 0;
}
export function bindLampFit(entity: string, model: string, geometry?: BufferGeometry, zOffset = 0, ride?: Vector3) {
  // Fixed EMS mounts still follow the live chassis when ride height changes.
  const fixed = reviewBeamMounts.get(model);
  if (!geometry?.index || (fixed && !isEmsVan(model))) return;
  const {position, lensRole} = geometry.attributes;
  const sides = [new Box3(), new Box3()], p = new Vector3();
  for (const i of geometry.index.array) {
    if (lensRole.getX(i) !== 1) continue;
    p.fromBufferAttribute(position,i);
    sides[p.x < 0 ? 0 : 1].expandByPoint(p);
  }
  if (sides.some(box => box.isEmpty())) return;
  const fit = {model, ride, points: fixed ?? sides.map(box => {
    box.getCenter(p);
    return [p.x + (ride?.x ?? 0), p.y, box.max.z + zOffset + (ride?.z ?? 0) + .01];
  })};
  mounts.set(entity, fit);
  listeners.forEach(listener => listener());
  return () => {
    if (mounts.get(entity) !== fit) return;
    mounts.delete(entity);
    listeners.forEach(listener => listener());
  };
}
