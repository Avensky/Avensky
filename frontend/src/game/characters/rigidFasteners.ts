import { Box3, MathUtils, Vector3, type BufferGeometry } from "three";

export type FastenerAnchor = { center: Vector3; shiftY: number; radius: number };

/** Let each metal fitting follow its patch of fabric without stretching like fabric.
 * The fitted displacement is averaged across connected vertices, including UV splits.
 * Runs only on a cold fit and writes to the actor's private geometry. */
export function seatRigidFasteners(source: BufferGeometry, fitted: BufferGeometry, anchors: FastenerAnchor[]) {
  const index = source.index;
  if (!index) return fitted.clone();
  const before = source.getAttribute("position"), after = fitted.getAttribute("position");
  const parents = new Uint32Array(before.count);
  function root(i: number) {
    while (i !== parents[i]) {
      parents[i] = parents[parents[i]];
      i = parents[i];
    }
    return i;
  }
  const seams = new Map<string, number>();
  for (let i = 0; i < before.count; ++i) {
    // Weld only for grouping. Leave the authored indices, normals and UV splits intact.
    const key = Math.round(before.getX(i) * 1e5) + "," + Math.round(before.getY(i) * 1e5) + "," + Math.round(before.getZ(i) * 1e5);
    const match = seams.get(key);
    parents[i] = match ?? i;
    if (match === undefined) seams.set(key, i);
  }
  for (let i = 0; i < index.count; i += 3) {
    const a = root(index.getX(i));
    parents[root(index.getX(i + 1))] = a;
    parents[root(index.getX(i + 2))] = a;
  }
  const shifts = new Map<number, { sum: Vector3; box: Box3; count: number }>();
  const delta = new Vector3();
  for (let i = 0; i < before.count; ++i) {
    const id = root(i);
    let part = shifts.get(id);
    if (!part) shifts.set(id, part = { sum: new Vector3(), box: new Box3(), count: 0 });
    part.box.expandByPoint(delta.fromBufferAttribute(before, i));
    part.sum.add(delta.set(after.getX(i) - before.getX(i), after.getY(i) - before.getY(i), after.getZ(i) - before.getZ(i)));
    part.count++;
  }
  for (const { sum, box, count } of shifts.values()) {
    sum.divideScalar(count);
    // Keep the pierced cloth and thread close to small eyelets. Larger closures
    // sit on top of their straps and must not pull the whole placket along.
    const size = box.getSize(delta);
    const radius = Math.max(size.x, size.y, size.z) / 2;
    if (radius >= .002 && radius <= .008 && sum.lengthSq() > 1e-10) {
      anchors.push({ center: box.getCenter(new Vector3()), shiftY: sum.y, radius });
    }
  }
  const result = source.clone(), position = result.getAttribute("position");
  for (let i = 0; i < before.count; ++i) {
    const { sum } = shifts.get(root(i))!;
    position.setXYZ(i, before.getX(i) + sum.x, before.getY(i) + sum.y, before.getZ(i) + sum.z);
  }
  result.computeBoundingBox();
  result.computeBoundingSphere();
  return result;
}

/** Restore authored eyelet holes, feathering into the fitted hem between rings. */
export function seatEyeletFabric(anchors: FastenerAnchor[], source: BufferGeometry, fitted: BufferGeometry) {
  const before = source.getAttribute("position"), after = fitted.getAttribute("position");
  const point = new Vector3();
  const feather = .014;
  const low = Math.min(...anchors.map(a => a.center.y - a.radius - feather));
  const high = Math.max(...anchors.map(a => a.center.y + a.radius + feather));
  for (let i = 0; i < before.count; ++i) {
    if (before.getY(i) < low || before.getY(i) > high) continue;
    point.fromBufferAttribute(before, i);
    let total = 0, shiftY = 0;
    for (const anchor of anchors) {
      const d = point.distanceToSquared(anchor.center);
      if (d >= (anchor.radius + feather) ** 2) continue;
      const weight = 1 - MathUtils.smoothstep(Math.sqrt(d), anchor.radius, anchor.radius + feather);
      shiftY += weight * anchor.shiftY;
      total += weight;
    }
    if (!total) continue;
    // Preserve the radial fit against the torso. Pulling the lining outward too
    // would separate its edge from the panel between adjacent eyelets.
    after.setY(i, MathUtils.lerp(after.getY(i), point.y + shiftY / total, Math.min(1, total)));
  }
  fitted.computeBoundingBox();
  fitted.computeBoundingSphere();
}
