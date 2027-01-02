import { BoxGeometry, BufferGeometry, CircleGeometry, CylinderGeometry, DoubleSide,
  Float32BufferAttribute, InstancedMesh, Matrix4, MeshBasicMaterial, Vector3,
  type Material, type Object3D } from "three";
import inventory from "../../../avenlab-server/src/world/strandFurniture.json" with {type:"json"};
import { fixtureCell, fixtureCellSize as size } from "./strandFootprint.ts";
import { sweep } from "../worldBuilder/props/californiaArm.ts";
import { armHeight } from "./californiaSignals.ts";
import { signalColor, type SaturnMovement } from "./palmSignalCycle.ts";
import type { StrandApproach } from "./palmRainbow.ts";

export const installedApproach = inventory as StrandApproach;
type Row=number[];
type Cell={x:number;z:number;lamps:Row[];palms:Row[];rails:Row[];piers:Row[]};
const cells=new Map<string,Cell>();
function owner(x:number,z:number) {
  const id=fixtureCell(x,z);
  let cell=cells.get(id);
  if(!cell){
    cell={x:Math.floor(x/size)*size,z:Math.floor(z/size)*size,lamps:[],palms:[],rails:[],piers:[]};
    cells.set(id,cell);
  }
  return cell;
}
for(const kind of ["lamps","palms","piers"] as const)
  for(const row of inventory[kind])owner(row[0],row[2])[kind].push(row);
for(const row of inventory.rails)owner((row[0]+row[3])/2,(row[2]+row[5])/2).rails.push(row);

// A complete inventory is bound to the verified installation. A partial
// camera tile can neither create another owner nor withdraw a neighbour.
export function coastalSites(x:number,z:number,range:number,light:(row:Row)=>void,palm:(row:Row)=>void){
  const inside=([u,,v]:Row)=>Math.abs(x-u)<range && Math.abs(z-v)<range;
  for(let i=Math.floor((x-range)/size);i<=Math.floor((x+range)/size);i++)
    for(let j=Math.floor((z-range)/size);j<=Math.floor((z+range)/size);j++){
      const cell=cells.get(i+":"+j);
      if(!cell)continue;
      for(const row of cell.lamps)if(inside(row))light(row);
      for(const row of cell.palms)if(inside(row))palm(row);
    }
}

function visor(){
  const vertices:number[]=[];
  const edge=(i:number,d:number)=>{
    const a=(i/8-.5)*Math.PI*1.13;
    return [.186*Math.sin(a),.186*Math.cos(a),d];
  };
  for(let i=0;i<8;i++){
    const a=edge(i,-.04),b=edge(i,.23),c=edge(i+1,.23),d=edge(i+1,-.04);
    vertices.push(...a,...b,...c,...a,...c,...d);
  }
  const g=new BufferGeometry().setAttribute("position",new Float32BufferAttribute(vertices,3));
  g.computeVertexNormals();
  return g;
}
function arrow(){
  const points=[-.151,-.045,0,.01,-.045,0,.01,.045,0,-.151,-.045,0,.01,.045,0,
    -.151,.045,0,.009,-.137,0,.17,0,0,.009,.137,0];
  return new BufferGeometry().setAttribute("position",new Float32BufferAttribute(points,3));
}

