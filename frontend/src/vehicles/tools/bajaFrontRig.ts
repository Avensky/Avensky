import { Matrix4, Quaternion, Vector3 } from "three";

export interface FrontLink {
  /** Rest references in model metres, before the body-origin shift. */
  inner: Vector3;
  outer: Vector3;
  insertRadius: number;
}

export interface FrontLimits {
  travel: readonly [number, number];
  yaw: readonly [number, number];
}

const finite = (p: Vector3) =>
  Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
const includesRest = ([min, max]: readonly [number, number]) =>
  Number.isFinite(min) && Number.isFinite(max) && min <= 0 && max >= 0;

// Opt-in fitting calculation only. Premultiply authored model-space matrices
// by the returned deltas. Never feed the previous pose back into the solver.
// Positive stroke exposes a sliding insert. Negative stroke requires an
// independently verified receiver. Neither establishes physical clearance.
export function createFrontRig(center: Vector3, mounts: readonly FrontLink[], limits: FrontLimits) {
  if (!finite(center) || !mounts.length || !includesRest(limits.travel) || !includesRest(limits.yaw)) {
    throw new RangeError("Invalid front corner");
  }
  const hub = center.clone();
  const [low, high] = limits.travel;
  const [minYaw, maxYaw] = limits.yaw;
  const refs = mounts.map(({ inner, outer, insertRadius }) => {
    const axis = outer.clone().sub(inner);
    const length = axis.length();
    if (!finite(inner) || !finite(outer) || !Number.isFinite(length) || length < 1e-6 ||
        !Number.isFinite(insertRadius) || insertRadius <= 0) {
      throw new RangeError("Invalid front link");
    }
    return { inner: inner.clone(), outer: outer.clone(), radius: insertRadius,
      length, axis: axis.normalize() };
  });
  const carrier = new Matrix4();
  const links = refs.map(() => ({
    motion: new Matrix4(), stroke: 0, insert: new Matrix4(), visible: false,
  }));
  const origin = new Vector3(), end = new Vector3(), axis = new Vector3();
  const side = new Vector3(), normal = new Vector3(), scale = new Vector3();
  const up = new Vector3(0, 1, 0), right = new Vector3(1, 0, 0);
  const rotation = new Quaternion();

  function reset() {
    carrier.identity();
    for (const link of links) {
      link.motion.identity();
      link.stroke = 0;
      link.insert.identity();
      link.visible = false;
    }
  }

  // Signed displacement from static sag in metres, steering in radians.
  // Reject missing or invalid samples as a whole, including partial updates.
  function sample(travel: number, yaw: number) {
    const valid = Number.isFinite(travel) && travel >= low && travel <= high &&
      Number.isFinite(yaw) && yaw >= minYaw && yaw <= maxYaw;
    if (!valid || (travel === 0 && yaw === 0)) {
      reset();
      return valid;
    }
    carrier.makeRotationY(yaw);
    origin.copy(hub).applyMatrix4(carrier).negate().add(hub);
    origin.y += travel;
    carrier.setPosition(origin);
    for (let i = 0; i < refs.length; i++) {
      const ref = refs[i], link = links[i];
      end.copy(ref.outer).applyMatrix4(carrier);
      axis.subVectors(end, ref.inner);
      const span = axis.length();
      if (!Number.isFinite(span) || span < 1e-8 || axis.normalize().dot(ref.axis) < -1 + 1e-8) {
        reset();
        return false;
      }
      link.stroke = span - ref.length;
      rotation.setFromUnitVectors(ref.axis, axis);
      link.motion.makeRotationFromQuaternion(rotation);
      origin.copy(ref.outer).applyQuaternion(rotation).negate().add(end);
      link.motion.setPosition(origin);

      // Only the exposed insert scales. Unit Y cylinder with a 3 mm overlap
      // at the inner reference and 5 mm inside the rigid moving link.
      link.visible = link.stroke > 0;
      if (!link.visible) {
        link.insert.identity();
        continue;
      }
      side.crossVectors(axis, Math.abs(axis.y) > .99 ? right : up).normalize();
      normal.crossVectors(axis, side);
      origin.copy(ref.inner).addScaledVector(axis, link.stroke / 2 + .001);
      scale.set(ref.radius, link.stroke + .008, ref.radius);
      link.insert.makeBasis(normal, axis, side).scale(scale).setPosition(origin);
    }
    return true;
  }
  return { carrier, links, sample, reset };
}
