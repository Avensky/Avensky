import { vehicleSystems } from "../../vehicles/vehicleSystems";
import { regionalGarageWorld } from "../social/openWorld";
import { stagingRoadViewRequested } from "./garageBudget";
import { HEROES } from "../../store/alpha/alphaStore";
import { create } from "zustand";
import { useSocialStore } from "../../store/social/socialStore";
import { useHeroLoadouts } from "../../vehicles/cosmetics/heroLoadouts";
import type { StagingTestVehicle } from "../../vehicles/stagingTestVehicles";
import { fittedTacoma, garageVehicles } from "../heroes/garageAccess";
import { isTacomaConversion, tacomaBase } from "../../vehicles/fleetFamilies";
import { deliveryModels } from "../hub/longbed";

type Social = ReturnType<typeof useSocialStore.getState>;
export type BaySelection = {
  owner: string; career?: string | null; main: string; id: string; craft?: StagingTestVehicle;
  tacomaCopy?: number;
  fleetCopy?: number;
};

// One temporary bay per active driver. This never writes a title, favorite, or default car.
export const useGarageProjection = create<{selection:BaySelection|null}>(()=>({selection:null}));

// Parking and departure compare the projection by identity. An unrelated social
// update must not recenter a manually parked truck or cancel boarding. Keep only
// the last resolved copy per explicit placement, including a return to stock.
const resolvedTrucks = new WeakMap<BaySelection,BaySelection>();

export function eligibleProjection(selection:BaySelection|null, social:Social, main:string) {
  const view=social.view;
  if (!selection || !view || view.profile.id!==selection.owner ||
      view.profile.active_character_id!==selection.career || main!==selection.main) return null;
  const titles=garageVehicles(social);
  if (selection.craft) {
    if (selection.id !== selection.craft.id || !deliveryModels.has(selection.id) ||
        !regionalGarageWorld(view)) return null;
    const conversion = selection.tacomaCopy !== undefined;
    if (!titles) return conversion ? null : selection;
    // A standalone truck can have its own numbered copies. If the career
    // acquires the Tacoma base, require a fresh placement from its fitted rig.
    if (conversion) {
      if (!isTacomaConversion(selection.id)) return null;
    } else if (!titles.includes(selection.id) ||
        (isTacomaConversion(selection.id) && titles.includes(tacomaBase))) return null;
    const garage = view.profile.progression?.garage_collection;
    const craft = conversion ? fittedTacoma(garage,titles) : selection.craft;
    if (!craft || !deliveryModels.has(craft.id)) return null;
    const field = conversion ? "tacomaCopy" : "fleetCopy";
    const copy = garage?.active[conversion ? tacomaBase : selection.id] ?? 1;
    const last = resolvedTrucks.get(selection) ?? selection;
    if (last.craft === craft && (last[field] ?? 1) === copy) return last;
    const next = {...selection,id:craft.id,craft,[field]:copy};
    resolvedTrucks.set(selection,next);
    return next;
  } else {
    const hero = HEROES.find(h => h.id === selection.id);
    if (!hero || vehicleSystems(hero.vehicle) !== "road" || (titles && !titles.includes(hero.vehicle))) return null;
  }
  return selection;
}
export function projectedVehicle() {
  return eligibleProjection(useGarageProjection.getState().selection,useSocialStore.getState(),useHeroLoadouts.getState().defaultHero);
}
export function useProjectedVehicle() {
  const selection=useGarageProjection(s=>s.selection);
  const main=useHeroLoadouts(s=>s.defaultHero);
  return useSocialStore(s=>eligibleProjection(selection,s,main));
}
export function placeInBay(id:string,craft?:StagingTestVehicle) {
  const social=useSocialStore.getState();
  const profile=social.view?.profile;
  const main=useHeroLoadouts.getState().defaultHero;
  if (!profile || stagingRoadViewRequested()) return false;
  const selection:BaySelection={id,craft,owner:profile.id,career:profile.active_character_id,main};
  if (craft && isTacomaConversion(id) && garageVehicles(social)?.includes(tacomaBase))
    selection.tacomaCopy = profile.progression?.garage_collection?.active[tacomaBase] ?? 1;
  // Reject an out-of-date click instead of placing a different rig.
  if (eligibleProjection(selection,social,main)?.id !== id) return false;
  useGarageProjection.setState({selection});
  return true;
}

// Explicit boarding overrides a projection. A fleet pickup has its own model
// identity and dimensions. Only the default/overhead path offers a BRZ loaner.
export function resolveGarageVehicle(main: string, selection: BaySelection | null, departure?: string | null,
  overhead = stagingRoadViewRequested()) {
  const projection = !departure && !overhead ? selection : null;
  const craft = projection?.craft;
  if (craft) return {
    heroId: craft.id, key: craft.id, name: craft.label, model: undefined, craft, projection, loaner: false,
  };
  const id = departure ?? projection?.id ?? main;
  const saved = HEROES.find(h => h.id === id);
  const hero = !overhead && saved && vehicleSystems(saved.vehicle) === "road"
    ? saved : HEROES.find(h => h.id === "brz")!;
  return { heroId: hero.id, key: hero.vehicle, name: hero.name, model: hero.vehicle,
    craft: undefined, projection, loaner: hero !== saved };
}

export function currentGarageVehicle(departure?: string) {
  return resolveGarageVehicle(useHeroLoadouts.getState().defaultHero, projectedVehicle(), departure);
}
