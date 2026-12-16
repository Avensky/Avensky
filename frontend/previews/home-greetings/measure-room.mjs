import { BoxGeometry, CylinderGeometry, Group, LatheGeometry, Mesh, MeshStandardMaterial,
  SphereGeometry, Vector2 } from "three";
import { island } from "./fridge-motion.mjs";
import { boardTop, pepperRadius } from "./produce-motion.mjs";
import { measureState, scaleTop } from "./measure-motion.mjs";

export function measureRoom(scene,occupied=new Map()){
  const root=new Group();
  scene.add(root);
  root.visible=false;
  function part(parent,name,geometry,color,x,y,z){
    const mesh=new Mesh(geometry,new MeshStandardMaterial({color,roughness:.67}));
    mesh.name=name;
    mesh.position.set(x,y,z);
    mesh.castShadow=mesh.receiveShadow=true;
    parent.add(mesh);
    return mesh;
  }
  function box(name,x,y,z,w,h,d,color){
    return part(root,name,new BoxGeometry(w,h,d),color,x,y,z);
  }
  const h=island.height,mid=.245+island.width/2;
  box("base",mid,(h-.142)/2,0,island.width-.06,h-.142,island.length-.06,0x87573b);
  box("island",mid,h-.071,0,island.width,.142,island.length,0xe4d4b9);
  box("board",.445,(h+boardTop)/2,0,.344,boardTop-h,.81,0xc58d55);
  box("scale",.409,boardTop+.013,0,.208,.026,.238,0x294447);
  box("platform",.425,scaleTop-.006,0,.16,.012,.222,0xcbcfcc);
  box("display",.325,boardTop+.026,0,.036,.002,.086,0x102129);
  // Seven segments per digit, read from the near edge of the counter.
  const digits=[63,6,91,79,102,109,125,7,127,111];
  const segments=[0,1,2].map(i=>[[1,0],[.5,1],[-.5,1],[-1,0],[-.5,-1],[.5,-1],[0,0]]
    .map(([x,z])=>box("segment",.325+x*.012,boardTop+.028,(i-1)*.021+z*.007,
      z?.01:.002,.001,z?.002:.013,0xa8fce7)));

  const profile=[[0,-.06],[.021,-.06],[.03,-.054],[pepperRadius,-.045],
    [pepperRadius,.045],[.03,.055],[.019,.06],[0,.055]].map(([x,y])=>new Vector2(x,y));
  function pepper(name,color){
    const fruit=new Group();
    fruit.name=name;
    root.add(fruit);
    part(fruit,"skin",new LatheGeometry(profile,48),color,0,0,0);
    for(let i=0;i<4;i++){
      const a=Math.PI*i/2;
      part(fruit,"crown",new SphereGeometry(.014,16,12),color,.016*Math.cos(a),.047,.016*Math.sin(a));
    }
    part(fruit,"stem",new CylinderGeometry(.005,.008,.023,12),0x497631,0,.067,0);
    return fruit;
  }
  const red=pepper("pepper",0xc83821),gold=pepper("goldPepper",0xffb526);
  const anchors=new Map([[red,red.position.clone()],[gold,gold.position.clone()]]);
  function draw(time){
    const {right,left,grams}=measureState(time);
    for(const [fruit,q] of [[red,right],[gold,left]]){
      fruit.position.set(q.x,q.y,q.z);
      anchors.get(fruit).copy(fruit.position);
      fruit.rotation.y=fruit===red?q.yaw:-q.yaw;
    }
    const display=String(grams).padStart(3);
    segments.forEach((bars,i)=>bars.forEach((bar,j)=>{
      bar.visible=Boolean(digits[display[i]] & (1<<j));
    }));
  }

  draw(0);
  const required=[root,...root.children,...red.children,...gold.children]
    .filter(item=>item.name!=="segment")
    .map(item=>({item,parent:item.parent,anchor:anchors.get(item) ?? item.position.clone()}));
  const keys=["island","board","scale","pepper","goldPepper"];
  let active=null;
  function reserve(hero,{leftBusy=false,rightBusy=false,obstacles=[]}={}){
    // Obstacles are supplied in the station's local approach frame.
    const ready=()=>required.every(({item,parent,anchor})=>item.parent===parent &&
      (item===root || item.visible) && item.position.equals(anchor)) &&
      !obstacles.some(({x,z,radius})=>Math.hypot(Math.max(0,Math.abs(x-.3)-.3),
        Math.max(0,Math.abs(z)-.43))<=radius);
    if(active || leftBusy || rightBusy || !["Dorian","Vesper"].includes(hero) ||
      !ready() || keys.some(key=>occupied.has(key)))return null;
    const ticket={hero,draw(time){
      if(active!==ticket)return false;
      if(!ready() || keys.some(key=>occupied.get(key)!==ticket)){
        ticket.release();
        return false;
      }
      draw(time);
      return true;
    },release(){
      if(active!==ticket)return;
      active=null;
      for(const key of keys)if(occupied.get(key)===ticket)occupied.delete(key);
      root.visible=false;
      draw(0);
    }};
    active=ticket;
    for(const key of keys)occupied.set(key,ticket);
    root.rotation.y=hero==="Vesper"?Math.PI:0;
    root.visible=true;
    draw(0);
    return ticket;
  }
  return {reserve};
}
