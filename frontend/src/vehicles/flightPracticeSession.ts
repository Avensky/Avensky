import { create } from "zustand";
import type { PhysicsEntitySnapshot, PhysicsSnapshot } from "../store/session/networkStore";
import type { MapSnapshot } from "../store/world/worldStore";
import type { LayoutObject, V3 } from "../worldBuilder/document/layoutDocument";
import { advanceFlightPractice, runwayDirection, type PracticeReading } from "./flightPractice";

export type PracticePlan = {
  room:number; mapId:string; vehicle:string; from:string; to:string; fromName:string; toName:string;
};
type BoundRunways = {world:MapSnapshot; departure:LayoutObject; arrival:LayoutObject};
type Practice = { plan:PracticePlan; runways?:BoundRunways; reading:PracticeReading; guidance:string };
export const useFlightPractice=create<{active:Practice|null}>(()=>({active:null}));

export function startFlightPractice(plan:PracticePlan|null) {
  useFlightPractice.setState({active:plan?{plan,reading:{phase:"departure",settlingSince:null},guidance:""}:null});
}

function bind(world:MapSnapshot,plan:PracticePlan):BoundRunways|undefined {
  const layout=world.authored_layout;
  if(!layout || layout.repeat || plan.from===plan.to) return;
  const [ax,az]=world.layout.kind==="fixed_grid"?world.layout.origin:[0,0];
  function runway(id:string) {
    const item=layout!.objects.find(o=>o.id===id && o.piece==="runway" && o.solid);
    if(!item) return;
    const position:V3=[item.position[0]+ax*world.cell[0],item.position[1],item.position[2]+az*world.cell[1]];
    return {...item,position};
  }
  const departure=runway(plan.from),arrival=runway(plan.to);
  if(departure && arrival) return {world,departure,arrival};
}

export function updateFlightPractice(connected:boolean,room:number|null,world:MapSnapshot|null,
    frame:PhysicsSnapshot|null,me:PhysicsEntitySnapshot|null) {
  const active=useFlightPractice.getState().active;
  if(!active) return;
  const {plan}=active;
  if(!connected || (room!==null && room!==plan.room) || (active.runways && world!==active.runways.world)) {
    startFlightPractice(null); return;
  }
  if(!me || !world || !frame || !me.collider || me.room_id!==plan.room || world.map_id!==plan.mapId) return;
  if(me.vehicle_id!==plan.vehicle || me.health?.defeated) {
    if(active.runways) startFlightPractice(null);
    return;
  }
  const runways=active.runways??bind(world,plan);
  if(!runways) return;
  const bellyOffset=me.collider.chassis_half_extents[1]-me.collider.chassis_offset[1];
  const reading=advanceFlightPractice(active.reading,runways.departure,runways.arrival,
    {position:me.position,rotation:me.rotation,speed:me.speed,bellyOffset},frame.tick);
  const guidance=reading.phase==="airborne"?runwayDirection(runways.arrival,me.position):"";
  if(runways!==active.runways || reading!==active.reading || guidance!==active.guidance)
    useFlightPractice.setState({active:{plan,runways,reading,guidance}});
}
