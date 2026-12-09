// Order is the stable head index, independent of editor order or compass
// quadrant. The skew at Barrio gets three exclusive movement phases.
export const signalPlans=[
  {id:"horton", paths:["horton-avenue-1-0","horton-cross-1-1","horton-avenue-1-1","horton-cross-1-0"],groups:[1,0,1,0]},
  {id:"east", paths:["horton-avenue-2-0","downtown-feeder","horton-avenue-2-1","horton-cross-1-1"],groups:[1,0,1,0]},
  {id:"park", paths:["university-avenue","el-cajon-link","mid-city"],groups:[0,1,0]},
  {id:"barrio",paths:["horton-avenue-2-1","horton-cross-2-1","barrio-approach"],groups:[0,1,2]},
];

type Color="green"|"amber"|"red";
type MapIdentity={map_id:string; map_revision?:string; combat_world_id?:number};
export type RegionalSignals={receivedMs:number; junctions:Record<string,Color[]>};
const byHead=new Map(signalPlans.flatMap(plan=>plan.groups.map((group,slot)=>
  ["bin-"+plan.id+"-signal-head-"+slot,{key:plan.id,group,count:Math.max(...plan.groups)+1}] as const)));
export function regionalHead(id:string){return byHead.get(id);}

function valid(values:unknown,count:number): values is Color[] {
  return Array.isArray(values) && values.length===count &&
    values.every(v=>v==="red" || v==="amber" || v==="green") && values.filter(v=>v!=="red").length<=1;
}

// Accept the whole phase change atomically. An old room or a malformed set
// must never change a subset of the lenses in a streamed intersection.
export function readRegionalSignals(packet:{world_id?:number;map_revision?:string;colors?:unknown;junctions?:unknown},
  room:number|null,map:MapIdentity|null,receivedMs:number):RegionalSignals|null {
  if(room==null || packet.world_id!==room || map?.map_id!=="binational_practice" ||
      map.combat_world_id!==room || !map.map_revision || map.map_revision!==packet.map_revision)return null;
  if(packet.junctions===undefined)
    return valid(packet.colors,2)?{receivedMs,junctions:{horton:packet.colors}}:null;
  if(!packet.junctions || typeof packet.junctions!=="object")return null;
  const junctions:Record<string,Color[]>={};
  for(const plan of signalPlans){
    const colors=(packet.junctions as Record<string,unknown>)[plan.id];
    if(!valid(colors,Math.max(...plan.groups)+1))return null;
    junctions[plan.id]=colors;
  }
  return {receivedMs,junctions};
}

export function regionalIndication(head:NonNullable<ReturnType<typeof regionalHead>>,signals:RegionalSignals|null,
  now:number,serverControlled:boolean):Color {
  // Never invent a live green before the first heartbeat or after a disconnect.
  if(serverControlled)return signals && now-signals.receivedMs<3500 ? signals.junctions[head.key]?.[head.group]??"red":"red";
  // Editor preview and local drafts have no authoritative vehicle detectors.
  const elapsed=now/1000%(28*head.count)-28*head.group;
  return elapsed<0 || elapsed>=26?"red":elapsed<22?"green":"amber";
}
