import catalog from "../../../../avenlab-server/src/assets/garage-builds.json" with {type:"json"};
import { requestSocial, socialConnectionGeneration } from "../../net/socialClient";
import { useSocialStore } from "../../store/social/socialStore";
import { bajaDetail } from "../../vehicles/tacomaBaja";
import { validCollection } from "./garageOrders";
import { fleetFamilyId, isTacomaConversion, tacomaBase, tacomaTrophy } from "../../vehicles/fleetFamilies";
import type { VehicleEntry } from "../alpha/vehicleDirectory";
import { garageVehicles } from "./garageAccess";
import { entries, hasFleetTrial, vehicleEntry } from "./workshopCatalog";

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

// A normalized fallback is useful for browsing, but it doesn't include
// the No. 27 long-travel suspension. Match the existing drive-out gate.
export function installedConversion(id: string) {
  if (!isTacomaConversion(id) || !hasFleetTrial(id)) return;
  const craft = vehicleEntry(id)?.craft;
  if (craft && (id !== tacomaTrophy || bajaDetail(craft))) return craft;
}

export async function claimGarageBuild(owner: string, slot: string, vehicle: string, copy?: number) {
  const state = useSocialStore.getState();
  const profile = state.view?.profile;
  const revision = profile?.progression?.garage_revision;
  const inventory = garageVehicles(state);
  const offer = buildOffers(inventory).find(o=>o.item.id===vehicle);
  const equip = copy !== undefined;
  const base = equip ? tacomaBase : offer?.base;
  const before = profile?.progression?.garage_collection;
  if (equip && (!before || !Number.isSafeInteger(copy) || copy < 1 ||
      (before.active[tacomaBase] ?? 1) !== copy || !inventory?.includes(tacomaBase) ||
      (!inventory.includes(vehicle) && offer?.base !== tacomaBase) ||
      !installedConversion(tacomaBase) || !installedConversion(vehicle)))
    throw Error("Choose an available build for the current Tacoma.");
  if (!state.registeredProfile || !slot || profile?.id !== owner || profile.active_character_id !== slot ||
      !base || typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 0)
    throw Error("Refresh your garage and choose the build again.");
  if (equip && (before?.fitted?.[tacomaBase] ?? tacomaBase) === vehicle && inventory?.includes(vehicle)) return true;
  const generation = socialConnectionGeneration();
  const receipt = await requestSocial("garage_build_claim", {
    base, vehicle, character_slot_id:slot, garage_revision:revision, confirm:true,
    ...(equip && { equip:true, garage_copy:copy }),
  });
  const current = useSocialStore.getState();
  if (socialConnectionGeneration() !== generation || current.view?.profile.id !== owner ||
      current.view.profile.active_character_id !== slot || !current.registeredProfile || !garageVehicles(current)) return false;
  const {garage_vehicles:titles, garage_revision:next, garage_suspension:kits} = receipt;
  if (receipt.character_slot_id !== slot || receipt.vehicle !== vehicle || receipt.base !== base ||
      receipt.charged !== 0 || typeof next !== "number" || !Number.isSafeInteger(next) || next <= revision ||
      !Array.isArray(titles) || !titles.every(id=>typeof id === "string") ||
      !titles.includes(vehicle) || !titles.includes(base) ||
      !kits || typeof kits !== "object" || Array.isArray(kits) ||
      !Object.values(kits).every(row=>Array.isArray(row) && row.every(id=>typeof id === "string")))
    throw Error("Could not verify the build. Refresh your garage.");
  const collection = receipt.garage_collection;
  if (equip && (receipt.garage_copy !== copy || !validCollection(collection) ||
      (collection.active[tacomaBase] ?? 1) !== copy ||
      (collection.fitted?.[tacomaBase] ?? tacomaBase) !== vehicle ||
      (collection.counts[tacomaBase] ?? 1) !== (before?.counts[tacomaBase] ?? 1) ||
      next !== revision+1))
    throw Error("Could not verify the fitted truck. Refresh your garage.");
  // A late receipt must not undo a later garage edit or replace the wallet.
  current.acknowledgeProgression(owner, career => (career.garage_revision ?? -1) >= next ? career : {
    ...career, ...(equip && validCollection(collection) && { garage_collection:collection }),
    garage_revision:next, garage_vehicles:titles, garage_suspension:kits as Record<string,string[]>,
  });
  const after = useSocialStore.getState();
  const garage = after.view?.profile.progression?.garage_collection;
  return !!garageVehicles(after)?.includes(vehicle) && (!equip ||
    ((garage?.active[tacomaBase] ?? 1) === copy && (garage?.fitted?.[tacomaBase] ?? tacomaBase) === vehicle));
}
