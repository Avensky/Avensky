import { MAX_WHEEL_ANGLE } from "../../controls/wheelGeometry.ts";
import { canonicalVehicleId } from "../vehicleIdentity.ts";

export type DriverSteeringState = { value: number; velocity: number };
const RESPONSE = 15;
const clamp = (value: number) => Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;

/** Exact critically damped response for a constant input during this frame.
 * This is presentation only: the car continues to receive immediate input. */
export function advanceDriverSteering(state: DriverSteeringState, input: number, delta: number) {
  if (!Number.isFinite(delta) || delta <= 0) return state.value;
  const target = clamp(input), displacement = state.value - target;
  const change = state.velocity + RESPONSE * displacement;
  const decay = Math.exp(-RESPONSE * delta);
  state.value = clamp(target + (displacement + change * delta) * decay);
  state.velocity = (state.velocity - RESPONSE * change * delta) * decay;
  if (Math.abs(state.value - target) < .00001 && Math.abs(state.velocity) < .0001) {
    state.value = target; state.velocity = 0;
  }
  return state.value;
}

type Frame = DriverSteeringState & { vehicle: string; time: number };
const frames = new Map<string, Frame>();

/** Wheel and hands share one sample per R3F clock frame, independent of callback
 * order. A new actor/vehicle starts from neutral; a background-tab gap does not
 * turn into a single large jump on the next visible frame. */
export function sampleDriverSteering(actorId: string, vehicleId: string, input: number, frameTimeSeconds: number) {
  const vehicle = canonicalVehicleId(vehicleId);
  let frame = frames.get(actorId);
  if (!frame || frame.vehicle !== vehicle || frameTimeSeconds < frame.time) {
    frame = { vehicle, time: frameTimeSeconds, value: 0, velocity: 0 };
    frames.set(actorId, frame);
    return 0;
  }
  if (!Number.isFinite(frameTimeSeconds) || frameTimeSeconds === frame.time) return frame.value;
  const delta = Math.min(.1, Math.max(0, frameTimeSeconds - frame.time));
  frame.time = frameTimeSeconds;
  return advanceDriverSteering(frame, input, delta);
}

export function releaseDriverSteering(actorId: string, vehicleId: string) {
  if (frames.get(actorId)?.vehicle === canonicalVehicleId(vehicleId)) frames.delete(actorId);
}

export function driverSteeringAngle(steer: number) {
  return -clamp(steer) * MAX_WHEEL_ANGLE * Math.PI / 180;
}
