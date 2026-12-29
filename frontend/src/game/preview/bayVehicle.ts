import type { Group } from "three";
import type { VehicleModelId } from "../../vehicles/tools/vehicleModelPaths";
import { prepareGarageParkedVehicle } from "./prepareGarageParkedVehicle";

type Bay = {
  model: VehicleModelId;
  source: Group;
  vehicle: ReturnType<typeof prepareGarageParkedVehicle>;
  users: number;
  timer?: ReturnType<typeof setTimeout>;
};

// A single prepared bay car can cross the UI handoff. The workshop still
// creates its separate editable rig on demand. Never dispose the GLTF cache.
let bay: Bay | undefined;
export function hasBayVehicle(model: VehicleModelId) {
  return bay?.model === model;
}
function retire(entry: Bay) {
  if (entry.timer !== undefined) clearTimeout(entry.timer);
  if (bay === entry) bay = undefined;
  if (!entry.users) entry.vehicle.dispose();
}

export function acquireBayVehicle(source: Group, model: VehicleModelId) {
  if (bay && (bay.source !== source || bay.model !== model)) retire(bay);
  const entry: Bay = bay ??= { source, model, vehicle: prepareGarageParkedVehicle(source, model), users: 0 };
  if (entry.timer !== undefined) clearTimeout(entry.timer);
  entry.users++;
  let released = false;
  return { ...entry.vehicle, dispose() {
    if (released) return;
    released = true;
    if (--entry.users) return;
    if (bay !== entry) retire(entry);
    else {
      entry.timer = setTimeout(() => retire(entry), 12000);
      // Do not keep a headless renderer alive for the idle grace period.
      (entry.timer as unknown as { unref?: () => void }).unref?.();
    }
  } };
}
