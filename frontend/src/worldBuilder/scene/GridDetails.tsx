import { useEffect, useMemo } from "react";
import { BufferGeometry, DoubleSide, Float32BufferAttribute } from "three";
import type { LayoutObject } from "../document/layoutDocument";
import { gridDetails } from "./gridDetailGeometry";

export function GridDetails({items,low,onSelect,network}:{
  items:LayoutObject[];network?:LayoutObject[];low:boolean;onSelect?:(id:string)=>void;
}){
  const batch=useMemo(()=>{
    const {positions,colors,owners}=gridDetails(items,low,network);
    if(!owners.length)return;
    const geometry=new BufferGeometry();
    geometry.setAttribute("position",new Float32BufferAttribute(positions,3));
    geometry.setAttribute("color",new Float32BufferAttribute(colors,3));
    geometry.computeVertexNormals();
    return {geometry,owners};
  },[items,low,network]);
  useEffect(()=>()=>batch?.geometry.dispose(),[batch]);
  if(!batch)return null;
  return <mesh geometry={batch.geometry} name="horton-curbs-and-markings" receiveShadow
    onClick={onSelect?e=>{
      if(e.button===0 && e.delta<5 && e.faceIndex!=null){
        e.stopPropagation();
        onSelect(batch.owners[e.faceIndex]);
      }
    }:undefined}>
    <meshStandardMaterial side={DoubleSide} roughness={.94} vertexColors/>
  </mesh>;
}
