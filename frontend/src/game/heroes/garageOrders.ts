import prices from "../../../../avenlab-server/src/assets/garage-market.json" with {type:"json"};
import { requestSocial, socialConnectionGeneration } from "../../net/socialClient";
import type { Progression } from "../../store/alpha/alphaStore";
import { useSocialStore } from "../../store/social/socialStore";
import { useHeroLoadouts } from "../../vehicles/cosmetics/heroLoadouts";
import { garageVehicles } from "./garageAccess";

export const market: Readonly<Record<string,number>> = prices;
export const crystalPaints = [
  {id:"tideglass",name:"Tideglass",color:"#096D74"},
  {id:"nightfall",name:"Nightfall",color:"#342965"},
] as const;
type Collection = NonNullable<Progression["garage_collection"]>;
export type Order = {
  kind:"select"|"buy"|"tideglass"|"nightfall";
  vehicle:string;
  number:number;
  avb:number;
  veyrite:number;
  revision:number;
  cosmetics:number;
};
const dict = (v:unknown):v is Record<string,unknown> => v!==null && typeof v==="object" && !Array.isArray(v);
const amount = (v:unknown):v is number => typeof v==="number" && Number.isSafeInteger(v) && v>=0;
const list = (v:unknown):v is string[] => Array.isArray(v) && v.every(id=>typeof id==="string");
const lists = (v:unknown):v is Record<string,string[]> => dict(v) && Object.values(v).every(list);
export function validCollection(v:unknown):v is Collection {
  if(!dict(v) || !amount(v.veyrite) || !lists(v.finishes))return false;
  if (v.fitted !== undefined && (!dict(v.fitted) || !Object.values(v.fitted).every(id=>typeof id==="string")))return false;
  const {counts,active} = v;
  return dict(counts) && dict(active) && Object.values(counts).every(n=>amount(n)&&n>0)
    && Object.entries(active).every(([id,n])=>amount(n)&&n>0&&amount(counts[id])&&n<=counts[id]);
}
function career(owner:string,slot:string){
  const s=useSocialStore.getState();
  const profile=s.view?.profile;
  if(s.registeredProfile && profile?.id===owner && profile.active_character_id===slot && garageVehicles(s))
    return profile.progression;
}

// Keep the price and copy number the driver actually saw. A refreshed
// quote requires another confirmation, including after a reconnect.
export async function placeOrder(owner:string,slot:string,order:Order){
  const before=career(owner,slot);
  const old=before?.garage_collection;
  if(!old || !before || !amount(order.revision) || order.revision!==before.garage_revision ||
     !amount(order.cosmetics) || order.cosmetics!==before.cosmetics_revision)
    throw Error("Your garage changed. Review the order again.");
  const generation=socialConnectionGeneration();
  const receipt=await requestSocial("garage_order",{character_slot_id:slot,confirm:true,order});
  if(generation!==socialConnectionGeneration() || !career(owner,slot)) return false;
  const {garage_revision:revision,garage_collection:collection,garage_vehicles:titles,garage_suspension:kits,
    hero_loadouts:looks,cosmetics_revision:cosmetics,cash,order:echo}=receipt;
  const {kind,vehicle,number}=order;
  const added=kind==="buy" || kind==="nightfall";
  if(receipt.character_slot_id!==slot || !dict(echo) || !Object.entries(order).every(([k,v])=>echo[k]===v) ||
      revision!==order.revision+1 || !amount(cosmetics) || cosmetics<order.cosmetics ||
      !list(titles) || !titles.includes(vehicle) || !lists(kits) || !dict(looks) || !Object.values(looks).every(dict) ||
      !amount(cash) || !validCollection(collection) || collection.veyrite!==old.veyrite-order.veyrite ||
      (added && collection.counts[vehicle]!==number) ||
      (collection.active[vehicle]??1)!==(kind==="select"?number:old.active[vehicle]??1) ||
      ((kind==="tideglass" || kind==="nightfall") && !collection.finishes[vehicle]?.includes(kind)))
    throw Error("Could not verify the receipt. Refresh your garage.");
  useSocialStore.getState().acknowledgeProgression(owner,current=>{
    if((current.garage_revision??-1)>=revision || (current.cosmetics_revision??-1)>cosmetics)return current;
    return {...current, garage_revision:revision,garage_collection:collection,garage_vehicles:titles,
      garage_suspension:kits,hero_loadouts:looks as Progression["hero_loadouts"],cosmetics_revision:cosmetics,cash};
  });
  const after=career(owner,slot);
  if(!after || after.garage_revision!==revision)return false;
  useHeroLoadouts.getState().adopt(owner,after.default_hero,after.hero_loadouts);
  return true;
}
