import { useFrame } from "@react-three/fiber";
import { useEffect,useRef } from "react";
import type { MeshBasicMaterial } from "three";
import type { LayoutObject } from "../document/layoutDocument";

// A subtle irregular dip on a few strips. No shadow maps or dynamic lights.
export function PassLight({item}:{item:LayoutObject}) {
  const material=useRef<MeshBasicMaterial>(null),steady=useRef(true);
  useEffect(()=>{
    const media=window.matchMedia("(prefers-reduced-motion: reduce)");
    const update=()=>{steady.current=media.matches || item.piece!=="pass-flicker";};
    update();
    media.addEventListener("change",update);
    return ()=>media.removeEventListener("change",update);
  },[item.piece]);
  useFrame(({clock})=>{
    const t=clock.elapsedTime+item.position[2]*.17;
    const dip=Math.pow(Math.max(0,Math.sin(t*1.23)+.16*Math.sin(t*3.1))/1.16,8);
    material.current?.color.set(item.color).multiplyScalar(steady.current?1:1-.32*dip);
  });
  return <group position={item.position} rotation={[0,item.yaw*Math.PI/180,0]} scale={item.size}>
    <mesh position={[0,.5,0]}><boxGeometry/><meshBasicMaterial ref={material} color={item.color} toneMapped={false}/></mesh>
  </group>;
}
