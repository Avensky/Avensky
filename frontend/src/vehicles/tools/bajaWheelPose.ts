import { Matrix4, Quaternion, Vector3 } from "three";
import type { PhysicsEntitySnapshot } from "../../store/session/networkStore.ts";
import type { createFrontRig } from "./bajaFrontRig.ts";

type Frame = Pick<PhysicsEntitySnapshot, "vehicle_id" | "position" | "rotation" | "wheels" | "collider">;
type Layout = {
  id: string;
  frontTrack: number;
  rearTrack: number;
  frontAxle: number;
  rearAxle: number;
  wheelRadius: number;
  originY: number;
};
type Mount = {
  left: boolean;
  steers: boolean;
  center: readonly number[];
  yaw?: readonly [number, number];
  rig?: ReturnType<typeof createFrontRig>;
};

function finiteTuple(p: readonly number[] | undefined, n: number) {
  if (!p || p.length !== n) return false;
  for (let i = 0; i < n; i++) if (!Number.isFinite(p[i])) return false;
  return true;
}

function readRotation(q: Quaternion, raw: readonly number[]) {
  if (!finiteTuple(raw, 4)) return false;
  q.fromArray(raw);
  if (Math.abs(q.lengthSq() - 1) > 1e-4) return false;
  q.normalize();
  return true;
}

/** Distances in model metres. The sleeve and the sliding stem are rigid.
 * The stem length includes the shoulder at the hub end. */
export type RearSleeve = {
  restGap: number;
  socketDepth: number;
  stemLength: number;
  shoulderDepth: number;
  minimumEngagement: number;
  radialClearance: number;
};

function rearJoint(center: Vector3, side: -1 | 1, fit: RearSleeve) {
  const { restGap, socketDepth, stemLength, shoulderDepth, minimumEngagement, radialClearance } = fit;
  const minGap = Math.max(stemLength, socketDepth + shoulderDepth);
  const reach = socketDepth + stemLength;
  if (![restGap, socketDepth, stemLength, shoulderDepth, minimumEngagement, radialClearance, reach]
      .every(x => Number.isFinite(x) && x > 0) || shoulderDepth >= stemLength ||
      restGap <= minGap || reach - restGap < minimumEngagement) {
    throw new RangeError("Invalid rear sleeve fit");
  }
  const state = {
    carrier: new Matrix4(), extension: 0, radialOffset: 0, engagement: reach - restGap,
  };
  const delta = new Vector3(), translation = new Vector3();
  function reset() {
    state.carrier.identity();
    state.extension = state.radialOffset = 0;
    state.engagement = reach - restGap;
  }
  function sample(beam: Matrix4, inverse: Quaternion, rotation: Quaternion, position: Vector3) {
    // The packet fixes track width. A rigid axle rotating about the midpoint
    // comes up short. Resolve that difference in the rotated sleeve frame.
    delta.copy(center).applyMatrix4(beam).sub(position).negate().applyQuaternion(inverse);
    state.extension = side * delta.x;
    state.radialOffset = Math.hypot(delta.y, delta.z);
    const gap = restGap + state.extension;
    state.engagement = reach - gap;
    if (!(gap > minGap && state.engagement >= minimumEngagement &&
          state.radialOffset < radialClearance)) return false;
    translation.copy(center).applyQuaternion(rotation).negate().add(position);
    state.carrier.makeRotationFromQuaternion(rotation).setPosition(translation);
    return true;
  }
  return { state, sample, reset };
}

// Premultiply model-space rest transforms once. The beam owns the sockets.
// Each carrier owns its stem and brake. Only the rim and tire child spins.
function rearAssembly(left: Vector3, right: Vector3, fit: { left: RearSleeve; right: RearSleeve }) {
  const midpoint = new Vector3().lerpVectors(left, right, .5);
  const a = rearJoint(left, -1, fit.left), b = rearJoint(right, 1, fit.right);
  const beam = new Matrix4(), origin = new Vector3(), translation = new Vector3();
  const inverse = new Quaternion();
  function reset() {
    beam.identity();
    a.reset();
    b.reset();
  }
  function sample(l: Vector3, r: Vector3, roll: Quaternion) {
    origin.lerpVectors(l, r, .5);
    translation.copy(midpoint).applyQuaternion(roll).negate().add(origin);
    beam.makeRotationFromQuaternion(roll).setPosition(translation);
    inverse.copy(roll).invert();
    return a.sample(beam, inverse, roll, l) && b.sample(beam, inverse, roll, r);
  }
  return { state: { beam, left: a.state, right: b.state }, sample, reset };
}

/**
 * Opt-in model-space motion only. Supply four verified neutral hub definitions.
 * Output stays in mount order. Apply rotation to the pivot exactly once, and
 * integrate speed only on its tire child. The brake stays on the pivot.
 * The frame owns wheel contact. An airborne wheel can still be at rest.
 */
