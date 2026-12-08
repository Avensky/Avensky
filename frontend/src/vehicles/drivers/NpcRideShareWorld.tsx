import { useFrame } from "@react-three/fiber";
import { lazy, Suspense, useRef } from "react";
import type { Group } from "three";
import { useDispatchStore } from "../../store/missions/dispatchStore";
import { useRenderSettingsStore } from "../../store/presentation/renderSettingsStore";
import type { NpcWorldParty } from "../../store/missions/dispatchModel";
import { useFleetPoseReader } from "../../hooks/usePhysicsInterpolator";
// Keep the avatar kit out of the normal driving bundle until a real pickup.
const YachtArrivalGuest = lazy(() => import("../../worldBuilder/scene/YachtArrivalGuests")
  .then(module => ({default:module.YachtArrivalGuest})));
import { npcWalkingPose } from "./npcPassengerMotion";

const none:readonly NpcWorldParty[]=[];

function BoardingParty({party}:{party:NpcWorldParty}) {
  const groups=useRef<(Group|null)[]>([]);
  const timeline=useRef({previous:party,seconds:party.elapsed});
  const seconds=useRef(0);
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
    seconds.current=(party.phase==="waiting" ? 0:state.seconds);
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
      if(!group.visible)continue;
      group.position.fromArray(pose.position);
      group.rotation.y=pose.yaw;
    }
  },-10);
  return <group name={"npc-ride-share-"+party.trip}>
    {Array.from({length:party.party_size},(_,i)=>
      <group key={i} ref={g=>{groups.current[i]=g;}} visible={false}>
        <Suspense fallback={null}><YachtArrivalGuest slot={i%4} id={party.trip+"-npc-"+i}
          detailed={false} readActor={()=>undefined} time={()=>seconds.current}/></Suspense>
      </group>
    )}
  </group>;
}

/** These are client-only pedestrians. The authoritative boarding state and
 * passenger-seat visibility are computed by the server's Ride Share service.
 * The registry is map-agnostic: no club coordinates or fixed geography. */
export function NpcRideShareWorld() {
  const parties=useDispatchStore(s=>s.board?.npc_parties??none);
  return <group name="live-npc-ride-share-passengers">
    {parties.map(p=>
      <BoardingParty key={p.trip} party={p}/>)}
  </group>;
}
