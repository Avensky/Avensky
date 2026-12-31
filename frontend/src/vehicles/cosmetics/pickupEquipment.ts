import type { Object3D } from "three";
import { centennialPatrolId, coloradoPatrolId } from "./pickupPatrol.ts";

// Persist only slot names. Mesh and group names always come from this list.
export type PickupProp = "steps" | "cargo" | "spots" | "rack" | "spare" | "winch";
type Fit = { slot:PickupProp; title:string; node:string };
const equipment = new Map<string, readonly Fit[]>([
  [coloradoPatrolId, [
    {slot:"spots", title:"Roof spots", node:"Colorado_Roof_Bar"},
    {slot:"cargo", title:"Bed gear", node:"Colorado_Bed_Kit"},
    {slot:"steps", title:"Side steps", node:"Colorado_Steps"},
  ]],
  [centennialPatrolId, [
    {slot:"rack", title:"Roof rack", node:"CEN_ExpeditionRack"},
    {slot:"spare", title:"Spare tire", node:"CEN_StowedSpare"},
    {slot:"winch", title:"Winch", node:"CEN_Winch"},
    {slot:"steps", title:"Side steps", node:"CEN_Steps"},
  ]],
]);
export function pickupEquipment(id:string) {
  return equipment.get(id) ?? [];
}

export function validRemovedProps(id:string|undefined, removed:unknown) {
  if (!id || !Array.isArray(removed) || removed.length===0) return false;
  const fits=pickupEquipment(id);
  if (removed.length>fits.length || new Set(removed).size!==removed.length) return false;
  return removed.every(slot=>fits.some(f=>f.slot===slot));
}

export function togglePickupProp(removed:readonly PickupProp[] = [], slot:PickupProp) {
  const next=new Set(removed);
  // Hiding the complete rack keeps the player's last choice of spare.
  if (slot==="spare" && next.has("rack")) {
    next.delete("rack");
    next.delete("spare");
  } else if (!next.delete(slot)) next.add(slot);
  return next.size ? [...next] : undefined;
}

export function hidePickupProps(root:Object3D, id:string, removed:readonly PickupProp[]) {
  const hidden:Object3D[]=[];
  for (const fit of pickupEquipment(id)) {
    if (!removed.includes(fit.slot)) continue;
    const node=root.getObjectByName(fit.node);
    if (!node?.visible) continue;
    node.visible=false;
    hidden.push(node);
  }
  return ()=>{ for (const node of hidden) node.visible=true; };
}
