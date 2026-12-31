import catalog from "../../../../avenlab-server/src/assets/garage-builds.json" with {type:"json"};
import { requestSocial, socialConnectionGeneration } from "../../net/socialClient";
import { useSocialStore } from "../../store/social/socialStore";
import { fleetFamilyId } from "../../vehicles/fleetFamilies";
import type { VehicleEntry } from "../alpha/vehicleDirectory";
import { garageVehicles } from "./garageAccess";
import { entries, hasFleetTrial } from "./workshopCatalog";

export type BuildOffer = { base: string; item: VehicleEntry };
const bases = new Map(Object.entries(catalog).flatMap(([base,ids]) => ids.map(id => [id,base] as const)));

// Offers belong only in the options menu. Keep inventory, favorites,
// paint donors and the vehicle selector limited to confirmed titles.
export function buildOffers(titles?: readonly string[]): BuildOffer[] {
  if (!titles) return [];
  const owned = new Set(titles);
  const installed = new Set(entries.filter(item => item.access !== "preview").map(item => item.hero?.vehicle ?? item.id));
  return entries.flatMap(item=>{
    const base = bases.get(item.id);
    if (!base || !owned.has(base) || !installed.has(base) || owned.has(item.id)
        || item.access !== "trial" || !hasFleetTrial(item.id) || fleetFamilyId(item.id) !== fleetFamilyId(base)) return [];
    return [{base,item}];
  });
}

export async function claimGarageBuild(owner: string, slot: string, vehicle: string) {
  const state = useSocialStore.getState();
  const profile = state.view?.profile;
  const revision = profile?.progression?.garage_revision;
  const offer = buildOffers(garageVehicles(state)).find(o=>o.item.id===vehicle);
  if (!state.registeredProfile || !slot || profile?.id !== owner || profile.active_character_id !== slot ||
      !offer || typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 0)
    throw Error("Refresh your garage and choose the build again.");
  const generation = socialConnectionGeneration();
  const receipt = await requestSocial("garage_build_claim", {
    base:offer.base, vehicle, character_slot_id:slot, garage_revision:revision, confirm:true,
  });
  const current = useSocialStore.getState();
  if (socialConnectionGeneration() !== generation || current.view?.profile.id !== owner ||
      current.view.profile.active_character_id !== slot || !current.registeredProfile || !garageVehicles(current)) return false;
  const {garage_vehicles:titles, garage_revision:next, garage_suspension:kits} = receipt;
  if (receipt.character_slot_id !== slot || receipt.vehicle !== vehicle || receipt.base !== offer.base ||
      receipt.charged !== 0 || typeof next !== "number" || !Number.isSafeInteger(next) || next <= revision ||
      !Array.isArray(titles) || !titles.every(id=>typeof id === "string") ||
      !titles.includes(vehicle) || !titles.includes(offer.base) ||
      !kits || typeof kits !== "object" || Array.isArray(kits) ||
      !Object.values(kits).every(row=>Array.isArray(row) && row.every(id=>typeof id === "string")))
    throw Error("Could not verify the build. Refresh your garage.");
  // A late receipt must not undo a later garage edit or replace the wallet.
  current.acknowledgeProgression(owner, career => (career.garage_revision ?? -1) >= next ? career : {
    ...career, garage_revision:next, garage_vehicles:titles, garage_suspension:kits as Record<string,string[]>,
  });
  return !!garageVehicles(useSocialStore.getState())?.includes(vehicle);
}
