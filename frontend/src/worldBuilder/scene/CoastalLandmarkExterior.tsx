import { useEffect, useMemo } from "react";
import { DoubleSide } from "three";
import type { LayoutObject } from "../document/layoutDocument";
import { geiselPiece } from "../generation/geiselLibrary";
import { geiselGeometry } from "./geiselGeometry";
import { birchAquariumGeometry } from "./birchAquariumGeometry";

export function CoastalLandmarkExterior({item,local=false,onSelect}:{item:LayoutObject;local?:boolean;onSelect?:(id:string)=>void}) {
  const library=item.piece===geiselPiece;
  const geometry=useMemo(()=>library ? geiselGeometry() : birchAquariumGeometry(),[library]);
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  return <mesh name={library ? "Geisel Library campus overlook" : "Birch galleria and whale garden"} geometry={geometry}
    position={local ? undefined : item.position} scale={local ? undefined : item.size} rotation-y={local ? 0 : item.yaw*Math.PI/180}
    castShadow receiveShadow onClick={onSelect ? event=>{
      if (event.button===0 && event.delta<5) {event.stopPropagation();onSelect(item.id);}
    }:undefined}>
    <meshStandardMaterial vertexColors side={DoubleSide} roughness={.62} metalness={.13}/>
  </mesh>;
}
