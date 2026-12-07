import { useEffect, useMemo } from "react";
import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute } from "three";
import type { LayoutObject } from "../document/layoutDocument";
import { grassPatches } from "../generation/grass";

// One opaque batch for all painted areas. Face ranges preserve authoring
// selection without adding a scene node, shadow pass or animation per tuft.
export function GrassCover({objects,onSelect,totalPatches}:{objects:LayoutObject[];totalPatches?:number;onSelect?:(id:string)=>void}) {
  const {geometry,ranges}=useMemo(()=>{
    const positions:number[]=[], colors:number[]=[], ranges:{end:number;id:string}[]=[];
    for (const {item,tufts} of grassPatches(objects,totalPatches)) {
      const color=new Color(item.color);
      for (const {x,y,z,height:h,angle,shade} of tufts) {
        for (let i=0;i<3;i++) {
          const a=angle+i*2*Math.PI/3, c=Math.cos(a), s=Math.sin(a), r=h*.18;
          positions.push(x-c*r,y-.025,z-s*r, x+c*r,y-.025,z+s*r, x+s*r*2,y+h*(1-i*.12),z-c*r*2);
          for (const k of [.48,.58,1.25]) colors.push(color.r*shade*k,color.g*shade*k,color.b*shade*k);
        }
      }
      ranges.push({end:positions.length/9,id:item.id});
    }
    const geometry=new BufferGeometry();
    geometry.setAttribute("position",new Float32BufferAttribute(positions,3));
    geometry.setAttribute("color",new Float32BufferAttribute(colors,3));
    geometry.computeVertexNormals();
    return {geometry,ranges};
  },[objects,totalPatches]);
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  return <mesh name="Painted grass" geometry={geometry} receiveShadow onClick={onSelect ? e=>{
    const face=e.faceIndex;
    if (face==null || e.button!==0 || e.delta>=5) return;
    const patch=ranges.find(r=>face<r.end);
    if (patch) {e.stopPropagation();onSelect(patch.id);}
  }:undefined}>
    <meshLambertMaterial vertexColors side={DoubleSide}/>
  </mesh>;
}
