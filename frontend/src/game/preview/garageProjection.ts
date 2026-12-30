import { vehicleSystems } from "../../vehicles/vehicleSystems";
import { regionalGarageWorld } from "../social/openWorld";
import { stagingRoadViewRequested } from "./garageBudget";
import { HEROES } from "../../store/alpha/alphaStore";
import { create } from "zustand";
import { useSocialStore } from "../../store/social/socialStore";
import { useHeroLoadouts } from "../../vehicles/cosmetics/heroLoadouts";
import type { StagingTestVehicle } from "../../vehicles/stagingTestVehicles";
import { garageVehicles } from "../heroes/garageAccess";
import { deliveryModels } from "../hub/longbed";

type Social = ReturnType<typeof useSocialStore.getState>;
export type BaySelection = { owner: string; career?: string | null; main: string; id: string; craft?: StagingTestVehicle };

// One temporary bay per active driver. This never writes a title, favorite, or default car.
export const useGarageProjection = create<{selection:BaySelection|null}>(()=>({selection:null}));

export function eligibleProjection(selection:BaySelection|null, social:Social, main:string) {
  const view=social.view;
  if (!selection || !view || view.profile.id!==selection.owner ||
      view.profile.active_character_id!==selection.career || main!==selection.main) return null;
  const titles=garageVehicles(social);
  if (selection.craft) {
    if (selection.id !== selection.craft.id || !deliveryModels.has(selection.id) ||
        !regionalGarageWorld(view) || (titles && !titles.includes(selection.id))) return null;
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
  const selection={id,craft,owner:profile.id,career:profile.active_character_id,main};
  if(!eligibleProjection(selection,social,main)) return false;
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
