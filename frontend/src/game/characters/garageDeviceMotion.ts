import type { Emote } from "./garageEmotes";

// The existing phone grip solves the left wrist; the right hand taps the
// screen. All key times share one clip so the held pose exactly matches stow.
export const DEVICE_RAISE = .72;
export const DEVICE_TAP_END = 1.28;
export const DEVICE_END = 2.02;
const phone = { offset: [.066, -.23, .34], angles: [-.52, -.13, -.07] } as const;
const low = { offset: [.213, -.363, .197], angles: [-.27, .11, -.29] } as const;
const hold = { prop: phone, head: [.21, .09, -.04], torso: [.08, .04, -.02],
  rightHand: [-.46, -.21, .52], rightPalm: [[.26, -.3, .92], [.06, -.95, -.33]], fingers: ["cup", "point"] } as const;
export const GARAGE_DEVICE_EMOTE: Emote = {
  id: "garage-device", name: "Garage device", prop: "phone", duration: DEVICE_END,
  keys: [
    [0, {}],
    [.18 / DEVICE_END, { prop: { ...low, show: 0 }, head: [.05, .04, -.02] }],
    [.38 / DEVICE_END, { prop: low, head: [.13, .1, -.04], torso: [.04, .02, -.02] }],
    [DEVICE_RAISE / DEVICE_END, hold],
    [.88 / DEVICE_END, { ...hold, rightHand: [-.28, -.29, .595] }],
    [1.08 / DEVICE_END, { ...hold, rightHand: [-.44, -.236, .53] }],
    [DEVICE_TAP_END / DEVICE_END, hold],
    [1.67 / DEVICE_END, { prop: low, head: [.08, .07, -.025], torso: [.03, .01, -.01] }],
    [1.87 / DEVICE_END, { prop: { ...low, show: 0 }, head: [.03, .02, 0] }],
    [1, {}],
  ],
};
export type DeviceMode = "hold" | "intro" | "stow";
export type DeviceMotion = { time: number; activity: string; pending: boolean; tapping: boolean };
export function startDeviceMotion(mode: DeviceMode, activity = ""): DeviceMotion {
  return { time: mode === "stow" ? DEVICE_TAP_END : 0, activity, pending: false, tapping: false };
}

/** A held phone sleeps until a new choice. Rapid input coalesces to a single
 * follow-up tap; camera/asset polling is not an animation trigger. */
export function stepDeviceMotion(state: DeviceMotion, mode: DeviceMode, activity: string, seconds: number, reduced: boolean) {
  if (reduced) {
    state.time = mode === "hold" ? DEVICE_RAISE : DEVICE_END;
    state.activity = activity; state.pending = state.tapping = false;
    return false;
  }
  const step = Math.min(.075, Math.max(0, Number.isFinite(seconds) ? seconds : 0));
  if (mode !== "hold") {
    state.time = Math.min(DEVICE_END, state.time + step);
    return state.time < DEVICE_END;
  }
  if (activity !== state.activity) { state.activity = activity; state.pending = true; }
  if (state.time < DEVICE_RAISE) {
    state.time = Math.min(DEVICE_RAISE, state.time + step);
    return state.time < DEVICE_RAISE || state.pending;
  }
  if (!state.tapping && state.pending) { state.pending = false; state.tapping = true; }
  if (!state.tapping) return false;
  state.time = Math.min(DEVICE_TAP_END, state.time + step);
  if (state.time >= DEVICE_TAP_END) { state.time = DEVICE_RAISE; state.tapping = false; }
  return state.tapping || state.pending;
}
