import { BoxGeometry, CylinderGeometry, ExtrudeGeometry, Group, Mesh, MeshStandardMaterial,
  Shape, SphereGeometry } from "three";
import { island } from "./fridge-motion.mjs";
import { boardTop } from "./produce-motion.mjs";
import { fillingTop, rackTop, roll, sandwichState } from "./sandwich-motion.mjs";

// A dressed roll on the island with the top supported at its centre.
// Leave both ends clear of the rack so the fingers can curl below them.
export function sandwichRoom(scene,occupied=new Map()){
  const root=new Group(),top=new Group(),filling=new Group();
  scene.add(root);
  root.add(top,filling);
  root.visible=false;
  function part(parent,name,geometry,color,x,y,z){
    const mesh=new Mesh(geometry,new MeshStandardMaterial({color,roughness:.76}));
    mesh.name=name;
    mesh.position.set(x,y,z);
    mesh.castShadow=mesh.receiveShadow=true;
    parent.add(mesh);
    return mesh;
  }
  function box(parent,name,x,y,z,w,h,d,color){
    return part(parent,name,new BoxGeometry(w,h,d),color,x,y,z);
  }
  const h=island.height,mid=.245+island.width/2;
  box(root,"base",mid,(h-.142)/2,0,island.width-.06,h-.142,island.length-.06,0x87573b);
  box(root,"island",mid,h-.071,0,island.width,.142,island.length,0xe4d4b9);
  box(root,"board",.445,(h+boardTop)/2,0,.344,boardTop-h,.412,0xc58d55);
  for(const side of [-1,1]){
    box(root,"rail",roll.start,(rackTop+boardTop-.01)/2,side*.05,
      .06,rackTop-boardTop-.01,.012,0x73503a);
  }
  box(root,"rack",roll.start,rackTop-.005,0,.086,.01,.144,0xb27e48);

  function bread(parent,name,x,y,height,bevel){
    const path=new Shape(),r=roll.radius-bevel;
    path.absarc(0,-roll.half,r,Math.PI,2*Math.PI,false);
    path.absarc(0,roll.half,r,0,Math.PI,false);
    path.closePath();
    const geometry=new ExtrudeGeometry(path,{depth:height-2*bevel,curveSegments:24,
      bevelSize:bevel,bevelThickness:bevel,bevelSegments:5});
    geometry.rotateX(-Math.PI/2);
    part(parent,name,geometry,0xd49347,x,y+bevel,0);
  }
  const bottom=.026;
  bread(root,"bottom",roll.end,boardTop,bottom,.005);
  bread(top,"roll",0,0,roll.height,.002);
  const seed=new SphereGeometry(1,8,6);
  for(let i=0;i<26;i++){
    const grain=part(top,"sesame",seed,0xffe2a1,.019*Math.sin(i*4),roll.height,.008*i-.1);
    grain.scale.set(.0015,.0009,.003);
    grain.rotation.y=i*.71;
  }
  filling.position.set(roll.end,boardTop+bottom,0);
  const fillingHeight=fillingTop-filling.position.y;
  for(let i=-3;i<=3;i++){
    const leaf=part(filling,"lettuce",new SphereGeometry(1,18,8),i%2?0x6a9c39:0x8db640,
      0,.005,.031*i);
    leaf.scale.set(.038,.005,.022);
  }
  for(let i=-1;i<=1;i++){
    part(filling,"tomato",new CylinderGeometry(.034,.034,.011,36),0xc5432e,0,.0155,.079*i);
  }
  box(filling,"cheese",0,.0235,0,.075,.005,.23,0xffc04d);

  function draw(time){
    const q=sandwichState(time);
    top.position.set(q.x,q.y,0);
    // Only compress the filling once the bread is resting on it.
    filling.scale.y=1-.004*q.press/fillingHeight;
  }
  const required=[root,...root.children,...filling.children,top.getObjectByName("roll")]
    .map(item=>({item,parent:item.parent,anchor:item===top?null:item.position.clone()}));
  const keys=["island","board","rack","bottom","roll","lettuce","tomato","cheese"];
  let active=null;
  function reserve(hero,{leftBusy=false,rightBusy=false,obstacles=[]}={}){
    const ready=()=>required.every(({item,parent,anchor})=>item.parent===parent &&
      (item===root || item.visible) && (!anchor || item.position.equals(anchor))) &&
      !obstacles.some(({x,z,radius})=>Math.hypot(Math.max(0,Math.abs(x-.425)-.19),
        Math.max(0,Math.abs(z)-.25))<=radius);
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
