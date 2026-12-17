import {CylinderGeometry,DoubleSide,Group,Mesh,MeshStandardMaterial,SphereGeometry,TorusGeometry} from "three";
import {dishRadius,dishTop,dishStart,dishHeroes,passDishTake,passDishState} from "./pass-dish-motion.mjs";
export function passDishRoom(scene,cafeTable,claims=new Map()){
  const root=new Group(),table=new Group(),dish=new Group();
  root.name="dish passing setting";dish.name="shared serving dish";root.visible=false;
  scene.add(root);root.add(table,dish);cafeTable(table,false,.79);
  function mesh(parent,name,geo,color,x,y,z){
    const m=new Mesh(geo,new MeshStandardMaterial({color,roughness:.64}));
    m.name=name;m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;parent.add(m);return m;
  }
  // The ceramic serving dish has a low foot and outward-turned rim.
  mesh(dish,"dish foot",new CylinderGeometry(.095,.09,.012,48),0xc7c6b9,0,.796,0);
  mesh(dish,"dish base",new CylinderGeometry(.106,.095,.017,48),0xe4dfd1,0,.8105,0);
  const rim=mesh(dish,"dish rim",new CylinderGeometry(dishRadius,.106,dishTop-.819,48,1,true),0xe4dfd1,0,(dishTop+.819)/2,0);
  rim.material.side=DoubleSide;
  mesh(dish,"rounded lip",new TorusGeometry(dishRadius,.003,8,48),0xe4dfd1,0,dishTop,0).rotation.x=Math.PI/2;
  for(let i=0;i<5;i++){
    const a=i*Math.PI*2/5,m=mesh(dish,"food "+i,new SphereGeometry(1,20,12),i%2?0xc88b43:0x88a94e,.042*Math.cos(a),.842,.042*Math.sin(a));
    m.scale.set(.023,.023,.023);
  }
  // Separate place settings leave the central lane entirely open.
  for(const side of [-1,1]){
    const p=new Group();p.name="place "+side;root.add(p);
    p.position.set(.10*side,0,.257*side);
    mesh(p,"plate",new CylinderGeometry(.071,.065,.012,40),0xe4dfd1,0,.796,0);
  }
  const fixed=[];
  for(const child of root.children)if(child!==dish)child.traverse(o=>fixed.push([o,o.parent,o.position.clone(),o.quaternion.clone()]));
  dish.children.forEach(o=>fixed.push([o,o.parent,o.position.clone(),o.quaternion.clone()]));
  const keyList=["table","serving dish","dish:seat:0","dish:seat:1","dish:actor:Dorian","dish:actor:Vesper"];
  const expected=dish.position.clone(),orientation=dish.quaternion.clone();
  let pending=null,active=null;
  function offer(take,conditions={}){
    if(pending||active)return null;
    const {sender}=passDishTake(take.sender,take.reply);
    const receiver=dishHeroes[1-sender];
    const available=()=>conditions.available!==false&&conditions.dishReady!==false&&root.parent===scene&&dish.parent===root&&dish.visible
      &&root.position.lengthSq()===0&&root.rotation.x===0&&root.rotation.y===0&&root.rotation.z===0
      &&dish.position.equals(expected)&&dish.quaternion.equals(orientation)
      &&fixed.every(([o,parent,pos,rot])=>o.parent===parent&&o.visible&&o.position.equals(pos)&&o.quaternion.equals(rot))
      &&dishHeroes.every((name,i)=>conditions[name]?.available!==false&&!conditions[name]?.rightBusy&&!conditions[name]?.leftBusy&&!conditions.blockedSeats?.has(i))
      &&!(conditions.obstacles??[]).some(({x,z,radius})=>Math.hypot(Math.max(0,Math.abs(x)-dishStart),z)<=dishRadius+radius);
    if(!available()||keyList.some(k=>claims.has(k)))return null;
    function respond(name,reply){
      if(pending!==invite||name!==receiver)return null;
      pending=null;
      if(!available()||keyList.some(k=>claims.has(k)))return null;
      const spec=passDishTake(sender,reply);
      const keys=reply==="accept"?keyList:keyList.filter(k=>k.startsWith("dish:actor:"));
      const position=t=>{const s=passDishState(t,spec);dish.position.set(s.x,0,s.z);expected.copy(dish.position);dish.userData.owner=dishHeroes[s.owner];return s;};
      position(0);root.visible=true;
      const ticket={take:spec,draw(t){
        if(active!==ticket)return false;
        if(!available()||!root.visible||keys.some(k=>claims.get(k)!==ticket)){ticket.release();return false;}
        position(t);return true;
      },release(){
        if(active!==ticket)return;
        active=null;
        for(const k of keys)if(claims.get(k)===ticket)claims.delete(k);
        // The preview resets on selection. No in-world transfer, reward or
        // need is granted, and the dish was supported even on interruption.
        if(dish.position.equals(expected)&&dish.quaternion.equals(orientation)&&dish.parent===root)position(0);
        root.visible=false;
      }};
      active=ticket;for(const k of keys)claims.set(k,ticket);return ticket;
    }
    const invite={accept:name=>respond(name,"accept"),decline:name=>respond(name,"decline"),cancel(){if(pending===invite)pending=null;}};
    pending=invite;return invite;
  }
  return {offer};
}
