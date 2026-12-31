import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from "three";
import { island } from "./fridge-motion.mjs";
import { boardTop } from "./produce-motion.mjs";

// Kitchen takes share the same Loft 13 footprint and local claims.
export function prepStation(scene,surface="board",{includeIsland=true}={}){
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
  if(includeIsland){
  box("base",mid,(h-.142)/2,0,island.width-.06,h-.142,island.length-.06,0x87573b);
  box("island",mid,h-.071,0,island.width,.142,island.length,0xe4d4b9);
  }
  if(surface)box(surface,.445,(h+boardTop)/2,0,.344,boardTop-h,.81,surface==="hob"?0x20292f:0xc58d55);
  return {root,box,part};
}

export function reservePrep(root,occupied,items,required,draw,surface="board",clearPath=()=>true,fixedHeading){
  const keys=["island",surface,...items];
  let active=null;
  function reserve(hero,{leftBusy=false,rightBusy=false,obstacles=[]}={}){
    // Obstacles are supplied in the station's local approach frame.
    const ready=()=>clearPath(obstacles) && required.every(({item,parent,anchor,consumed})=>item.parent===parent &&
      (item===root || item.visible || consumed?.()) && item.position.equals(anchor)) &&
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
      draw(time,hero);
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
    root.rotation.y=fixedHeading ?? (hero==="Vesper"?Math.PI:0);
    root.visible=true;
    draw(0);
    return ticket;
  }
  return {reserve};
}
