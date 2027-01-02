import { removeCentennialSpare } from "../tools/centennialSpare.ts";
import type { Object3D } from "three";
import { centennialPatrolId, coloradoPatrolId, pickupPatrol } from "./pickupPatrol.ts";

// Persist only slot names. Mesh and group names always come from this list.
export type PickupProp = "guard" | "bedBar" | "steps" | "cargo" | "spots" | "rack" | "spare" | "winch";
type Fit = { slot:PickupProp; title:string; node:string };
const equipment = new Map<string, readonly Fit[]>([
  ["review-lightbody-85", [
    {slot:"guard", title:"Front guard", node:"LB85_Guard"},
    {slot:"bedBar", title:"Bed bar + lights", node:"LB85_Bed_Bar"},
    {slot:"steps", title:"Side steps", node:"LB85_Steps"},
  ]],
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

// Civilian equipment uses the same per-copy finish editor as patrol kits.
export function hasPickupEditor(id:string) {
  return equipment.has(id) || !!pickupPatrol(id);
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
  if (id === centennialPatrolId && removed.includes("spare") && !removed.includes("rack")) {
    const restoreSpare = removeCentennialSpare(root);
    if (restoreSpare) {
      const restoreOthers = hideNodes(root, id, removed.filter(slot => slot !== "spare"));
      return () => { restoreOthers(); restoreSpare(); };
    }
  }
  return hideNodes(root, id, removed);
}

function hideNodes(root:Object3D, id:string, removed:readonly PickupProp[]) {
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

// The rack and its spare sit on the camper. Keep their independent saved
// choices intact while the entire assembly is off this particular copy.
export function removeCentennialCamper(root: Object3D) {
  const camper = root.getObjectByName("CEN_Camper");
  if (!camper) return;
  const visible = camper.visible;
  const restoreRack = hidePickupProps(root, centennialPatrolId, ["rack"]);
  camper.visible = false;
  return () => {
    camper.visible = visible;
    restoreRack();
  };
}
