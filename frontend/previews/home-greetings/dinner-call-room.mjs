import { CylinderGeometry,Group,Mesh,MeshStandardMaterial,SphereGeometry } from "three";
import { setPlacesLayout } from "./set-places-room.mjs";
import { setPlacesTake,tablePosition,settingTop } from "./set-places-motion.mjs";
import { dinnerCallTake,dinnerGap,dinnerTableZ,dinnerHeroes } from "./dinner-call-motion.mjs";

// Stationary family-style platter at the table end. Its footprint is
// outside each setting (seat centers stop 0.47 m from the end).
function servingMeal(root,tb){
  const dish=new Group();dish.name="serving meal";root.add(dish);
  dish.position.set(tb.x,settingTop,tb.z+tb.halfLength-.16);
  function mesh(name,geometry,color,x,y,z){
    const o=new Mesh(geometry,new MeshStandardMaterial({color,roughness:.63}));
    o.name=name;o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;dish.add(o);return o;
  }
  mesh("serving platter",new CylinderGeometry(.127,.114,.024,48),0xe7e1cf,0,.012,0);
  const food=mesh("roast",new SphereGeometry(.075,24,12),0xab6936,0,.055,0);
  food.scale.set(1,.52,.72);
  for(let i=0;i<7;i++){
    const a=i*Math.PI*2/7;
    const veg=mesh("vegetable",new SphereGeometry(.02,12,8),i%2?0xd88634:0x728a45,
      Math.cos(a)*.094,.036,Math.sin(a)*.094);
    veg.scale.y=.75;
  }
  return dish;
}

// The table is fully set before the call. No new plate or drink appears
// during the invitation, and no guest is teleported or seated.
export function dinnerCallRoom(scene,claims=new Map()){
  const cache=new Map();let pending=null,active=null;
  function station(places){
    if(!cache.has(places)){
      const take=setPlacesTake(places,places-1),s=setPlacesLayout(scene,take),tb=tablePosition(take);
      s.draw(take.duration);
      s.root.name="dinner call "+places;
      s.root.rotation.y=-Math.PI/2;s.root.position.set(tb.z,0,dinnerTableZ-tb.x);
      // The last chair is no longer pulled out; the host stands in the aisle.
      s.root.getObjectByName("chair "+(places-1)).position.x=-.35;
      servingMeal(s.root,tb);
      const anchors=[];s.root.traverse(item=>anchors.push({item,parent:item.parent,position:item.position.clone(),rotation:item.quaternion.clone()}));
      cache.set(places,{...s,anchors});
    }
    return cache.get(places);
  }
  function offer(take,conditions={}){
    if(pending||active)return null;
    const {places,host}=dinnerCallTake(take.places,take.host,take.reply);
    const s=station(places),guest=dinnerHeroes[1-host];
    const actorKeys=dinnerHeroes.map(name=>"dinner:actor:"+name);
    const seatKey=i=>"dinner:seat:"+i;
    const ready=()=>conditions.mealReady!==false&&conditions.available!==false
      && dinnerHeroes.every(name=>conditions[name]?.available!==false&&!conditions[name]?.leftBusy&&!conditions[name]?.rightBusy)
      && !(conditions.obstacles??[]).some(({x,z,radius})=>[-dinnerGap,dinnerGap].some(cx=>
        Math.hypot(Math.max(0,Math.abs(x-cx)-.37),Math.max(0,Math.abs(z)-.60))<=radius))
      && s.anchors.every(({item,parent,position,rotation})=>item.parent===parent&&item.position.equals(position)&&item.quaternion.equals(rotation)&&(item===s.root||item.visible));
    const seatAvailable=(i,owner)=>!conditions.occupiedSeats?.has(i)&&(!claims.has(seatKey(i))||claims.get(seatKey(i))===owner);
    const seat=()=>Array.from({length:places},(_,i)=>i).find(i=>seatAvailable(i));
    if(!ready()||seat()===undefined||claims.has("table")||actorKeys.some(k=>claims.has(k)))return null;
    function reply(responder,accepted){
      if(pending!==invite||responder!==guest)return null;
      pending=null;
      const index=seat();
      if(!ready()||index===undefined||claims.has("table")||actorKeys.some(k=>claims.has(k)))return null;
      const keys=[...actorKeys,...(accepted?["table",seatKey(index)]:[])];
      const ticket={seat:accepted?index:null,
        draw(){
          if(active!==ticket)return false;
          if(!ready()||keys.some(k=>claims.get(k)!==ticket)||(accepted&&!seatAvailable(index,ticket))){
            ticket.release();return false;
          }
          return true;
        },
        release(){
          if(active!==ticket)return;
          active=null;s.root.visible=false;
          for(const k of keys)if(claims.get(k)===ticket)claims.delete(k);
        }};
      for(const key of keys)claims.set(key,ticket);
      active=ticket;s.root.visible=true;return ticket;
    }
    const invite={accept:responder=>reply(responder,true),decline:responder=>reply(responder,false),
      cancel(){if(pending===invite)pending=null;}};
    pending=invite;return invite;
  }
  return {offer};
}
