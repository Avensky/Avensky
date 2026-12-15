import {useFrame} from "@react-three/fiber";
import {useMemo, useRef, useState} from "react";
import type {Group} from "three";
import {vehiclePresentationSeconds} from "../hooks/usePhysicsInterpolator";
import {useNetworkStore} from "../store/session/networkStore";
import type {RenderMode} from "../store/world/worldStore";
import type {LayoutObject} from "../worldBuilder/document/layoutDocument";
import {PieceModel} from "../worldBuilder/scene/LayoutMeshes";
import {DeckAngler} from "../worldBuilder/scene/YachtArrivalGuests";
import {bayPose, bayVoyage, type BayVoyage} from "./southBayFleet";

function MovingHull({item, voyage, mode}:{item:LayoutObject; voyage:BayVoyage; mode:RenderMode}) {
  const ref=useRef<Group>(null);
  const first=useMemo(()=>bayPose(voyage,0),[voyage]);
  const [near,setNear]=useState(false);
  const visible=useRef(false);
  const collision=mode==="geometry" || mode==="collider";
  useFrame(({camera,clock})=>{
    if(!ref.current)return;
    const {connected,snapshot}=useNetworkStore.getState();
    const seconds=connected ? vehiclePresentationSeconds(snapshot) : clock.elapsedTime;
    const pose=bayPose(voyage,seconds);
    const x=item.position[0]+pose.x-first.x, z=item.position[2]+pose.z-first.z;
    ref.current.position.set(x,item.position[1],z);
    ref.current.rotation.y=item.yaw*Math.PI/180+pose.yaw-first.yaw;
    // Do not fetch fleet GLBs on the opposite end of the regional world.
    const d2=(x-camera.position.x)**2 + (z-camera.position.z)**2 + (item.position[1]-camera.position.y)**2;
    const inRange=d2<(visible.current ? 670 : 630)**2;
    if(inRange!==visible.current){visible.current=inRange;setNear(inRange);}
  });
  const fishing=voyage.course==="fishing";
  const deck=item.parts[0];
  const deckY=deck ? (deck.position[1]+deck.size[1]/2)*item.size[1] : 0;
  return <group ref={ref} name={item.name} position={item.position}>
    {near && <group scale={item.size}>
      <PieceModel item={item} collisionOnly={collision} wireframe={mode==="collider"}/>
      {mode==="hybrid" && <PieceModel item={item} collisionOnly wireframe/>}
    </group>}
    {near && fishing && !collision && <>
      <group position={[-item.size[0]*.32,deckY,item.size[2]*.31]} rotation-y={-Math.PI/2}><DeckAngler slot={1}/></group>
      <group position={[item.size[0]*.32,deckY,item.size[2]*.35]} rotation-y={Math.PI/2}><DeckAngler slot={3}/></group>
    </>}
  </group>;
}

export function SouthBayFleet({objects,mode}:{objects:LayoutObject[];mode:RenderMode}) {
  return <>{objects.map(object=>{
    const voyage=bayVoyage(object);
    return voyage && <MovingHull key={object.id} item={object} voyage={voyage} mode={mode}/>;
  })}</>;
}
