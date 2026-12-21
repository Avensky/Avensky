import type { NpcWorldParty } from "../../store/missions/dispatchModel.ts";

export type VehiclePose = { position: [number,number,number]; rotation: [number,number,number,number] };
export type NpcPose = { position: [number,number,number]; yaw: number; visible: boolean; moving: boolean };

const blend=(a:number,b:number,t:number)=>a+(b-a)*t;
const lerp=(a:[number,number,number],b:[number,number,number],t:number):[number,number,number]=>
  [blend(a[0],b[0],t),blend(a[1],b[1],t),blend(a[2],b[2],t)];
const clamp=(n:number)=>Math.max(0,Math.min(1,n));
const APPROACH=1.4, BOARD=1.05, EXIT=2.4;

/** Decorative, non-colliding presentation of a server-approved NPC handoff.
 * The client's pose never changes passenger seat, world physics or earned fare.
 * Positions are bounded to the server's curb or captured exit position.
 */
export function npcWalkingPose(party:NpcWorldParty,slot:number,elapsed:number,
  vehicle?:VehiclePose|null):NpcPose {
  const [px,py,pz]=party.pickup;
  const side=slot%2===0?-1:1;
  const row=Math.floor(slot/2);
  const waiting:[number,number,number]=[px+(row-1)*.76,py,pz+side*.58];
  // Vehicles rotate +Z forward. Avoid using their translation as the pedestrian
  // world's ground elevation; chassis bodies float above the street surface.
  const [x,y,z,w]=vehicle?.rotation??[0,0,0,1];
  const angle=Math.atan2(2*(w*y+x*z),1-2*(y*y+z*z));
  const cs=Math.cos(angle),sn=Math.sin(angle);
  const car=vehicle?.position ?? party.pickup;
  const door=(u:number,v:number):[number,number,number]=>[
    car[0]+cs*u+sn*v,py,car[2]-sn*u+cs*v,
  ];
  const near=door(side*2.0,row===0?.55:-.55);
  const target=door(side*1.28,row===0?.55:-.55);
  const seconds=Math.max(0,Number.isFinite(elapsed)?elapsed:0);
  const facing=(a:[number,number,number],b:[number,number,number])=>
    Math.atan2(b[0]-a[0],b[2]-a[2]);
  if(party.phase==="waiting")return {position:waiting,yaw:angle,visible:true,moving:false};
  if(party.phase==="approaching"){
    const t=clamp(seconds/APPROACH);
    return {position:lerp(waiting,near,t),yaw:facing(waiting,near),visible:true,moving:t<1};
  }
  if(party.phase==="boarding"){
    if(slot<party.boarded)return {position:target,yaw:angle,visible:false,moving:false};
    if(slot>party.boarded)return {position:near,yaw:facing(near,target),visible:true,moving:false};
    const t=clamp((seconds-party.boarded*BOARD)/BOARD);
    return {position:lerp(near,target,t),yaw:facing(near,target),visible:t<.96,moving:t<.96};
  }
  const start=party.exit_origin??party.pickup;
  const lane:[number,number,number]=[
    start[0]+cs*(side*1.35)+sn*(row*.3),start[1],start[2]-sn*(side*1.35)+cs*(row*.3)
  ];
  const finish:[number,number,number]=[
    start[0]+cs*(side*2.8)+sn*(1+row*.75),start[1],start[2]-sn*(side*2.8)+cs*(1+row*.75),
  ];
  // Exiting needs no new route, GPS or dynamic collision surface. The server
  // completed the stop/reach check before publishing the transient exit state.
  const t=clamp((seconds-slot*.17)/(EXIT-slot*.17));
  return {position:lerp(lane,finish,t),yaw:facing(lane,finish),visible:t<1,moving:t<1};
}