type Lens={site:number;main:boolean;movement?:SaturnMovement;k:number};
type Batch={geometry:BufferGeometry; layer:number; matrices:Matrix4[]; lenses:Lens[]};
const movements:SaturnMovement[]=["through","left","right","north","south"];
// Local X runs along a beam. Local Z faces the approaching driver.
function matrix(x:number,y:number,z:number,yaw=0,w=1,h=1,d=1,pitch=0) {
  const m=new Matrix4().makeRotationY(yaw);
  if(pitch)m.multiply(new Matrix4().makeRotationZ(pitch));
  return m.scale(new Vector3(w,h,d)).setPosition(x,y,z);
}
export function strandBatches(root:Object3D,materials:readonly Material[]) {
  const shapes={box:new BoxGeometry(),post:new CylinderGeometry(1,1,1,12),
    arm:sweep(-12,x=>armHeight(x/-12),.126,.06),visor:visor(),rim:new CircleGeometry(.18,16),
    disc:new CircleGeometry(.162,16),arrow:arrow()};
  const lit=new MeshBasicMaterial({toneMapped:false,side:DoubleSide});
  const live=new Map<string,InstancedMesh[]>();
  const cycles=new Map<InstancedMesh,Lens[]>();
  let last=NaN;
  function draw(key:string,build:(put:(shape:keyof typeof shapes,layer:number,m:Matrix4,lens?:Lens)=>void)=>void){
    if(live.has(key))return;
    const batches=new Map<string,Batch>();
    build((shape,layer,m,lens)=>{
      const id=shape+"/"+layer;
      let group=batches.get(id);
      if(!group)batches.set(id,group={geometry:shapes[shape],layer,matrices:[],lenses:[]});
      group.matrices.push(m);
      if(lens)group.lenses.push(lens);
    });
    const list:InstancedMesh[]=[];
    for(const [id,{geometry,layer,matrices,lenses}] of batches){
      const mesh=new InstancedMesh(geometry,layer?materials[layer-1]:lit,matrices.length);
      mesh.name="Strand "+key+" "+id;
      matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));
      if(lenses.length){cycles.set(mesh,lenses);last=NaN;}
      mesh.computeBoundingSphere();
      root.add(mesh);
      list.push(mesh);
    }
    live.set(key,list);
  }
  function drop(key:string){
    for(const mesh of live.get(key)??[]){
      cycles.delete(mesh);
      mesh.removeFromParent();
      mesh.dispose();
    }
    live.delete(key);
  }
  function tick(seconds:number){
    const t=Math.floor(seconds);
    if(last===t)return;
    last=t;
    for(const [mesh,entries] of cycles){
      entries.forEach(({site,main,movement,k},i)=>mesh.setColorAt(i,signalColor(site,main,movement,k,t)));
      mesh.instanceColor!.needsUpdate=true;
    }
  }
  function approach(visible:boolean){
    const key="palm-rainbow";
    if(!visible)return drop(key);
    draw(key,put=>{
      const {posts,boxes,arms,heads}=inventory.signals;
      for(const [x,y,z,r,h,layer] of posts)put("post",layer,matrix(x,y+h/2,z,0,r,h,r));
      for(const [x,y,z,yaw,w,h,d,layer] of boxes)put("box",layer,matrix(x,y,z,yaw,w,h,d));
      for(const [x,y,z,yaw,span] of arms)put("arm",8,matrix(x,y,z,yaw,span/-12));
      for(const [x,y,z,yaw,site,main,movement,face] of heads)for(let k=0;k<3;k++){
        const at=(depth:number)=>matrix(x+Math.sin(yaw)*depth,y+(k-1)*.49,z+Math.cos(yaw)*depth,yaw);
        put("visor",15,at(0));
        put("rim",20,at(.005));
        const m=at(.013);
        if(face===1)m.multiply(new Matrix4().makeRotationZ(Math.PI));
        put(face?"arrow":"disc",0,m,{site,main:!!main,movement:movements[movement],k});
      }
    });
    tick(NaN);
  }
  const bridge=[...cells].filter(([,c])=>c.rails.length || c.piers.length);
  function update(x:number,z:number){
    for(const [id,cell] of bridge){
      const distance=Math.max(cell.x-x,x-cell.x-size,cell.z-z,z-cell.z-size);
      if(distance>1152){if(live.has(id))drop(id);continue;}
      if(distance>1024 || live.has(id))continue;
      draw(id,put=>{
        for(const [a,b,c,u,v,w,side] of cell.rails){
          const dx=u-a,dy=v-b,dz=w-c,flat=Math.hypot(dx,dz),shift=-side*.09/flat;
          const beam=(h:number,height:number)=>matrix((a+u)/2-dz*shift,(b+v)/2+h,(c+w)/2+dx*shift,
            -Math.atan2(dz,dx),Math.hypot(flat,dy)+.03,height,.18,Math.atan2(dy,flat));
          put("box",7,beam(.345,1.39));
          put("box",17,beam(1.038,.012));
        }
        for(const [a,b,c,h,d,paint] of cell.piers){
          put("box",8,matrix(a,b+h/2,c,0,2.8,h,2.8));
          put("box",7,matrix(a,b+h-.2,c,0,3.2,1.4,d));
          if(paint)[14,16,11,17,9,16].forEach((layer,i)=>put("box",layer,matrix(a,b+2.275+i*.56,c,0,2.86,.55,2.86)));
        }
      });
    }
  }
  return {update,approach,tick,dispose(){
    for(const key of live.keys())drop(key);
    for(const geometry of Object.values(shapes))geometry.dispose();
    lit.dispose();
  }};
}
