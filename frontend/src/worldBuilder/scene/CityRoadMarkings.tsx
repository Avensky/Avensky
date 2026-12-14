import { useEffect, useMemo } from "react";
import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute } from "three";
import type { LayoutObject } from "../document/layoutDocument";
import { cityRoadPaint } from "./cityRoadPaint";

export function CityRoadMarkings({objects,exclude}: {objects:LayoutObject[];exclude:string|null}) {
  const geometry=useMemo(()=>{
    const paint=cityRoadPaint(exclude?objects.filter(o=>o.id!==exclude):objects);
    const colors:number[]=[];
    for(const [points,color] of [[paint.white,"#e5e4d9"],[paint.yellow,"#f4c344"],[paint.concrete,"#a1a5a4"]] as const) {
      const {r,g,b}=new Color(color);
      for(let i=0;i<points.length;i+=3)colors.push(r,g,b);
    }
    const result=new BufferGeometry();
    result.setAttribute("position",new Float32BufferAttribute(paint.white.concat(paint.yellow,paint.concrete),3));
    result.setAttribute("color",new Float32BufferAttribute(colors,3));
    result.computeVertexNormals();
    return result;
  },[objects,exclude]);
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  if(!geometry.attributes.position.count)return null;
  return <mesh name="City lane markings" geometry={geometry} receiveShadow raycast={()=>{}}>
    <meshStandardMaterial vertexColors roughness={.88} side={DoubleSide} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1}/>
  </mesh>;
}
