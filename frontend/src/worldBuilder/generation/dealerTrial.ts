import type { VehicleAssetId } from "../vehicles/vehicleCatalog.ts";

// Editor tuning for the assisted dealership loop only. Prices are fictional
// and never used in wallet, profile, vehicle selection or ownership messages.
const samples: Partial<Record<VehicleAssetId, [number, number, number]>> = {
  mini: [8200, 3.6, 5.6], ae86: [10500, 3.8, 5.4], cx30: [12400, 3.4, 5.5],
  brz: [16200, 4.3, 6], fortuner: [18300, 3.1, 5], camaro: [23500, 5.6, 6.1],
  charger70: [31000, 4.8, 4.8], landcruiser: [35000, 3.2, 5.1],
  supra: [42500, 6, 6.6], skyline34: [58500, 6.3, 6.5],
};

export function demoSpec(id: VehicleAssetId) {
  const pair = samples[id];
  if (!pair) throw Error("No demonstration car for this listing.");
  return { price: pair[0], acceleration: pair[1], brake: pair[2] };
}

export type Trial = {
  car: VehicleAssetId; distance: number; speed: number; gates: number;
  braked: boolean; status: "ready" | "driving" | "passed" | "missed" | "delivered";
};

// Arc-length table for the exact same 46 × 34 m oval drawn in the lot.
// Start south of the displays, head east, then return through the gold bay.
const steps = 360;
const arc = [0];
for (let i = 0; i < steps; i++) {
  const a = (i + .5) * Math.PI * 2 / steps;
  arc.push(arc[i] + Math.hypot(23 * Math.cos(a), 17 * Math.sin(a)) * Math.PI * 2 / steps);
}
export const lap = arc[steps];
export function oval(angle: number) {
  return { x: 23 * Math.sin(angle), z: 17 * Math.cos(angle),
    yaw: Math.atan2(23 * Math.cos(angle), -17 * Math.sin(angle)) };
}

export function trialPose(distance: number, siteYaw = 0) {
  const along = Math.max(0, distance) % lap;
  const hi = arc.findIndex(d => d > along);
  const t = (along - arc[hi - 1]) / (arc[hi] - arc[hi - 1]);
  const pose=oval((hi - 1 + t) * 2 * Math.PI / steps);
  if (!siteYaw) return pose;
  const a=siteYaw*Math.PI/180, c=Math.cos(a), s=Math.sin(a);
  return { x: pose.x*c+pose.z*s, z: pose.z*c-pose.x*s, yaw: pose.yaw+a };
}

export function newTrial(car: VehicleAssetId): Trial {
  demoSpec(car);
  return { car, distance: 0, speed: 0, gates: 0, braked: false, status: "ready" };
}

// Limit each step even after a browser pause. Steering follows the track.
// Players control acceleration and braking, with a 10 m stopping box.
export function advanceTrial(state: Trial, seconds: number, throttle: boolean, brake: boolean): Trial {
  if ((state.status !== "ready" && state.status !== "driving") ||
    (state.status === "ready" && (!throttle || brake)) || !Number.isFinite(seconds) || seconds <= 0) return state;
  const spec = demoSpec(state.car), dt = Math.min(seconds, .05);
  const rate = brake ? -spec.brake : throttle ? spec.acceleration : -1.65;
  const speed = Math.max(0, Math.min(11, state.speed + dt * rate));
  const distance = state.distance + (speed + state.speed) * dt / 2;
  const gates = Math.min(3, Math.floor(4 * distance / lap));
  const braked = state.braked || (brake && gates === 3 && state.speed > 0);
  const stopped = distance >= lap - 5 && speed === 0 && braked;
  return { car: state.car, speed, distance, gates, braked,
    status: distance > lap + 5 ? "missed" : stopped ? "passed" : "driving" };
}

export function acceptDemo(state: Trial, car: VehicleAssetId): Trial {
  if (state.car !== car || state.status !== "passed") throw Error("Return this car to its delivery bay first.");
  return { ...state, status: "delivered" };
}

export function createDealerRun(initial: Trial) {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    read: () => state,
    onMove: (refresh: () => void) => {
      listeners.add(refresh);
      return () => { listeners.delete(refresh); };
    },
    tick: (seconds: number, gas: boolean, brake: boolean) => {
      const before = state.distance;
      state = advanceTrial(state, seconds, gas, brake);
      if (before !== state.distance) listeners.forEach(refresh => refresh());
    },
    takeKeys: () => { state = acceptDemo(state, initial.car); },
  };
}
