import type { LayoutObject } from "../../worldBuilder/document/layoutDocument.ts";
import type { LanePoint } from "./drivingLanes.ts";
// Test explicit editor collision boxes against the swept width and height of a
// road car. A building, temporary barrier or tunnel lining can close a lane.
// Mesh decks and vehicle-sized corner clearance also get a native Rapier check
// when a circuit is installed.

export function laneObstacles(objects: readonly LayoutObject[], closed: ReadonlySet<string>, halfWidth: number, height: number) {
  const boxes = objects.flatMap(object => {
    if (!object.solid || object.road || object.model || object.vehicle ||
      object.piece.startsWith("kit-") || closed.has(object.id))
      return [];
    const angle = object.yaw * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
    return object.parts.filter(part => part.solid !== false && part.shape === "box" && !part.rise).map(part => {
      const u = part.position[0] * object.size[0], v = part.position[2] * object.size[2];
      const x = object.position[0] + c * u + s * v, z = object.position[2] - s * u + c * v;
      const y = object.position[1] + part.position[1] * object.size[1];
      const halfX = part.size[0] * object.size[0] / 2 + halfWidth;
      const halfZ = part.size[2] * object.size[2] / 2 + halfWidth;
      const halfY = part.size[1] * object.size[1] / 2;
      const ex = Math.abs(c) * halfX + Math.abs(s) * halfZ;
      const ez = Math.abs(s) * halfX + Math.abs(c) * halfZ;
      return { id: object.id, x, z, c, s, halfX, halfZ, low: y - halfY - height, high: y + halfY - .34,
        left: x - ex, right: x + ex, near: z - ez, far: z + ez };
    });
  }).sort((a, b) => a.left - b.left);
  // Long decks may span the map. Index ordinary props in street-sized bands
  // so each turn checks only nearby candidates, including during editor drags.
  const bands = new Map<number, typeof boxes>(), wide: typeof boxes = [];
  const band = (x: number) => Math.floor(x / 32);
  for (const box of boxes) {
    const first = band(box.left), last = band(box.right);
    if (last - first > 64) {
      wide.push(box);
      continue;
    }
    for (let i = first; i <= last; i++) {
      let candidates = bands.get(i);
      if (!candidates) {
        candidates = [];
        bands.set(i, candidates);
      }
      candidates.push(box);
    }
  }
  return (a: LanePoint, b: LanePoint, road: string, nextRoad?: string) => {
    const left = Math.min(a.x, b.x), right = Math.max(a.x, b.x);
    const near = Math.min(a.z, b.z), far = Math.max(a.z, b.z);
    const low = Math.min(a.y, b.y), high = Math.max(a.y, b.y);
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const first = band(left), last = band(right);
    const candidates = first === last ? (bands.get(first) ?? []).concat(wide) : boxes;
    for (const box of candidates) {
      if (box.left > right) {
        if (first !== last)
          break;
        continue;
      }
      if (box.right < left || box.far < near || box.near > far || box.high < low || box.low > high ||
        box.id === road || box.id === nextRoad)
        continue;
      const x = a.x - box.x, z = a.z - box.z;
      let enter = 0, exit = 1;
      function clips(start: number, delta: number, min: number, max: number) {
        if (Math.abs(delta) < 1e-9)
          return start >= min && start <= max;
        const t0 = (min - start) / delta, t1 = (max - start) / delta;
        enter = Math.max(enter, Math.min(t0, t1));
        exit = Math.min(exit, Math.max(t0, t1));
        return enter <= exit;
      }
      if (clips(box.c * x - box.s * z, box.c * dx - box.s * dz, -box.halfX, box.halfX) &&
        clips(box.s * x + box.c * z, box.s * dx + box.c * dz, -box.halfZ, box.halfZ) &&
        clips(a.y, dy, box.low, box.high))
        return true;
    }
    return false;
  };
}
