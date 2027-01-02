import { supportsHeroSetup } from "../../net/suspensionKits";
import type { GarageSelection } from "../../store/menus/types";
import { useUIStore } from "../../store/menus/uiStore";
import { useSocialStore, type SocialView } from "../../store/social/socialStore";
import { useHeroLoadouts } from "../../vehicles/cosmetics/heroLoadouts";
import { MAIN_MENU_ITEMS } from "../menus/menuItems";
import { currentOpenWorld, physicalGarage } from "../social/openWorld";
import { stagingRoadViewRequested } from "./garageBudget";
import { useGarageParking } from "./garageParkingStore";
import { garageParkingVehicle } from "./garageParkingVehicle";

// The general garage may offer a BRZ loaner. An explicit vehicle selection
// must be able to leave as that exact model on the installed map.
export function canDriveGarageHero(id: string | null | undefined, view: SocialView | null | undefined) {
  if (!id || !view?.profile || !view.worlds) return false;
  const vehicle = garageParkingVehicle(id);
  if (vehicle.loaner) return false;
  const world = currentOpenWorld(view);
  if (!world) return false;
  if (view.regional_world_id != null)
    return world.id === view.main_world_id && world.id === view.regional_world_id && !!vehicle.model && supportsHeroSetup(vehicle.model);
  return !stagingRoadViewRequested();
}

/** Called after workshop saves flush. The normal Enter World flow owns the
 * boarding animation, cancellation, admission, spawn and failure notices. */
export function driveGarageHero(id: string, fleet = false) {
  const ui = useUIStore.getState();
  const parking = useGarageParking.getState();
  if (ui.screen !== "heroes" || ui.overlay || ui.isModeLoading || ui.mainWorldJoining ||
      parking.driving || parking.joining || parking.departurePhase || parking.committingDeparture) return;
  const { view } = useSocialStore.getState();
  if (!view?.profile || view.profile.id !== useHeroLoadouts.getState().ownerId ||
      (fleet ? !physicalGarage(view) : !canDriveGarageHero(id, view)))
    throw Error("This vehicle cannot drive out in the current world.");
  enterGarageWorld(fleet ? { garageFleet: id } : { garageHero: id });
}

export function enterGarageWorld(selection: GarageSelection) {
  const ui = useUIStore.getState();
  ui.setScreen("main");
  ui.setActiveMenuIndex(MAIN_MENU_ITEMS.findIndex(item => item.id === "enter_world"));
  ui.activateActiveMenuSelection(selection);
}
