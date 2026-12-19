import { fittedSetting, rideFor, subscribeRide } from "../../net/rideSetup.ts";
import { roadStance, suspensionSettings, type SettingId } from "../../net/suspensionKits.ts";

// One active showroom. Preview changes never write to rideFor, vehicle configs or inventory.
type Preview = { vehicle: string; choice: SettingId | null; hop: number };
let current: Preview | null = null;
let pulse = 0;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((cb) => cb());
export function previewSuspension(vehicle: string, choice: SettingId | null) {
  const token = { vehicle, choice, hop: 0 };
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
  if (
    current?.vehicle !== vehicle ||
    !current.choice ||
    suspensionSettings[current.choice].kit !== "hydraulic"
  )
    return;
  current.hop = ++pulse;
  notify();
}
export function suspensionDirty(vehicle: string) {
  return current?.vehicle === vehicle && current.choice !== fittedSetting(vehicle);
}
export function suspensionView(vehicle: string) {
  const draft = current?.vehicle === vehicle ? current : null;
  const setting = draft?.choice ? suspensionSettings[draft.choice] : null;
  const road = setting?.ride ?? rideFor(vehicle);
  return { stance: setting?.stance ?? roadStance(road.height), road, hop: draft?.hop ?? 0 };
}
export function observeSuspension(listener: () => void) {
  listeners.add(listener);
  const unsubscribe = subscribeRide(listener);
  return () => {
    listeners.delete(listener);
    unsubscribe();
  };
}
