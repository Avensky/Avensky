import { requestSocial, socialConnectionGeneration } from "../../net/socialClient";
import type { kits, SettingId } from "../../net/suspensionKits";
import { useSocialStore } from "../../store/social/socialStore";
import { garageVehicles } from "./garageAccess";

type State = ReturnType<typeof useSocialStore.getState>;
type Package = (typeof kits)[number];

export function suspensionQuote(state: State, vehicle: string, kit: Package, setting: SettingId) {
  const profile = state.view?.profile;
  const career = profile?.progression;
  if (!state.registeredProfile || !profile?.active_character_id || !career || !garageVehicles(state)?.includes(vehicle)
    || typeof career.cash !== "number" || !Number.isSafeInteger(career.cash)
    || typeof career.garage_revision !== "number" || !Number.isSafeInteger(career.garage_revision)) return null;
  const request = {
    character_slot_id: profile.active_character_id, vehicle, kit: kit.id, price: kit.price,
    garage_revision: career.garage_revision, confirm: true,
  };
  const key = JSON.stringify([profile.id, setting, request, career.cash, socialConnectionGeneration()]);
  return { request, key, owner:profile.id, balance:career.cash };
}

export async function buySuspension(vehicle: string, kit: Package, setting: SettingId, approval: string) {
  const current = () => useSocialStore.getState();
  const quote = suspensionQuote(current(), vehicle, kit, setting);
  if (!quote || quote.key !== approval || quote.balance < kit.price) throw Error("Review the current price and balance.");
  const { request, owner } = quote;
  const generation = socialConnectionGeneration();
  const receipt = await requestSocial("garage_suspension_buy", request);
  const profile = current().view?.profile;
  if (generation !== socialConnectionGeneration() || profile?.id !== owner ||
      profile.active_character_id !== request.character_slot_id) return false;
  const { cash, garage_revision: revision, garage_suspension: inventory } = receipt;
  if (receipt.character_slot_id !== request.character_slot_id || receipt.vehicle !== vehicle || receipt.kit !== kit.id ||
      (receipt.charged !== 0 && receipt.charged !== kit.price) ||
      typeof cash !== "number" || !Number.isSafeInteger(cash) || cash < 0 ||
      typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < request.garage_revision ||
      (revision === request.garage_revision && receipt.charged !== 0) ||
      !inventory || typeof inventory !== "object" || !Object.hasOwn(inventory, vehicle) ||
      !Object.values(inventory).every(ids => Array.isArray(ids) && ids.every(id => typeof id === "string")) ||
      !(inventory as Record<string,string[]>)[vehicle].includes(kit.id))
    throw Error("Could not verify this purchase. Check your garage before retrying.");
  current().acknowledgeProgression(owner, career =>
    (career.garage_revision ?? -1) >= revision ? career : {
      ...career, cash, garage_revision:revision, garage_suspension:inventory as Record<string,string[]>,
    });
  return true;
}
