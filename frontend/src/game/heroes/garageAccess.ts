import type { SocialView } from "../../store/social/socialStore";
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
