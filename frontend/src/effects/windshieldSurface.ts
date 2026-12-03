import { Box3, Float32BufferAttribute, Matrix4, Mesh, Vector3, Vector4, type BufferGeometry, type Object3D } from "three";

export type WindshieldWiperArc = {
  origin: Vector3;
  horizontal: Vector3;
  vertical: Vector3;
  blade: Vector4;
  radians: number;
};

export interface WindshieldSurface {
  source: Mesh;
  geometry: BufferGeometry;
  hasPhysicalWipers: boolean;
  wipers: [WindshieldWiperArc, WindshieldWiperArc] | null;
}

const surfaces = new Map<string, WindshieldSurface>();
const sweeps = new Map<string, number>();

function wiperArc(pivot: Object3D | undefined, model: Object3D): WindshieldWiperArc | null {
  const data = pivot?.userData.windshieldWiper;
  if (!pivot?.parent || !data || !Number.isFinite(data.radians) || Math.abs(data.radians) < .001 ||
      ![data.axis, data.near, data.far].every(value => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite))) return null;
  const toModel = new Matrix4().copy(model.matrixWorld).invert().multiply(pivot.parent.matrixWorld);
  const origin = pivot.position.clone().applyMatrix4(toModel);
  const axis = new Vector3().fromArray(data.axis).transformDirection(toModel);
  const horizontal = new Vector3(1, 0, 0).projectOnPlane(axis).normalize();
  if (horizontal.lengthSq() < .5) horizontal.set(0, 0, 1).projectOnPlane(axis).normalize();
  const vertical = new Vector3().crossVectors(axis, horizontal).normalize();
  const near = new Vector3().fromArray(data.near).add(pivot.position).applyMatrix4(toModel).sub(origin);
  const far = new Vector3().fromArray(data.far).add(pivot.position).applyMatrix4(toModel).sub(origin);
  if (near.distanceToSquared(far) < .000001) return null;
  return { origin, horizontal, vertical,
    blade: new Vector4(near.dot(horizontal), near.dot(vertical), far.dot(horizontal), far.dot(vertical)), radians: data.radians };
}

/** CPU counterpart of the shader's swept-segment lookup, also useful for
 * geometry diagnostics. Its result indexes the shared normalized cycle history. */
export function windshieldWiperPass(arc: WindshieldWiperArc, point: Vector3): number | null {
  const relative = point.clone().sub(arc.origin);
  const x = relative.dot(arc.horizontal), y = relative.dot(arc.vertical);
  const { blade } = arc, dx = blade.z - blade.x, dy = blade.w - blade.y;
  const length = dx * dx + dy * dy, dot = blade.x * dx + blade.y * dy;
  const discriminant = dot * dot - length * (blade.x * blade.x + blade.y * blade.y - x * x - y * y);
  if (length < 1e-8 || discriminant < 0) return null;
  let at = (-dot + Math.sqrt(discriminant)) / length;
  if (at < -1e-5 || at > 1.00001) at = (-dot - Math.sqrt(discriminant)) / length;
  if (at < -1e-5 || at > 1.00001) return null;
  const angle = Math.atan2(y, x) - Math.atan2(blade.y + at * dy, blade.x + at * dx);
  const pass = Math.atan2(Math.sin(angle), Math.cos(angle)) / arc.radians;
  return pass >= -1e-5 && pass <= 1.00001 ? Math.max(0, Math.min(1, pass)) : null;
}

/** Project the complete authored windshield into a continuous rain UV space.
 * The source can use atlas UVs and its own rotation; neither is modified.
 * Retaining its exact triangles lets opaque pillars, roof and dash occlude
 * the effect naturally at every aspect ratio and driver-camera position. */
export function createWindshieldGeometry(source: Mesh, model: Object3D, wipers: [WindshieldWiperArc, WindshieldWiperArc] | null = null): BufferGeometry | null {
  const position = source.geometry.getAttribute("position");
  if (!position?.count) return null;
  model.updateWorldMatrix(true, true);
  const toModel = new Matrix4().copy(model.matrixWorld).invert().multiply(source.matrixWorld);
  const bounds = new Box3();
  const point = new Vector3();
  for (let i = 0; i < position.count; i++) bounds.expandByPoint(point.fromBufferAttribute(position, i).applyMatrix4(toModel));
  const width = bounds.max.x - bounds.min.x, height = bounds.max.y - bounds.min.y;
  if (width < .001 || height < .001) return null;
  const uv = new Float32Array(position.count * 2);
  const bladeCoordinates = [new Float32Array(position.count * 2), new Float32Array(position.count * 2)];
  const relative = new Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i).applyMatrix4(toModel);
    // +X is the driver's left in the shared source-model frame (+Z forward).
    uv[i * 2] = (bounds.max.x - point.x) / width;
    uv[i * 2 + 1] = (point.y - bounds.min.y) / height;
    wipers?.forEach((arc, blade) => {
      relative.copy(point).sub(arc.origin);
      bladeCoordinates[blade][i * 2] = relative.dot(arc.horizontal);
      bladeCoordinates[blade][i * 2 + 1] = relative.dot(arc.vertical);
    });
  }
  const geometry = source.geometry.clone();
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geometry.setAttribute("wipeLeft", new Float32BufferAttribute(bladeCoordinates[0], 2));
  geometry.setAttribute("wipeRight", new Float32BufferAttribute(bladeCoordinates[1], 2));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/** Bind only the named front glass. Missing/unsupported models keep the
 * generic fallback, rather than mistaking a rear or side window for it. */
export function bindWindshieldSurface(player: string, model: Object3D, hasPhysicalWipers = false): () => void {
  const source = model.getObjectByName("WINDSHIELD");
  if (!(source instanceof Mesh)) return () => {};
  model.updateWorldMatrix(true, true);
  const left = hasPhysicalWipers ? wiperArc(model.getObjectByName("brz-wiper-left-pivot"), model) : null;
  const right = hasPhysicalWipers ? wiperArc(model.getObjectByName("brz-wiper-right-pivot"), model) : null;
  const wipers: [WindshieldWiperArc, WindshieldWiperArc] | null = left && right ? [left, right] : null;
  const geometry = createWindshieldGeometry(source, model, wipers);
  if (!geometry) return () => {};
  const binding = { source, geometry, hasPhysicalWipers, wipers };
  surfaces.set(player, binding);
  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    if (surfaces.get(player) === binding) surfaces.delete(player);
    geometry.dispose();
  };
}

export function getWindshieldSurface(player: string) { return surfaces.get(player); }
export function setDriverWiperSweep(player: string, sweep: number) { sweeps.set(player, sweep); }
export function getDriverWiperSweep(player: string) { return sweeps.get(player) ?? 0; }
export function clearDriverWiperSweep(player: string) { sweeps.delete(player); }
