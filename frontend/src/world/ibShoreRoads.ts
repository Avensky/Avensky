import { BufferGeometry, Float32BufferAttribute, Ray, Vector3 } from "three";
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

// Entry can be on a generated road outside the frozen sector bounds.
// Test the active draw itself. A block key alone also covers empty lots,
// and a face across a streaming seam belongs to its centroid's block.
export function ibRoadReady(
  loaded:ReadonlyMap<string,readonly {layer:number,geometry:BufferGeometry}[]>,
  active:ReadonlyMap<string,boolean>|undefined,x:number,z:number,
){
  if(!active?.size || !Number.isFinite(x) || !Number.isFinite(z))return false;
  const ray=new Ray(new Vector3(x,0,z),new Vector3(0,-1,0));
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),hit=new Vector3();
  for(const key of active.keys())for(const {layer,geometry} of loaded.get(key)??[]){
    if(layer!==2)continue;
    if(!geometry.boundingBox)geometry.computeBoundingBox();
    const box=geometry.boundingBox;
    if(!box||x<box.min.x||x>box.max.x||z<box.min.z||z>box.max.z)continue;
    ray.origin.y=box.max.y+1;
    const positions=geometry.getAttribute("position"),index=geometry.index;
    const count=index?.count??positions.count;
    for(let i=0;i<count;i+=3){
      a.fromBufferAttribute(positions,index?index.getX(i):i);
      b.fromBufferAttribute(positions,index?index.getX(i+1):i+1);
      c.fromBufferAttribute(positions,index?index.getX(i+2):i+2);
      if(ray.intersectTriangle(a,b,c,false,hit))return true;
    }
  }
  return false;
}
