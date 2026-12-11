import {liveDrivingMap} from "../../frontend/src/navigation/lanes/liveDrivingMap.ts";
import {laneDeck} from "../../frontend/src/navigation/lanes/viaductLaneSurface.ts";
import {panelSurvey} from "./viaduct-route-support.mjs";

export function gardensApproach(world) {
  const road="inner-viaduct-gardens-approach";
  const {lanes}=liveDrivingMap(world,"");
  const candidates=lanes.filter(l=>l.road===road && l.end.x>l.start.x &&
    l.start.y>40 && Math.abs(l.end.y-l.start.y)<0.01 && l.next.some(i=>lanes[i].road==="inner-viaduct-ring-0"));
  if(candidates.length!==2) throw Error("Review the outbound Gardens approach");
  const [lane]=candidates.sort((a,b)=>a.start.z-b.start.z);
  const {start,end}=lane;
  const dx=end.x-start.x, dz=end.z-start.z, length=Math.hypot(dx,dz);
  if(!(length>24)) throw Error("Short Gardens braking lane");
  const pose=[start.x+5*dx/length,start.y,start.z+5*dz/length,Math.atan2(dx,dz)];
  // Require the stopping corridor to lie on this lane's own flat deck.
  // The offsets bound a synthetic strip, independent of the wheel queries.
  const section=world.authored_layout.objects.find(o=>o.id===road);
  const height=panelSurvey(section,laneDeck(lane));
  for(let step=0;step<=64;step++) {
    for(const side of [-1.5,0,1.5]) {
      const x=pose[0]+(dx*step/4+dz*side)/length;
      const z=pose[2]+(dz*step/4-dx*side)/length;
      if(!(Math.abs(height(x,z)-start.y)<0.001)) throw Error("Missing Gardens braking deck at "+[x,z]);
    }
  }
  return {road,start,end,pose};
}
