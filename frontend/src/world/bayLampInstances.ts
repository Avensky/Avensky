import { BoxGeometry, DynamicDrawUsage, InstancedMesh, Matrix4, type Material, type Object3D } from "three";
import { streetBlockKey } from "../worldBuilder/roads/streetBlockStream.ts";

export type LampSite={id:string;cell:string;x:number;y:number;z:number;dx:number;dz:number;coastal:boolean};
export type LampPart=(layer:number,x:number,y:number,z:number,w:number,h:number,d:number)=>void;

// Anchor ownership at the foot, even when the outreach crosses a cell seam.
export function lampSite(x:number,y:number,z:number,dx:number,dz:number,coastal:boolean):LampSite {
  const [u,h,v]=[x,y,z].map(value=>Math.round(value*1000));
  return {id:"bay-lamp/"+u+"/"+h+"/"+v,cell:streetBlockKey(u/1000,v/1000),x,y,z,dx,dz,coastal};
}

// Shared by the software view and GPU view. The y coordinate is the base.
export function lampParts({x,y,z,dx,dz,coastal}:LampSite,box:LampPart) {

    if (coastal) {
      box(8,x,y-.17,z,.18,5.87,.18);
      box(21,x,y+5.605,z,.55,.19,.55);
      return;
    }
    const t = y+7.4;
    box(7,x,y-.22,z,.38,.7,.38);
    box(8,x,y+.45,z,.135,7,.135);
    box(8,x+dx*.9,t-.07,z+dz*.9,.14+Math.abs(dx)*1.8,.13,.14+Math.abs(dz)*1.8);
    box(15,x+dx*1.9,t-.1,z+dz*1.9,.41,.18,.41);
    box(21,x+dx*1.9,t-.16,z+dz*1.9,.36,.07,.36);
}

// Each part has the same indexed unit cube. Keep one live buffer per finish
// across the visible cells. Growth replaces a buffer, never the shared finish.
export function bayLampBatches(root:Object3D,materials:readonly Material[]) {
  const geometry=new BoxGeometry();
  const batches=new Map<number,InstancedMesh>();
  const matrix=new Matrix4();
  function replace(sites:Iterable<LampSite>) {
    const cells=new Map<string,Map<string,LampSite>>();
    for(const site of sites) {
      let cell=cells.get(site.cell);
      if(!cell)cells.set(site.cell,cell=new Map());
      cell.set(site.id,site);
    }
    const parts=new Map<number,number[]>();
    const add:LampPart=(layer,x,y,z,w,h,d)=>{
      let data=parts.get(layer);
      if(!data)parts.set(layer,data=[]);
      data.push(x,y+h/2,z,w,h,d);
    };
    for(const cell of cells.values())for(const site of cell.values())lampParts(site,add);
    for(const mesh of batches.values()){mesh.visible=false;mesh.count=0;}
    for(const [layer,data] of parts) {
      const count=data.length/6;
      let mesh=batches.get(layer);
      if(!mesh || mesh.instanceMatrix.count<count) {
        if(mesh){root.remove(mesh);mesh.dispose();}
        const capacity=2**Math.ceil(Math.log2(Math.max(16,count)));
        mesh=new InstancedMesh(geometry,materials[layer-1],capacity);
        mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        mesh.name="Bay lamps "+layer;
        batches.set(layer,mesh);
        root.add(mesh);
      }
      for(let i=0;i<data.length;i+=6) {
        matrix.makeScale(data[i+3],data[i+4],data[i+5]).setPosition(data[i],data[i+1],data[i+2]);
        mesh.setMatrixAt(i/6,matrix);
      }
      mesh.count=count;
      mesh.instanceMatrix.needsUpdate=true;
      mesh.computeBoundingSphere();
      mesh.visible=true;
    }
  }
  return {replace,dispose(){
    for(const mesh of batches.values()){root.remove(mesh);mesh.dispose();}
    batches.clear();
    geometry.dispose();
  }};
}
