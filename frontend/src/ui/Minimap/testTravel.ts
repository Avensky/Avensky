import type { HubActor } from "../../game/hub/hubStore";
import { deliveryModels } from "../../game/hub/longbed.ts";
import workFleet from "../../../../avenlab-server/src/assets/regional-work-fleet.json" with { type: "json" };
import type { MotionState } from "../../store/session/networkViews";
import type { SocialView } from "../../store/social/socialStore";
import type { DevelopmentPoint } from "./cityChart";

export type TravelAccess = {
  world: number;
  profile: string;
  fleet: boolean;
  foot?: boolean;
  sites: DevelopmentPoint[];
};

export type TravelSession = { access: TravelAccess; player: string; vehicle: string; walking: boolean };

// The supplied markers have already passed the installedTeleports release,
// origin and geometry checks. Append optional points separately so the
// original eleven numbers and the fleet start stay in the same order.
export function testTravelAccess(mode: string, receipt: Record<string, unknown>, sites: DevelopmentPoint[]): TravelAccess | undefined {
  const native = receipt.native as Record<string,unknown> | undefined;
  const world = receipt.world_id;
  if (mode !== "staging" || !sites.length || !native || typeof world !== "number" ||
      receipt.main_world_id !== world || typeof receipt.profile_id !== "string" || !receipt.profile_id) return;
  const fleet = native.palm_fleet_teleport === 1;
  const launch = native.palm_launch as Partial<DevelopmentPoint> | undefined;
  if (fleet && launch?.id === "palm-launch" && typeof launch.label === "string" &&
      launch.label.trim() && launch.label.length <= 72 && typeof launch.x === "number" &&
      typeof launch.z === "number" && Math.abs(launch.x - 6400) <= 1 && Math.abs(launch.z - 14650.86) <= 1) {
    const {id,label,x,z} = launch;
    sites = [...sites, {id,label,x,z}];
  }
  const station = native.palm_station_point as Partial<DevelopmentPoint> | undefined;
  // installedTeleports admits the street release only with both approaches.
  if (native.palm_streets === 1 && native.palm_station === 1 && station?.id === "palm-station" &&
      station.label === "Palm Station · Garden court" && typeof station.x === "number" &&
      typeof station.z === "number" && Math.hypot(station.x - 7454.5, station.z - 14639.6) <= 1) {
    const {id,label,x,z} = station;
    sites = [...sites, {id,label,x,z}];
  }
  // Optional paired approach markers. Reject a partial or stale survey
  // without removing working Palm destinations on an older installation.
  const pair = native.palm_bend_points;
  const expected = [
    {id:"i5-bend-south",label:"I-5 S · Toward Coronado Ave",x:7097.675,z:14844},
    {id:"i5-bend-north",label:"I-5 N · Toward Palm Ave",x:7420.39,z:15325.924},
  ];
  if (native.palm_exit4===1 && native.palm_north===1 && Array.isArray(pair) && pair.length===2 &&
      expected.every(({id,label,x,z},i)=>{
        const p=pair[i];
        return p?.id===id && p.label===label && Number.isFinite(p.x) && Number.isFinite(p.z) &&
          Math.hypot(p.x-x,p.z-z)<.02 && !sites.some(s=>s.id===id);
      })) sites=[...sites,...expected];
  return {world, profile:receipt.profile_id, fleet, ...(native.palm_foot_teleport === 1 ? {foot:true} : {}), sites};
}

// Do not infer solo from an empty friends list, stale social state or
// the absence of nearby traffic. Check both membership and live bodies.
export function soloTravelMember(access: TravelAccess | undefined, social: {view: SocialView | null; stagingSignIn: boolean}) {
  const { view } = social;
  if (!access || !social.stagingSignIn || !view || view.profile.id !== access.profile ||
      view.current_world_id !== access.world || view.regional_world_id !== access.world ||
      view.main_world_id !== access.world) return;
  const room = view.worlds.find(w => w.id === access.world);
  if (!room?.active || room.map !== "binational_practice" || room.mode != null ||
      room.players !== 1 || room.members.length !== 1 || room.members[0].profile_id !== access.profile) return;
  return room.members[0].player_id;
}

export function soloTravelVehicle(access: TravelAccess | undefined, player: string | undefined, net: MotionState) {
  if (!access || !player || !net.connected || net.room_id !== access.world || net.playerId !== player ||
      net.snapshot?.match_state || net.snapshot?.entities.length !== 1) return;
  const car = net.snapshot.entities[0];
  if (car.id !== player || car.room_id !== access.world || car.health?.defeated || car.trailer || car.trailer_owner) return;
  const id = car.vehicle_id;
  if (id === "brz" || (access.fleet && id && (id === "review-tacoma-baja" || workFleet.includes(id)))) return id;
}

export function footTravelReady(actor: HubActor | undefined) {
  return !!actor && !actor.bench && actor.grounded && Math.abs(actor.speed)<=.2 && !actor.dead && !actor.transition &&
    !actor.climbing && !actor.swimming && !actor.vaulting && !actor.parkour && !actor.taxi && !actor.delivery;
}

export function travelMode(access:TravelAccess|undefined, vehicle:string|undefined, actor:HubActor|undefined) {
  if (!access || !vehicle || actor?.bench) return;
  if (!actor) return "driving";
  if (access.foot && deliveryModels.has(vehicle) && !actor.delivery && !actor.transition && !actor.dead && !actor.taxi)
    return "walking";
}

// Fit what the server actually installed, reserving the left side for
// the selector. Choosing a point never moves the vehicle.
export function travelOverview(sites: DevelopmentPoint[], aspect: number) {
  const xs = sites.map(p=>p.x), zs = sites.map(p=>p.z);
  const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...zs), bottom = Math.max(...zs);
  const range = Math.max(180, (right-left)/(.42*Math.max(1,aspect)), (bottom-top)*Math.min(1,aspect)/.74);
  return {x:(left+right)/2-range*Math.max(1,aspect)*.225, z:(top+bottom)/2, range};
}

// Keep each visible point anchored to the exact road position. Shift only
// the numbered button. The picker still lists every stop on small screens.
export function travelPins(sites: DevelopmentPoint[], selected: string, width: number, height: number,
    centerX: number, centerZ: number, unit: number) {
  const controls = Math.min(width*.47,246)+16;
  const pins: {site: DevelopmentPoint; n: number; x: number; y: number; dx: number; dy: number}[] = [];
  const order = sites.map((site, index)=>({site,n:index+1}))
    .sort((a,b)=>Number(b.site.id===selected)-Number(a.site.id===selected));
  for (const {site,n} of order) {
    const x = width/2+(site.x-centerX)/unit;
    const y = height/2+(site.z-centerZ)/unit;
    if (x<0 || y<0 || x>width || y>height) continue;
    const offset = [[-28,0],[28,0],[0,-40],[0,40],[-52,-42],[52,-42],[-52,42],[52,42]].find(([dx,dy])=>
      x+dx>=controls+22 && x+dx<=width-22 && y+dy>=22 && y+dy<=height-22 &&
      pins.every(p=>Math.hypot(p.x+p.dx-x-dx,p.y+p.dy-y-dy)>=46));
    if (offset) pins.push({site,n,x,y,dx:offset[0],dy:offset[1]});
  }
  return pins.sort((a,b)=>a.n-b.n);
}
