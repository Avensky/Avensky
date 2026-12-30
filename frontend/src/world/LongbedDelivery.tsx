import { Suspense, useCallback, useLayoutEffect, useRef } from "react";
import type { Group } from "three";
import { useFrame } from "@react-three/fiber";
import trucks from "../../scripts/staging-truck-previews.json" with { type: "json" };
import { assetAvailable, stagingAssetsEnabled } from "../assets/runtimeAssets";
import { useAssetGLTF } from "../assets/useAssetGLTF";
import { AssetBoundary } from "../components/debugger/AssetBoundary";
import { useCommittedResource } from "../game/characters/useCommittedResource";
import { useHubStore } from "../game/hub/hubStore";
import { usePreferencesStore } from "../store/preferences/preferencesStore";
import { useConnectionView } from "../store/session/networkViews";
import { buildLongbed } from "./longbedCab";
import { clearCargo, showCargo } from "./longbedCargo";
import { longbedMotion } from "./longbedMotion";

const donor = trucks.find(row=>row.id==="review-w09-trx-recovery");

function Carrier({actor,url}:{actor:string;url:string}) {
  const {scene}=useAssetGLTF(url);
  const prepare=useCallback(()=>buildLongbed(scene),[scene]);
  const vehicle=useCommittedResource(prepare);
  const time=useRef(0);
  const anchor=useRef<Group>(null);
  useLayoutEffect(()=>()=>clearCargo(actor),[actor]);
  useFrame(({clock},dt)=>{
    if (!vehicle || !anchor.current) return;
    const session=useConnectionView.getState(), hub=useHubStore.getState();
    const trip=hub.actors[actor]?.delivery;
    if (!trip || !session.connected || session.playerId!==actor || hub.world!==session.room_id) {
      anchor.current.visible=false;
      time.current=0;
      clearCargo(actor);
      return;
    }
    // Smooth sparse actor ticks but never progress through a network stall.
    time.current=Math.max(trip.elapsed_ms,Math.min(trip.elapsed_ms+100,time.current+dt*1000));
    const frame=longbedMotion(trip,time.current);
    anchor.current.visible=true;
    anchor.current.position.fromArray(trip.drop);
    anchor.current.rotation.set(-Math.atan(trip.grade??0),trip.yaw,0,"YXZ");
    vehicle.update(frame,clock.elapsedTime,usePreferencesStore.getState().reducedMotion);
    showCargo(actor,trip,frame);
  },-25); // Before either driving GLB reads the completed pose.
  return <group ref={anchor} visible={false}>{vehicle && <primitive object={vehicle.root} dispose={null}/>}</group>;
}

export function LongbedDelivery() {
  const actor=useConnectionView(s=>s.playerId);
  const wanted=useHubStore(s=>!!actor && !!(s.actors[actor]?.summon || s.actors[actor]?.delivery));
  // Start decoding at the stop, before the player requests a truck. Never
  // substitute a placeholder car or hold up a server-owned handoff on failure.
  if(!wanted || !actor || !stagingAssetsEnabled || !donor || !assetAvailable(donor.url)) return null;
  return <AssetBoundary fallback={null} resetKey={actor} onError={()=>useAssetGLTF.clear(donor.url)}>
    <Suspense fallback={null}><Carrier actor={actor} url={donor.url}/></Suspense>
  </AssetBoundary>;
}
