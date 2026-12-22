import { cargoFits, hasCargoFit, hasNitrousFit, bottleInstalled } from "../../vehicles/nitrousFits.ts";
import { useHeroLoadouts } from "../../vehicles/cosmetics/heroLoadouts.ts";
import { canonicalVehicleId } from "../../vehicles/vehicleIdentity.ts";
import { create } from "zustand";
import type { CabinLayout } from "../preview/cabinMount";

const key = (model: string) => "avensky-cabin-layout-v1:" + model;
function read(model: string): CabinLayout {
  try {
    const value = localStorage.getItem(key(model));
    if (hasCargoFit(model)) return value === "bottle" ? "bottle" : "empty";
    if (value === "bottle" || value === "pair" || value === "empty") return value;
  } catch { /* Storage may be unavailable. */ }
  return hasCargoFit(model) ? "empty" : "seat";
}

export const useCabinLayout = create<Record<string, CabinLayout>>(() => ({
  ...Object.fromEntries(Object.keys(cargoFits).map(id => [id, read(id)])),
  brz: read("brz"), mini: read("mini"),
}));

export function setCabinLayout(model: string, layout: CabinLayout) {
  if (!hasNitrousFit(model)) return;
  if (hasCargoFit(model) && layout !== "bottle") layout = "empty";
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

// Only the measured fleet trial accepts an attachment on a marina launch.
// Road heroes use the separate practice ride payload.
export function fleetBottleSelection(vehicle: string) {
  return vehicle === "stage-supra-1998" ? { nitrous_bottle: installedNitrous(vehicle) } : {};
}
