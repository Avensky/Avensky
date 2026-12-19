import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, useState } from "react";
import type { Group } from "three";
import { YachtArrivalGuest } from "./YachtArrivalGuests";
import type { HubActor } from "../../game/hub/hubStore";
import { arrivalSampleAt, type YachtArrivalSite } from "../generation/yachtArrivalRehearsal";
import { useYachtArrivalPreview } from "../state/yachtArrivalPreview";
import { PieceModel } from "./LayoutMeshes";

/** Animation belongs to the editor scene alone. Dropping this component instantly
 * restores the two saved moorings and releases its locally posed character rigs. */
export function YachtArrivalPlayback({site}:{site:YachtArrivalSite}) {
  const boats=useRef<(Group|null)[]>([]), people=useRef<(Group|null)[]>([]);
  const actors=useRef<(HubActor|undefined)[]>([]);
  const [occupancy,setOccupancy]=useState({mask:0,detailed:false});
  const requested=useRef({mask:0,detailed:false}), elapsed=useRef(0);
  const invalidate=useThree(s=>s.invalidate);
  const revision=useYachtArrivalPreview(s=>s.seekRevision);
  useEffect(()=>{invalidate();},[invalidate,revision]);
  const lastRevision=useRef(-1);

  // Update presentation positions before HubCharacter samples their walking pose.
  useFrame((state,delta)=>{
    const preview=useYachtArrivalPreview.getState(), session=preview.session;
    if (session?.site!==site) return;
    const clock=session.clock;
    if (lastRevision.current===preview.seekRevision)
      clock.seconds=Math.min(site.duration,clock.seconds+Math.min(delta,.25));
    lastRevision.current=preview.seekRevision;
    const frame=arrivalSampleAt(site,clock.seconds);
    elapsed.current=clock.seconds;
    const lead=frame.guests.find(g=>g.slot===0);
    const camera=state.camera.position;
    const detailed=Boolean(lead && Math.hypot(lead.position[0]-camera.x,lead.position[1]+1-camera.y,lead.position[2]-camera.z)
      < (requested.current.detailed ? 12 : 9));
    const mask=frame.guests.reduce((bits,g)=>bits | (1<<g.slot),0);
    if (mask!==requested.current.mask || detailed!==requested.current.detailed) {
      requested.current={mask,detailed};
      setOccupancy(requested.current);
    }
    frame.boats.forEach((pose,i)=>{
      const group=boats.current[i];
      if (!group) return;
      group.visible=Boolean(pose);
      if (pose) { group.position.fromArray(pose.position); group.rotation.y=pose.yaw; }
    });
    for (const [slot,group] of people.current.entries()) {
      if (!group) continue;
      const pose=frame.guests.find(guest=>guest.slot===slot);
      group.visible=Boolean(pose);
      actors.current[slot]=pose ? {id:group.name,feet:pose.position,yaw:pose.yaw,speed:pose.speed,grounded:true} : undefined;
      if (pose) { group.position.fromArray(pose.position); group.rotation.y=pose.yaw; }
    }
    if (preview.status!==frame.status) useYachtArrivalPreview.setState({status:frame.status});
    if (!frame.finished) state.invalidate();
  },-20);
  return <group name="restaurant-yacht-arrival-rehearsal">
    {site.boats.map((item,i)=><group key={item.id} name={item.id+"-preview"}
      ref={group=>{boats.current[i]=group;}} position={item.position} rotation={[0,item.yaw*Math.PI/180,0]} scale={item.size}>
      <PieceModel item={item}/>
    </group>)}
    {[0,1,2,3].map(i=>{
      if (!(occupancy.mask & (1<<i))) return null;
      const actorId="restaurant-guest-"+site.id+"-"+i;
      return <group key={actorId} name={actorId} visible={false} scale={site.scale??1}
        ref={group=>{people.current[i]=group;}}>
        <YachtArrivalGuest slot={i} id={actorId} detailed={i===0 && occupancy.detailed && (site.scale??1)===1}
          readActor={()=>actors.current[i]} time={()=>elapsed.current}/>
      </group>;
    })}
  </group>;
}
