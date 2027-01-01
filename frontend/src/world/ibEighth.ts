import mesh from "../../../avenlab-server/src/world/ibEighth.json" with {type:"json"};
import { streetBlockIndex } from "../worldBuilder/roads/streetBlockStream.ts";
import { avenueBrush } from "./palmAvenue.ts";

type Brush = ReturnType<typeof avenueBrush>;
type Draw = (g:Brush,full:boolean)=>void;
function draw(parts:Draw[],full:boolean) {
  const g=avenueBrush();
  for(const part of parts)part(g,full);
  return g.finish();
}

export function eighthBlocks(){
  const index=streetBlockIndex("ib-eighth",draw);
  for(const [layer,i,j,k] of mesh.faces){
    const a=mesh.vertices[i],b=mesh.vertices[j],c=mesh.vertices[k];
    index.add((a[0]+b[0]+c[0])/3,(a[2]+b[2]+c[2])/3,(g,full)=>{
      if(full || layer!==4)g.tri(layer,a,b,c);
    });
  }
  for(const [x,y,z,dx,dz] of mesh.lamps)
    index.add(x,z,(g,full)=>{if(full)g.lamp(x,y,z,dx,dz);});
  return index.blocks;
}
