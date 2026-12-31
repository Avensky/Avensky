import { Group } from "three";
import { prepStation } from "./prep-station.mjs";
import { batterRoom } from "./batter-room.mjs";
import { seasonRoom } from "./season-room.mjs";
import { cookLanes,cookTask,cookTime } from "./cook-together-motion.mjs";

const heroes=["Dorian","Vesper"];
const claims=["island","board","bowl","whisk","batter","dish","mill","peppercorns","cook lane 0","cook lane 1"];

// Preview reservations only: no server state, inventory mutation or reward.
export function cookTogetherRoom(scene,occupied=new Map()){
  const {root}=prepStation(scene,null),island=root.getObjectByName("island");
  const lanes=cookLanes.map((z,role)=>{
    const group=new Group();
    group.name="cook lane "+role;
    group.position.z=z;
    root.add(group);
    const options={includeIsland:false,fixedHeading:0};
    const batter=batterRoom(group,new Map(),options);
    const season=seasonRoom(group,new Map(),false,options);
    return {group,batter,season,roots:{batter:group.children[0],season:group.children[1]}};
  });
  const anchors=[root,island,...lanes.map(l=>l.group)].map(item=>({item,parent:item.parent,position:item.position.clone(),rotation:item.quaternion.clone()}));
  let pending=null,active=null;
  function offer(hero,take,conditions={}){
    if(pending || active || !heroes.includes(hero))return null;
    const answerer=heroes.find(h=>h!==hero),choice={...take};
    const ready=()=>anchors.every(({item,parent,position,rotation})=>item.parent===parent&&item.position.equals(position)&&item.quaternion.equals(rotation)&&(item!==island||item.visible))
      && heroes.every(name=>conditions[name]?.available!==false&&!conditions[name]?.leftBusy&&!conditions[name]?.rightBusy)
      && !(conditions.obstacles??[]).some(({x,z,radius})=>cookLanes.some(lane=>
        Math.hypot(Math.max(0,Math.abs(x-.3)-.3),Math.max(0,Math.abs(z-lane)-.43))<=radius));
    function finish(responder,accepted){
      if(pending!==invite || responder!==answerer)return null;
      pending=null;
      if(!ready() || claims.some(key=>occupied.has(key)))return null;
      const selected=lanes.map((lane,role)=>({lane,role,task:cookTask(choice,role)}));
      const tickets=[];
      if(accepted){
        for(const {lane,task,role} of selected){
          const ticket=lane[task].reserve(heroes[role]);
          if(!ticket){for(const t of tickets)t.release();return null;}
          tickets.push(ticket);
        }
      }else for(const {lane,task} of selected)lane.roots[task].visible=true;
      const result={
        draw(time){
          if(active!==result)return false;
          if(!ready() || claims.some(key=>accepted?occupied.get(key)!==result:occupied.has(key))
            || tickets.some((ticket,role)=>!ticket.draw(cookTime(time,{...choice,reply:"accept"},role)))){
            result.release();
            return false;
          }
          return true;
        },
        release(){
          if(active!==result)return;
          active=null;
          for(const ticket of tickets)ticket.release();
          for(const {lane,task} of selected)lane.roots[task].visible=false;
          for(const key of claims)if(occupied.get(key)===result)occupied.delete(key);
          root.visible=false;
        }
      };
      active=result;
      if(accepted)for(const key of claims)occupied.set(key,result);
      root.visible=true;
      return result;
    }
    const invite={accept:responder=>finish(responder,true),decline:responder=>finish(responder,false),
      cancel(){if(pending===invite)pending=null;}};
    pending=invite;
    return invite;
  }
  return {offer};
}
