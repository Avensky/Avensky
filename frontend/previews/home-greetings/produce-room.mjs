import { BoxGeometry, CylinderGeometry, Group, LatheGeometry, Mesh, MeshStandardMaterial, SphereGeometry, Vector2 } from "three";
import { island } from "./fridge-motion.mjs";
import { boardTop, pepperRadius, produceState, tapX, tapZ } from "./produce-motion.mjs";

// The island uses the Loft 13 inventory bounds. The sink insert, produce
// and sensor tap are preview fixtures in the actor's local +X direction.
export function produceRoom(scene,occupied=new Map()){
  const root=new Group(),fruit=new Group(),tap=new Group();
  scene.add(root);
  root.add(fruit,tap);
  root.visible=false;
  function part(parent,name,geometry,color,x,y,z){
    const obj=new Mesh(geometry,new MeshStandardMaterial({color,roughness:.49}));
    obj.name=name;
    obj.position.set(x,y,z);
    obj.castShadow=obj.receiveShadow=true;
    parent.add(obj);
    return obj;
  }
  const box=(name,x,y,z,w,h,d,color)=>part(root,name,new BoxGeometry(w,h,d),color,x,y,z);
  const pipe=(x,y,z,r,h)=>part(tap,"tap",new CylinderGeometry(r,r,h,32),0xc9a469,x,y,z);
  const h=island.height,front=.245,back=front+island.width,stone=0xe4d4b9;
  box("base",front+island.width/2,(h-.142)/2,0,island.width-.06,h-.142,island.length-.06,0x87573b);
  for(const s of [-1,1]){
    const width=island.length/2-.22;
    box("counter",front+island.width/2,h-.071,s*(.22+width/2),island.width,.142,width,stone);
  }
  box("rim",front+.028,h-.071,0,.056,.142,.44,stone);
  box("back",(.68+back)/2,h-.071,0,back-.68,.142,.44,stone);
  box("basin",.4905,h-.129,0,.379,.026,.44,0x819a9b);
  part(root,"drain",new CylinderGeometry(.034,.034,.004,24),0x3d5558,tapX,h-.114,tapZ);
  box("board",.445,(h+boardTop)/2,.369,.344,boardTop-h,.265,0xcb915e);
  pipe(.72,(h+1.243)/2,tapZ,.019,1.243-h);
  pipe((tapX+.72)/2,1.235,tapZ,.016,.72-tapX).rotation.z=Math.PI/2;
  pipe(tapX,1.211,tapZ,.016,.05);
  const water=pipe(tapX,1,tapZ,.008,1);
  water.name="stream";
  water.material.color.setHex(0x91e3f2);
  water.material.transparent=true;
  water.material.opacity=.7;
  water.castShadow=false;
  const profile=[[0,-.06],[.021,-.06],[.03,-.054],[pepperRadius,-.045],
    [pepperRadius,.045],[.03,.055],[.019,.06],[0,.055]].map(([x,y])=>new Vector2(x,y));
  part(fruit,"pepper",new LatheGeometry(profile,48),0xbf3522,0,0,0);
  for(let i=0;i<4;i++){
    const a=Math.PI*i/2;
    part(fruit,"crown",new SphereGeometry(.014,16,12),0xca3b22,.016*Math.cos(a),.047,.016*Math.sin(a));
  }
  part(fruit,"stem",new CylinderGeometry(.003,.006,.024,12),0x598743,0,.066,0).rotation.z=-.24;
  const drops=Array.from({length:8},()=>{
    const drop=new Mesh(new SphereGeometry(.0035,10,8),water.material);
    drop.scale.y=2.1;
    root.add(drop);
    return drop;
  });
  function draw(t){
    const q=produceState(t);
    fruit.position.set(q.x,q.y,q.z);
    fruit.rotation.y=q.yaw;
    water.visible=q.flow>0;
    water.scale.y=(1.186-q.y-.055)*q.flow;
    water.position.y=1.186-water.scale.y/2;
    drops.forEach((drop,i)=>{
      // Detached drops fall from their emission point, even when scrubbing.
      const dt=q.t-3.19-i*.043,age=dt%.32;
      const born=q.t-age;
      drop.visible=dt>=0 && born<5.27;
      if(!drop.visible)return;
      const source=produceState(born),y=source.y-.059-4.905*age*age;
      drop.visible=y>h-.109;
      drop.position.set(source.x+.017*Math.cos(i*2),y,source.z+.017*Math.sin(i*2));
    });
  }
  const required=[root,...root.children,...tap.children,...fruit.children]
    .map(item=>[item,item.parent]);
  const keys=["island","basin","tap","pepper","board"];
  let active=null;
  function reserve(hero,{busyHand=false,obstacles=[]}={}){
    const ready=()=>required.every(([item,parent])=>item.parent===parent);
    if(!["Dorian","Vesper"].includes(hero) || active || busyHand ||
      !ready() || keys.some(k=>occupied.has(k)))return null;
    // Keep the board and the hand's swept path clear in island coordinates.
    if(obstacles.some(({x,z,radius})=>Math.hypot(Math.max(0,Math.abs(x-.425)-.195),
      Math.max(0,Math.abs(z-.218)-.29))<=radius))return null;
    const ticket={hero,draw(t){
      if(active!==ticket)return false;
      if(!ready() || keys.some(k=>occupied.get(k)!==ticket)){
        ticket.release();
        return false;
      }
      draw(t);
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
