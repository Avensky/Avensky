import { Euler, Quaternion, Vector3 } from "three";
import { fifthWheelHeight, fifthWheelZ } from "../net/semiHitches.ts";
import type { PhysicsEntitySnapshot as Entity } from "../store/session/networkStore";

const next = { empty: "front", front: "center", center: "rear", rear: "empty" } as const;

// Both snapshots give the body origin, not the kingpin. Measure the gap at
// the two couplings even when the tractor and box point in different directions.
function approach(me: Entity, deck: NonNullable<Entity["parked_semi"]>, z: number, originY: number) {
  const truck = new Quaternion().fromArray(me.rotation);
  const box = new Quaternion().fromArray(deck, 3);
  const pin = new Vector3(0, fifthWheelHeight - originY, z);
  const delta = pin.clone().applyQuaternion(box).add(new Vector3().fromArray(deck))
    .sub(pin.applyQuaternion(truck).add(new Vector3().fromArray(me.position)));
  const gap = Math.hypot(delta.x, delta.z);
  const yaw = new Euler().setFromQuaternion(truck.invert().multiply(box), "YXZ").y * 180 / Math.PI;
  return { yaw, gap, height: Math.abs(delta.y) };
}

// Guidance only. The server rechecks speed, brake, throttle, ground and hitch.
export function semiControls(me: Entity, originY?: number) {
  const id = me.vehicle_id, z = fifthWheelZ(id);
  if (!id || z === undefined || originY === undefined || me.health?.defeated ||
      Boolean(me.parked_semi) === Boolean(me.trailer)) return;
  const stopped = Math.abs(me.speed) < .3;
  const parked = (me.parking_brake ?? 0) >= .8;
  const detached = !!me.parked_semi;
  const pose = detached ? undefined : me.work_pose;
  if (!stopped && !pose && !(detached && Math.abs(me.speed) < 3)) return;
  const { yaw, gap, height } = me.parked_semi ? approach(me, me.parked_semi, z, originY)
    : { yaw: me.trailer![0], gap: 0, height: 0 };
  const yawLimit = detached ? 8 : 6;
  const load = me.semi_load ?? "empty";
  const required = detached ? 4 : 10;
  const supported = (me.wheels?.length ?? 0) >= required && !!me.wheels?.slice(0, required).every(w => w.grounded);
  const ready = parked && stopped && supported && !pose;
  const alignment = gap > .45 ? "Back the fifth wheel under the pin."
    : height > .25 ? "Move to level ground."
    : Math.abs(yaw) > yawLimit ? `Straighten to within ${yawLimit}°.` : "";
  return {
    id, pose, stopped, parked, detached, load, supported,
    hitch: ready && !alignment ? (detached ? "attach" : "detach") : undefined,
    cargo: ready && !detached ? next[load] : undefined,
    distance: detached ? `${gap.toFixed(2)} m · ${Math.abs(yaw).toFixed(1)}°` : "",
    hint: pose ? "Close both doors before changing the load or hitch."
      : alignment || (!stopped ? "Stop to couple." : !supported ? "Keep all wheels on level ground." : ""),
  } as const;
}
