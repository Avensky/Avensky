import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { Color, type Group, type Mesh, type MeshBasicMaterial, type MeshStandardMaterial } from "three";
import { useNetworkStore } from "../../store/session/networkStore";
import type { LayoutObject } from "../../worldBuilder/document/layoutDocument";
import { basculeRailParts } from "../../worldBuilder/generation/harborPieces";
import { basculeGeometry, deckGrain } from "./basculeBridge";
import { bridgeAngle, bridgeStop } from "./bridgeMotion";

type Props={
  item:LayoutObject; wireframe:boolean; live:boolean; collisionOnly:boolean;
  lowDetail:boolean; destroyed:boolean; photo?:MeshStandardMaterial; onSelect?:(id:string)=>void;
};

function useSteel(item:LayoutObject,lowDetail:boolean){
  const lanes=item.id.startsWith("crossing-lift-")?2:4;
  const steel=useMemo(()=>basculeGeometry(!lowDetail,lanes),[lowDetail,lanes]);
  useEffect(()=>()=>{for(const geometry of Object.values(steel))geometry.dispose();},[steel]);
  return steel;
}

function MovingSpan({steel,item,photo}:Pick<Props,"item"|"photo"> & {steel:ReturnType<typeof basculeGeometry>}){
  const grain=useMemo(()=>photo?undefined:deckGrain(),[photo]);
  useEffect(()=>()=>grain?.dispose(),[grain]);
  const color=useMemo(()=>new Color("#424749").lerp(new Color(item.color),.075).multiplyScalar(photo?10:1.12),[item.color,photo]);
  return <>
    <mesh geometry={steel.span} castShadow receiveShadow>
      <meshStandardMaterial vertexColors roughness={.61} metalness={.24}/>
    </mesh>
    <mesh geometry={steel.surface} castShadow receiveShadow>
      <meshStandardMaterial key={photo?.uuid??"aggregate"} color={color} roughness={.95}
        map={photo?.map??grain??null} normalMap={photo?.normalMap??null} roughnessMap={photo?.roughnessMap??null}/>
    </mesh>
  </>;
}

// Debris has its own simulation transform. Carry the visible girders down
// with the leaf, leaving the fixed abutments and signals in their sockets.
export function FallingLeaf({item}:{item:LayoutObject}){
  const steel=useSteel(item,true);
  return <group scale={[item.size[0]/32,item.size[1]/.6,item.size[2]/20]}>
    <MovingSpan steel={steel} item={item}/>
  </group>;
}

export function BridgeLeaf({item,wireframe,live,collisionOnly,lowDetail,destroyed,photo,onSelect}:Props){
  const hinge=useRef<Group>(null), signal=useRef<Mesh>(null), lamp=useRef<MeshBasicMaterial>(null);
  const steel=useSteel(item,lowDetail);
  const scale:[number,number,number]=[item.size[0]/32,item.size[1]/.6,item.size[2]/20];
  useFrame(()=>{
    const snapshot=live?useNetworkStore.getState().snapshot:null;
    const now=performance.now();
    const age=Math.min(50,Math.max(0,now-(snapshot?.received_at_ms??now)));
    const angle=snapshot?bridgeAngle(snapshot.tick+age*.06,snapshot.drawbridge):0;
    if(hinge.current)hinge.current.rotation.z=angle;
    const stop=destroyed || (live && !snapshot) || bridgeStop(angle,snapshot?.drawbridge);
    const y=stop?4.09:3.49;
    if(signal.current && lamp.current && signal.current.position.y!==y){
      signal.current.position.y=y;
      lamp.current.color.set(stop?"#ff321c":"#34ff93");
    }
  });
  const showSteel=!wireframe && !collisionOnly;
  return <group position={item.position} rotation={[0,item.yaw*Math.PI/180,0]}
    onClick={onSelect?e=>{if(e.button===0 && e.delta<5){e.stopPropagation();onSelect(item.id);}}:undefined}>
    {showSteel && <group scale={scale}>
      <mesh geometry={steel.bank} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={.73} metalness={.14}/>
      </mesh>
      <mesh ref={signal} geometry={steel.lenses}>
        <meshBasicMaterial ref={lamp} toneMapped={false}/>
      </mesh>
    </group>}
    {!destroyed && <group ref={hinge}>
      {showSteel?<group scale={scale}><MovingSpan steel={steel} item={item} photo={photo}/></group>:
        <group scale={item.size}>
          {[...item.parts, ...basculeRailParts(item)].filter(part=>!collisionOnly || (item.solid && part.solid!==false)).map((part,i)=>
            <mesh key={i} position={part.position} scale={part.size}>
              <boxGeometry/><meshStandardMaterial color={part.color??item.color} wireframe={wireframe}/>
            </mesh>)}
        </group>}
    </group>}
  </group>;
}
