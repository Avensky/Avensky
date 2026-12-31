import { Box3, Mesh, Vector3, type Object3D } from "three";

export const BRZ_COLUMN_MESH = "Mesh119_black1_0";
export type BrzColumnTargets = Partial<Record<"lights" | "wipers" | "cruise", Vector3>>;

// Measured connected handle components in the installed FR-S source geometry.
// They are part of the static dashboard, not any Mesh128 steering-wheel mesh.
// Validate the geometry before deriving a target; a renamed proxy or a partial
// lower-detail model must not put an invisible physical switch in empty space.
const handles = [
  { id: "lights", min: [-.556564, .670083, -.421250], max: [-.458478, .721316, -.360209], side: -1 },
  { id: "wipers", min: [-.264408, .670083, -.421162], max: [-.166497, .720440, -.360472], side: 1 },
] as const;

function measureHandle(mesh: Mesh, handle: typeof handles[number]) {
  const position = mesh.geometry.getAttribute("position");
  if (!position || position.itemSize !== 3) return;
  const expected = new Box3(new Vector3(...handle.min), new Vector3(...handle.max));
  const probe = expected.clone().expandByScalar(.0008);
  const labels = new Int32Array(position.count).fill(-1);
  const points: Vector3[] = [], keys = new Map<string, number>(), parents: number[] = [];
  const point = new Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    if (!probe.containsPoint(point)) continue;
    // The source repeats vertices across hard edges and UV seams. Welding at
    // 10 micrometres identifies physical components without changing geometry.
    const key = `${Math.round(point.x * 1e5)},${Math.round(point.y * 1e5)},${Math.round(point.z * 1e5)}`;
    let id = keys.get(key);
    if (id === undefined) {
      id = points.length; keys.set(key, id); points.push(point.clone()); parents.push(id);
    }
    labels[i] = id;
  }
  const find = (value: number): number => {
    while (parents[value] !== value) { parents[value] = parents[parents[value]]; value = parents[value]; }
    return value;
  };
  const used = new Set<number>(), index = mesh.geometry.getIndex();
  const count = index?.count ?? position.count;
  for (let i = 0; i + 2 < count; i += 3) {
    const a = labels[index ? index.getX(i) : i], b = labels[index ? index.getX(i + 1) : i + 1], c = labels[index ? index.getX(i + 2) : i + 2];
    if (a === undefined || b === undefined || c === undefined || a < 0 || b < 0 || c < 0) continue;
    const root = find(a); parents[find(b)] = root; parents[find(c)] = root;
    used.add(a); used.add(b); used.add(c);
  }
  const components = new Map<number, Vector3[]>();
  for (const id of used) {
    const root = find(id), list = components.get(root) ?? [];
    list.push(points[id]); components.set(root, list);
  }
  for (const component of components.values()) {
    if (component.length < 64) continue;
    const bounds = new Box3().setFromPoints(component);
    if (bounds.min.distanceTo(expected.min) > .002 || bounds.max.distanceTo(expected.max) > .002) continue;
    // Use the actual outer knob rather than the stem's midpoint behind the rim.
    const tip = component.filter(p => handle.side < 0 ? p.x <= bounds.min.x + .024 : p.x >= bounds.max.x - .024);
    return new Box3().setFromPoints(tip).getCenter(new Vector3());
  }
}

/** Read-only, once per prepared local rig. Returned points are in model-root
 * space, so the camera projection follows the rendered source transforms.
 * No verified cruise lever exists in this binding; use the full Column page. */
export function prepareBrzColumnTargets(root: Object3D): BrzColumnTargets | undefined {
  const mesh = root.getObjectByName(BRZ_COLUMN_MESH);
  if (!(mesh instanceof Mesh)) return;
  root.updateWorldMatrix(true, true);
  const targets: BrzColumnTargets = {};
  for (const handle of handles) {
    const local = measureHandle(mesh, handle);
    if (local) targets[handle.id] = root.worldToLocal(mesh.localToWorld(local));
  }
  return targets.lights || targets.wipers ? targets : undefined;
}
