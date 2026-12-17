import { useEffect, useMemo } from "react";
import { BufferGeometry, type CanvasTexture, Float32BufferAttribute } from "three";
import { partTransform, type LayoutObject } from "../document/layoutDocument";

function walls(items:readonly LayoutObject[]) {
  const vertices:number[]=[],uv:number[]=[],indices:number[]=[];
  for(const o of items)for(const p of o.parts){
    if(p.solid===false || p.shape!=="box")continue;
    const {position:[x,y,z],size:[w,h,d],yaw}=partTransform(o,p);
    // Match existing cornices. Leave the shop doors below the first band.
    const baseY=o.piece==="city-building"?4:o.piece==="city-tower"?2:.12;
    const step=o.piece==="city-building"?3.4:o.piece==="city-tower" || o.piece==="office"?4:3.25;
    const floors=Math.round((h-baseY)/step);
    if(floors<1)continue;
    for(let side=0;side<4;side++){
      const span=side%2?d:w,depth=side%2?w:d;
      if(span<1.9)continue;
      const angle=yaw+side*Math.PI/2,c=Math.cos(angle),s=Math.sin(angle);
      const base=vertices.length/3,columns=Math.max(1,Math.round(span/3.1));
      for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){
        const dx=(u-.5)*span,dz=depth/2+.028;
        vertices.push(x+c*dx+s*dz,y-h/2+baseY+v*(h-baseY),z-s*dx+c*dz);
        uv.push(u*columns/4,v*floors/4);
      }
      indices.push(base,base+1,base+2,base,base+2,base+3);
    }
  }
  const geo=new BufferGeometry();
  geo.setAttribute("position",new Float32BufferAttribute(vertices,3));
  geo.setAttribute("uv",new Float32BufferAttribute(uv,2));
  geo.setIndex(indices);geo.computeVertexNormals();
  return geo;
}

export function ParcelWindows({source,map}:{source:LayoutObject|LayoutObject[];map:CanvasTexture}){
  const geometry=useMemo(()=>walls(Array.isArray(source)?source:[source]),[source]);
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  return <mesh geometry={geometry} name="Exchange distant windows" raycast={()=>{}}>
    <meshStandardMaterial map={map} alphaTest={.36} roughness={.58}/>
  </mesh>;
}
