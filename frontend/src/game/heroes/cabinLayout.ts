import { garageCopyKey, readGarageValue, subscribeGarageCopies } from "../../net/garageCopyContext.ts";
import { bottleRequest, slots } from "../../vehicles/nitrousInventory.ts";
import { cargoFits, hasCargoFit, hasNitrousFit, bottleInstalled } from "../../vehicles/nitrousFits.ts";
import { useHeroLoadouts } from "../../vehicles/cosmetics/heroLoadouts.ts";
import { canonicalVehicleId } from "../../vehicles/vehicleIdentity.ts";
import { create } from "zustand";
import type { CabinLayout } from "../preview/cabinMount";

const key = (model: string) => garageCopyKey(model, "avensky-cabin-layout-v1:" + model);
function read(model: string): CabinLayout {
  try {
    const value = readGarageValue(key(model));
    if (hasCargoFit(model)) return value === "bottle" ? "bottle" : "empty";
    if (value === "bottle" || value === "pair" || value === "empty") return value;
  } catch { /* Storage may be unavailable. */ }
  return hasCargoFit(model) ? "empty" : "seat";
}

export const useCabinLayout = create<Record<string, CabinLayout>>(() => ({
  ...Object.fromEntries(Object.keys(cargoFits).map(id => [id, read(id)])),
  brz: read("brz"), mini: read("mini"),
}));

const layouts = new Map<string, CabinLayout>();
subscribeGarageCopies(changed => {
  const ids = Object.keys(useCabinLayout.getState()).filter(changed);
  if (ids.length) useCabinLayout.setState(Object.fromEntries(
    ids.map(id => [id, layouts.get(key(id)) ?? read(id)]),
  ));
});

export function setCabinLayout(model: string, layout: CabinLayout) {
  if (!hasNitrousFit(model)) return;
  if (hasCargoFit(model) && layout !== "bottle") layout = "empty";
  layouts.set(key(model), layout);
  useCabinLayout.setState({ [model]: layout });
  try { localStorage.setItem(key(model), layout); } catch { /* Session only. */ }
}

export function installedNitrous(vehicle: string) {
  const model = canonicalVehicleId(vehicle);
  return bottleInstalled(model, useCabinLayout.getState()[model], useHeroLoadouts.getState().loadouts[model]?.trunkProp);
}

export function useInstalledNitrous(vehicle: string) {
  const model = canonicalVehicleId(vehicle);
  const layout = useCabinLayout(state => state[model]);
  const trunk = useHeroLoadouts(state => state.loadouts[model]?.trunkProp);
  return bottleInstalled(model, layout, trunk);
}

export function nitrousRequest(vehicle: string) {
  const id = canonicalVehicleId(vehicle);
  return bottleRequest(id, slots(id, useCabinLayout.getState()[id], useHeroLoadouts.getState().loadouts[id]?.trunkProp));
}
export function fleetBottleSelection(vehicle: string) {
  return vehicle.startsWith("stage-") && hasCargoFit(vehicle) ? nitrousRequest(vehicle) : {};
}
