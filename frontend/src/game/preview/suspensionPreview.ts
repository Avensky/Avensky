import { subscribeGarageCopies } from "../../net/garageCopyContext.ts";
import { fittedSetting, rideFor, subscribeRide, type Ride } from "../../net/rideSetup.ts";
import { compactHydraulics, hydraulicPresetFor, roadHeightMM, sameRide, stanceFor, suspensionSettings, type SettingId } from "../../net/suspensionKits.ts";

// One active showroom. Preview changes never write to rideFor, vehicle configs or inventory.
type Preview = { vehicle: string; choice: SettingId | null; ride?: Ride; hop: number };
let current: Preview | null = null;
let pulse = 0;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((cb) => cb());
subscribeGarageCopies(changed => {
  if (current && changed(current.vehicle)) {
    current = null;
    notify();
  }
});
export function previewSuspension(vehicle: string, choice: SettingId | null, ride?: Ride) {
  const token = { vehicle, choice, ride, hop: 0 };
  current = token;
  notify();
  return () => {
    if (current === token) {
      current = null;
      notify();
    }
  };
}
export function hopSuspension(vehicle: string) {
  if (compactHydraulics(vehicle) || current?.vehicle !== vehicle || current.choice !== "level") return;
  current.hop = ++pulse;
  notify();
}
export function suspensionDirty(vehicle: string) {
  return current?.vehicle === vehicle && (current.choice !== fittedSetting(vehicle) ||
    (!current.choice && !!current.ride && !sameRide(current.ride, rideFor(vehicle))));
}
export function suspensionView(vehicle: string) {
  const draft = current?.vehicle === vehicle ? current : null;
  const setting = draft?.choice ? suspensionSettings[draft.choice] : null;
  const road = setting?.ride ?? draft?.ride ?? rideFor(vehicle);
  const id = draft ? draft.choice : fittedSetting(vehicle);
  const roadMM = roadHeightMM(vehicle, id, road);
  // Fitted hydraulics keep their resting pose in the garage. The scalar
  // driving height still feeds the leveled clearance and handling readouts.
  const hydraulic = hydraulicPresetFor(vehicle, id);
  const stance = id && (hydraulic || setting) ? stanceFor(vehicle, id)
    : { front: roadMM, rear: roadMM, lean: 0 };
  return { stance, road, roadMM, hop: draft?.hop ?? 0 };
}
export function observeSuspension(listener: () => void) {
  listeners.add(listener);
  const unsubscribe = subscribeRide(listener);
  return () => {
    listeners.delete(listener);
    unsubscribe();
  };
}
