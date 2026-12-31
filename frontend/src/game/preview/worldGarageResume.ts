/** Server-authoritative resume checkpoint for one persistent world.
 * The browser may display this location but MUST NOT use it as spawn authority. */
export type WorldResumeCheckpoint = {
  world_id:number;
  world_map:string;
  district_id:string;
  position:[number,number,number];
  yaw:number;
  garage_id:string | null;
  kind:"street"|"garage"|"parking"|"recovery";
  revision:number;
};
export type InstalledGarage = {
  id:string; district_id:string; label:string;
  status:"installed"; road_connection_id:string;
};
const identifier=/^[a-z0-9_-]{1,80}$/;
function point(value:unknown):value is [number,number,number] {
  return Array.isArray(value)&&value.length===3&&value.every(x=>typeof x==="number"&&Number.isFinite(x)&&Math.abs(x)<1000000);
}
export function validWorldResume(value:unknown): value is WorldResumeCheckpoint {
  if(!value||typeof value!=="object")return false;
  const v=value as Partial<WorldResumeCheckpoint>;
  return Number.isSafeInteger(v.world_id)&&v.world_id!>0&&
    typeof v.world_map==="string"&&identifier.test(v.world_map)&&
    typeof v.district_id==="string"&&identifier.test(v.district_id)&&
    point(v.position)&&typeof v.yaw==="number"&&Number.isFinite(v.yaw)&&
    (v.garage_id===null||(typeof v.garage_id==="string"&&identifier.test(v.garage_id)))&&
    ["street","garage","parking","recovery"].includes(v.kind??"")&&
    Number.isSafeInteger(v.revision)&&v.revision!>=0;
}
/** Display a checkpoint only for the currently authenticated server world;
 * never fall back to browser device storage or user-entered coordinates. */
export function confirmedResume(value:unknown, worldId:number|null|undefined, mapId:string|undefined) {
  return validWorldResume(value)&&value.world_id===worldId&&value.world_map===mapId?value:null;
}
export type VisitTestSite = {
  id:string; world_id:number; district_id:string;
  position:[number,number,number]; radius_m:number;
  installed:boolean; requires_world_visit:true;
};
export function canTestAtSite(site:VisitTestSite, player:{
  world_id:number; position:[number,number,number]; on_foot_or_parked:boolean;
}) {
  if(!site.installed||!site.requires_world_visit||site.world_id!==player.world_id||
      !point(site.position)||!point(player.position)||!Number.isFinite(site.radius_m)||
      site.radius_m<=0||!player.on_foot_or_parked)return false;
  return Math.hypot(...site.position.map((x,i)=>x-player.position[i]))<=site.radius_m;
}
