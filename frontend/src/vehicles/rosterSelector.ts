import { createAe86Lighting, type Ae86Lighting } from "./tools/ae86Lighting.ts";
import type { PhysicsEntitySnapshot, PhysicsSnapshot, VehicleColliderShape } from "../store/session/networkStore";

export type RosterEntity = Pick<PhysicsEntitySnapshot, "id" | "vehicle_id" | "team" | "collider"> & { ae86Lights?: Ae86Lighting };
function sameShape(a?:VehicleColliderShape,b?:VehicleColliderShape) {
  return a===b || Boolean(a && b && a.nominal_wheel_center_y===b.nominal_wheel_center_y && a.wheel_count===b.wheel_count && a.wheel_radius===b.wheel_radius &&
    a.chassis_offset.every((n,i)=>n===b.chassis_offset[i]) &&
    a.chassis_half_extents.every((n,i)=>n===b.chassis_half_extents[i]));
}

/** Metadata is stable while poses, telemetry and combat stats stream in. */
export function createRosterSelector(hasAe86Lighting?: (id: RosterEntity["vehicle_id"]) => boolean) {
  let rows:RosterEntity[]=[];
  let previous: PhysicsSnapshot | null = null;
  return ({snapshot}:{snapshot:PhysicsSnapshot|null})=>{
    if (snapshot === previous) return rows;
    previous = snapshot;
    const entities=snapshot?.entities;
    if(!entities?.length){if(rows.length)rows=[];return rows;}
    if(entities.length===rows.length && entities.every((entity,i)=>{
      const row=rows[i];
      return entity.id===row.id && entity.vehicle_id===row.vehicle_id && entity.team===row.team && sameShape(entity.collider,row.collider);
    }))return rows;
    // A roster update can reorder or replace the lens batch. Retain only
    // surviving AE86 lights, including when switching detailed and distant rigs.
    const lights = hasAe86Lighting && new Map(rows.map(row => [row.id, row.ae86Lights]));
    rows=entities.map(({id,vehicle_id,team,collider})=>{
      const row: RosterEntity = {id,vehicle_id,team,collider};
      if (hasAe86Lighting?.(vehicle_id)) row.ae86Lights = lights?.get(id) ?? createAe86Lighting();
      return row;
    });
    return rows;
  };
}
