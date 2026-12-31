import manifest from "../../../scripts/staging-crew-equipment.json" with { type: "json" };
import { crewPatrolId, patrolSelected, type PickupPatrol } from "./pickupPatrol.ts";

export const [crewEquipment] = manifest;
export const crewEquipmentUrl = crewEquipment.url;

export function needsCrewEquipment(id:string, parts?:PickupPatrol) {
  return id===crewPatrolId && !!parts &&
    (patrolSelected(parts,"guard",true) || patrolSelected(parts,"lightbar",true));
}
