import { useFrame } from "@react-three/fiber";
import { lazy, Suspense, useRef, useState } from "react";
import type { Group } from "three";
import { useDispatchStore } from "../../store/missions/dispatchStore";
import { useRenderSettingsStore } from "../../store/presentation/renderSettingsStore";
import type { NpcWorldParty } from "../../store/missions/dispatchModel";
import type { HubActor } from "../../game/hub/hubStore";
import { useFleetPoseReader } from "../../hooks/usePhysicsInterpolator";
import { npcWalkingPose } from "./npcPassengerMotion";

// Load walking guests only when the server has a nearby pickup or exit.
const YachtArrivalGuest = lazy(() => import("../../worldBuilder/scene/YachtArrivalGuests")
  .then(module => ({default:module.YachtArrivalGuest})));

const none:readonly NpcWorldParty[]=[];

function BoardingParty({party}:{party:NpcWorldParty}) {
  const groups=useRef<(Group|null)[]>([]);
  const actors=useRef<(HubActor|undefined)[]>([]);
  const timeline=useRef({previous:party,seconds:party.elapsed});
  const readVehicle=useFleetPoseReader();
  const lowDetail=useRenderSettingsStore(s=>s.lowDetail);
  useFrame(({camera},dt)=>{
    const state=timeline.current;
    if(state.previous.phase!==party.phase || state.previous.trip!==party.trip) {
      state.seconds=party.elapsed;
    } else {
      // Monotonic, locally-smoothed clock between low-rate server snapshots.
      // Never assume that a client presentation tick boards the passenger.
      state.seconds=Math.max(state.seconds,party.elapsed);
    }
    state.previous=party;
    state.seconds=Math.min(12,state.seconds+Math.min(.1,Math.max(0,dt)));
    const car=readVehicle(party.driver);
    const nearbyOrigin=party.phase==="exiting" ? party.exit_origin ?? party.pickup : party.pickup;
    const nearCamera=Math.hypot(
      camera.position.x-nearbyOrigin[0],camera.position.y-nearbyOrigin[1],
      camera.position.z-nearbyOrigin[2])<(lowDetail?65:110);
    for(let i=0;i<party.party_size;i++){
      const group=groups.current[i];
      if(!group)continue;
      const pose=npcWalkingPose(party,i,state.seconds,car);
      group.visible=nearCamera && pose.visible;
      if(!group.visible) { actors.current[i]=undefined; continue; }
      const previous=actors.current[i];
      const speed=pose.moving && previous && dt>0 ? Math.min(8,Math.hypot(
        pose.position[0]-previous.feet[0],pose.position[2]-previous.feet[2])/dt) : 0;
      actors.current[i]={id:group.name,feet:pose.position,yaw:pose.yaw,speed,grounded:true};
      group.position.fromArray(pose.position);
      group.rotation.y=pose.yaw;
    }
  },-20);
  return <group name={"npc-ride-share-"+party.trip}>
    {Array.from({length:party.party_size},(_,i)=>{
      if (party.phase==="boarding" && i<party.boarded) return null;
      const id=party.trip+"-npc-"+i;
      return <group key={id} name={id} ref={g=>{groups.current[i]=g;}} visible={false}>
        <Suspense fallback={null}><YachtArrivalGuest slot={i} id={id}
          readActor={()=>actors.current[i]}/></Suspense>
      </group>;
    })}
  </group>;
}

/** These are client-only pedestrians. The authoritative boarding state and
 * passenger-seat visibility are computed by the server's Ride Share service.
 * The registry is map-agnostic: no club coordinates or fixed geography. */
export function NpcRideShareWorld() {
  const parties=useDispatchStore(s=>s.board?.npc_parties??none);
  const lowDetail=useRenderSettingsStore(s=>s.lowDetail);
  const [visible,setVisible]=useState<readonly string[]>([]);
  const nextRefresh=useRef(0);
  useFrame(({camera,clock})=>{
    if(clock.elapsedTime<nextRefresh.current)return;
    nextRefresh.current=clock.elapsedTime+.65;
    // Don't allocate up to 24 remote parties × 6 passenger meshes. Four
    // nearby parties are sufficient for a crowded street; the rest remain
    // server-authoritative but do no scene work until the camera approaches.
    const limit=lowDetail?2:4,range=lowDetail?65:110;
    const nearby=parties.map(p=>{
      const at=p.phase==="exiting"?p.exit_origin??p.pickup:p.pickup;
      const distance=Math.hypot(
        camera.position.x-at[0],camera.position.y-at[1],camera.position.z-at[2]);
      return {p,distance};
    }).filter(v=>v.distance<range).sort((a,b)=>a.distance-b.distance)
      .slice(0,limit).map(v=>v.p.trip);
    setVisible(previous=>previous.length===nearby.length &&
      previous.every((id,i)=>id===nearby[i])?previous:nearby);
  });
  const selected=new Set(visible);
  return <group name="live-npc-ride-share-passengers">
    {parties.filter(p=>selected.has(p.trip)).map(p=>
      <BoardingParty key={p.trip} party={p}/>)}
  </group>;
}
