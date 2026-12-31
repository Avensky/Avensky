import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Group, Vector3 } from "three";
import { useGameStore } from "../store/presentation/gameStore";
import { useNetworkStore } from "../store/session/networkStore";
import { vehiclePresentationSeconds } from "../hooks/usePhysicsInterpolator";
import { pacificSunset } from "../world/pacificSunset";
import type { LayoutObject } from "../worldBuilder/document/layoutDocument";
import { peekVehicleAudio, unlockVehicleAudio } from "./sharedAudio";
import { useVehicleAudioSettings } from "./vehicleAudioSettings";
import { startTrafficAudio, trafficStreet, trafficVoice } from "./valleyTraffic";

export function MissionValleyTraffic({objects}:{objects:LayoutObject[]}) {
  const street=useMemo(()=>trafficStreet(objects),[objects]);
  const player=useRef<ReturnType<typeof startTrafficAudio>|null>(null);
  const next=useRef(0);
  const origin=useRef<Group>(null);
  const [eye,right]=useMemo(()=>[new Vector3(),new Vector3()],[]);
  useEffect(()=>{
    if(!street)return;
    const clear=()=>{player.current?.dispose();player.current=null;};
    const settings=()=>{
      const s=useVehicleAudioSettings.getState();
      if(document.hidden || !useGameStore.getState().sound || !s.enabled || !s.master || !s.ambience)clear();
    };
    const unlock=(event:Event)=>{
      const s=useVehicleAudioSettings.getState();
      if(event.isTrusted && !document.hidden && useGameStore.getState().sound && s.enabled && s.master && s.ambience)
        unlockVehicleAudio();
    };
    const levels=useVehicleAudioSettings.subscribe(settings),sound=useGameStore.subscribe(settings);
    window.addEventListener("pointerup",unlock,{passive:true});
    window.addEventListener("keydown",unlock);
    document.addEventListener("visibilitychange",settings);
    return ()=>{levels();sound();window.removeEventListener("pointerup",unlock);window.removeEventListener("keydown",unlock);
      document.removeEventListener("visibilitychange",settings);clear();};
  },[street]);
  useFrame(({camera,clock})=>{
    if(!street || !origin.current || clock.elapsedTime<next.current)return;
    next.current=clock.elapsedTime+.12;
    const runtime=peekVehicleAudio(),s=useVehicleAudioSettings.getState();
    camera.getWorldPosition(eye);
    right.setFromMatrixColumn(camera.matrixWorld,0).add(eye);
    origin.current.worldToLocal(eye);
    origin.current.worldToLocal(right).sub(eye).normalize();
    if(!runtime || runtime.context.state!=="running" || document.hidden || !s.enabled || s.ambience<=0 ||
       !s.master || !useGameStore.getState().sound || Math.hypot(eye.x-street.origin.x,eye.z-street.origin.z)>83 ||
       Math.abs(eye.y-street.origin.y)>23){
      player.current?.dispose();player.current=null;return;
    }
    const seconds=vehiclePresentationSeconds(useNetworkStore.getState().snapshot);
    const sunlight=pacificSunset("mini_san_diego",seconds);
    player.current??=startTrafficAudio(runtime);
    player.current.update(([0,1] as const).map(i=>trafficVoice(street,eye,right,runtime.context.currentTime,i,sunlight,s.ambience,s.spatial)));
  });
  return <group ref={origin} name="Underpass street ambience"/>;
}
