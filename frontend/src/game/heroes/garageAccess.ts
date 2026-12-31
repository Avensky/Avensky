import type { SocialView } from "../../store/social/socialStore";
import { AMBULANCE_ID } from "../../vehicles/emergency/emergencyLenses.ts";
import { regionalGarageWorld } from "../social/openWorld.ts";
import type { VehicleEntry } from "../alpha/vehicleDirectory";

// Never treat skins, favorites, the currently previewed car or device presets as a title.
const awaitingCareer = ["brz"];
export function garageVehicles(state: { view: SocialView | null; registeredProfile: boolean }) {
  if (state.view?.full_garage === true || state.view?.permissions?.game_master === true) return undefined;
  return state.view?.profile.progression?.garage_vehicles ?? (state.registeredProfile ? awaitingCareer : undefined);
}

export function garageCatalog(entries: VehicleEntry[], vehicles?: readonly string[]) {
  if (!vehicles) return entries;
  const owned = new Set(vehicles);
  return entries.filter(item => owned.has(item.hero?.vehicle ?? item.id));
}


// No titles or saved garage membership are modified. This access applies
// only to the exact staging service entry and to the current admitted world.
export function emsTrainingAllowed(view?: SocialView | null) {
  return !!view?.profile.active_character_id && regionalGarageWorld(view)?.regional_ems_training === true;
}
export function garageServiceCatalog(entries: VehicleEntry[], vehicles: readonly string[], training: boolean) {
  const owned = new Set(vehicles);
  return entries.filter(entry => owned.has(entry.hero?.vehicle ?? entry.id) ||
    (training && entry.id === AMBULANCE_ID && entry.access === "trial"));
}
