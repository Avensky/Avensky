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
  const model=selection.craft?.id ?? HEROES.find(h=>h.id===selection.id)?.vehicle;
  if (!model || (titles && !titles.includes(model))) return null;
  if (selection.craft && (!deliveryModels.has(selection.craft.id) || selection.craft.id!==selection.id ||
      !view.worlds.some(w=>w.id===view.regional_world_id && w.id===view.main_world_id && w.regional_garage_fleet===true &&
      w.map==="binational_practice" && w.listed && !w.locked && w.mode==null))) return null;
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
  if(!profile) return false;
  const selection={id,craft,owner:profile.id,career:profile.active_character_id,main};
  if(!eligibleProjection(selection,social,main)) return false;
  useGarageProjection.setState({selection});
  return true;
}
