import { fittedSetting, rideFor, subscribeRide } from "../../net/rideSetup.ts";
import { hydraulicPresetFor, roadHeightMM, suspensionSettings, type SettingId } from "../../net/suspensionKits.ts";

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
export function previewSetting(vehicle: string) {
  return current?.vehicle === vehicle ? current.choice : fittedSetting(vehicle);
}
export function suspensionView(vehicle: string) {
  const draft = current?.vehicle === vehicle ? current : null;
  const setting = draft?.choice ? suspensionSettings[draft.choice] : null;
  const road = setting?.ride ?? rideFor(vehicle);
  const id = previewSetting(vehicle);
  const roadMM = roadHeightMM(vehicle, id, road);
  // Fitted hydraulics keep their resting pose in the garage. The scalar
  // driving height still feeds the leveled clearance and handling readouts.
  const hydraulic = hydraulicPresetFor(vehicle, id);
  const stance = hydraulic ? suspensionSettings[hydraulic].stance
    : setting?.stance ?? { front: roadMM, rear: roadMM, lean: 0 };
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
