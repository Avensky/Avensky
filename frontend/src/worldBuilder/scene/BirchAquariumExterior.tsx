import { useEffect, useMemo } from "react";
import { DoubleSide } from "three";
import type { LayoutObject } from "../document/layoutDocument";
import { birchAquariumGeometry } from "./birchAquariumGeometry";

export function BirchAquariumExterior({item,local=false,onSelect}:{item:LayoutObject;local?:boolean;onSelect?:(id:string)=>void}) {
  const geometry=useMemo(()=>birchAquariumGeometry(),[]);
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  return <mesh name="Birch galleria and whale garden" geometry={geometry}
    position={local ? undefined : item.position} scale={local ? undefined : item.size} rotation-y={local ? 0 : item.yaw*Math.PI/180}
    castShadow receiveShadow onClick={onSelect ? event=>{
      if (event.button===0 && event.delta<5) {event.stopPropagation();onSelect(item.id);}
    }:undefined}>
    <meshStandardMaterial vertexColors side={DoubleSide} roughness={.62} metalness={.13}/>
  </mesh>;
}
