import { BufferGeometry, Float32BufferAttribute } from "three";
import mesh from "../../../avenlab-server/src/world/ibShoreRoads.json" with {type:"json"};
import { streetBlockIndex } from "../worldBuilder/roads/streetBlockStream.ts";

import walks from "../../../avenlab-server/src/world/ibShoreWalks.json" with {type:"json"};

// One indexed draw per material per active block. Millimetre coordinates are
// shared with native pavement. No duplicate ownership along cell boundaries.
function build(mesh:{vertices:number[][]},faces:number[][],layer:number) {
  const ids=new Map<number,number>(), positions:number[]=[], indices:number[]=[];
  for(const face of faces)for(const id of face){
    let index=ids.get(id);
    if(index===undefined){
      const [x,y,z]=mesh.vertices[id];
      index=positions.length/3;
      positions.push(x/1000,y/1000,z/1000);
      ids.set(id,index);
    }
    indices.push(index);
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute("position",new Float32BufferAttribute(positions,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return {layer,geometry};
}

export function ibShoreBlocks(){
  const surfaces=[{data:mesh,layer:2},{data:walks,layer:7}];
  type Part={surface:number,face:number[]};
  const index=streetBlockIndex("ib-shore",(parts:Part[])=>surfaces.flatMap(({data,layer},i)=>{
    const faces=parts.filter(p=>p.surface===i).map(p=>p.face);
    return faces.length?[build(data,faces,layer)]:[];
  }));
  for(const [surface,{data}] of surfaces.entries())for(const face of data.faces){
    const [a,b,c]=face.map(i=>data.vertices[i]);
    index.add((a[0]+b[0]+c[0])/3000,(a[2]+b[2]+c[2])/3000,{surface,face});
  }
  return index.blocks;
}