export function createWheelPoseSolver(
  layout: Layout, mounts: readonly Mount[], travel: readonly [number, number],
  sleeves?: { left: RearSleeve; right: RearSleeve },
) {
  const { id, frontTrack, rearTrack, frontAxle, rearAxle, wheelRadius, originY } = layout;
  const [low, high] = travel;
  const restY = wheelRadius - originY;
  const angleNoise = 1e-4;
  if (!id || mounts.length !== 4 || ![frontTrack, rearTrack, frontAxle, rearAxle,
      wheelRadius, restY, low, high].every(Number.isFinite) || wheelRadius <= 0 ||
      Math.min(frontTrack, rearTrack, frontAxle - rearAxle) <= .02 || low >= 0 || high <= 0) {
    throw new RangeError("Invalid four-wheel layout");
  }
  const slots = new Set<number>();
  const rigs = new Set<Mount["rig"]>();
  const refs = mounts.map(({ center, left, steers, rig, yaw }) => {
    const key = (steers ? 0 : 2) + (left ? 0 : 1);
    if (slots.has(key) || !finiteTuple(center, 3) || (rig && (!yaw || rigs.has(rig))) ||
        (yaw && (!steers || !finiteTuple(yaw, 2) || yaw[0] > 0 || yaw[1] < 0))) {
      throw new RangeError("Invalid wheel mount");
    }
    slots.add(key);
    if (rig) rigs.add(rig);
    return {
      key, rig, steers, minYaw: yaw?.[0] ?? -Math.PI / 2,
      maxYaw: yaw?.[1] ?? Math.PI / 2, center: new Vector3().fromArray(center),
      x: (left ? -.5 : .5) * (steers ? frontTrack : rearTrack),
      z: steers ? frontAxle : rearAxle,
    };
  });
  if (slots.size !== 4) throw new RangeError("Incomplete wheel mounts");
  const hubs = refs.map(ref => ({
    position: ref.center.clone(), rotation: new Quaternion(), travel: 0, yaw: 0, speed: 0,
  }));
  const rearLeft = refs.findIndex(r => r.key === 2);
  const rearRight = refs.findIndex(r => r.key === 3);
  const axle = sleeves && rearAssembly(refs[rearLeft].center, refs[rearRight].center, sleeves);
  const body = new Vector3(), local = new Vector3(), inverse = new Quaternion();
  const vertical = new Vector3();
  const up = new Vector3(0, 1, 0), forward = new Vector3(0, 0, 1);

  function reset() {
    axle?.reset();
    for (let i = 0; i < 4; i++) {
      const hub = hubs[i];
      hub.position.copy(refs[i].center);
      hub.rotation.identity();
      hub.travel = hub.yaw = hub.speed = 0;
      refs[i].rig?.reset();
    }
    return false;
  }

  function sample(frame: Frame | null | undefined) {
    const wheels = frame?.wheels;
    if (!frame || frame.vehicle_id !== id || wheels?.length !== 4 ||
        !finiteTuple(frame.position, 3) || !readRotation(inverse, frame.rotation)) return reset();
    const nominal = frame.collider?.nominal_wheel_center_y ?? restY;
    if (!Number.isFinite(nominal)) return reset();
    body.fromArray(frame.position);
    // Project float32 world-position rounding onto the local vertical.
    // A large horizontal coordinate only affects travel when the body leans.
    vertical.copy(up).applyQuaternion(inverse);
    const eps = Math.max(1e-4, Math.min(.002, 2 ** -23 * (
      Math.abs(body.x * vertical.x) + Math.abs(body.y * vertical.y) +
      Math.abs(body.z * vertical.z) + 4)));
    inverse.invert();
    let used = 0;
    for (let w = 0; w < 4; w++) {
      const wheel = wheels[w];
      if (!wheel || !finiteTuple(wheel.position, 3)) return reset();
      local.fromArray(wheel.position).sub(body).applyQuaternion(inverse);
      // Packet names do not identify the geometric side. Never borrow a
      // missing corner from the other axle or consume the same corner twice.
      let i = 0;
      while (i < 4 && !(Math.abs(local.x - refs[i].x) <= .01 &&
                        Math.abs(local.z - refs[i].z) <= .01)) i++;
      if (i === 4 || (used & (1 << i))) return reset();
      used |= 1 << i;
      const ref = refs[i], hub = hubs[i];
      const distance = local.y - nominal;
      const yaw = wheel.steer_angle ?? 0, speed = wheel.wheel_speed ?? 0;
      if (!Number.isFinite(distance) || distance < low - eps || distance > high + eps ||
          !Number.isFinite(speed) || !Number.isFinite(yaw) || Math.abs(yaw) >= Math.PI / 2 ||
          !readRotation(hub.rotation, wheel.rotation)) return reset();
      hub.travel = Math.abs(distance) < 1e-4 ? 0 : Math.max(low, Math.min(high, distance));
      hub.position.copy(ref.center);
      hub.position.y += hub.travel;
      hub.speed = speed;
      // A float32 lock angle may round just outside the fitted double.
      if (yaw < ref.minYaw - 1e-6 || yaw > ref.maxYaw + 1e-6 ||
          (!ref.steers && Math.abs(yaw) > 1e-6)) return reset();
      hub.yaw = ref.steers ? Math.max(ref.minYaw, Math.min(ref.maxYaw, yaw)) : 0;
      if (ref.steers) {
        hub.rotation.setFromAxisAngle(up, hub.yaw);
        if (ref.rig && !ref.rig.sample(hub.travel, hub.yaw)) return reset();
      } else {
        hub.rotation.premultiply(inverse).normalize();
      }
    }
    // Both rear wheels share the packet's axle orientation. Preserve the
    // interpolator's slerp, including droop, instead of adding chassis roll.
    const left = hubs[rearLeft], right = hubs[rearRight];
    const q = left.rotation;
    if (Math.abs(q.x) > angleNoise || Math.abs(q.y) > angleNoise || q.angleTo(right.rotation) > angleNoise) return reset();
    const tilt = 2 * Math.atan2(q.w < 0 ? -q.z : q.z, Math.abs(q.w));
    const expected = Math.atan2(right.travel - left.travel, rearTrack);
    if (Math.abs(tilt - expected) > .001 + 2 * eps / rearTrack) return reset();
    q.setFromAxisAngle(forward, Math.abs(tilt) < 1e-7 ? 0 : tilt);
    right.rotation.copy(q);
    if (axle && !axle.sample(left.position, right.position, q)) return reset();
    return true;
  }
  return { hubs, rear: axle?.state, sample, reset };
}
