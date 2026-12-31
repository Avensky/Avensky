// A single used tumbler moves from a side counter to a pre-extended upper
// dishwasher basket. The drawer is open before the take; no cycle starts.
import {rinseCupGeometry,rotateRinseGrip} from "./rinse-cup-motion.mjs";
const rise=(t,a,b)=>{const u=Math.max(0,Math.min(1,(t-a)/(b-a)));return u*u*(3-2*u);};
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));
const path=(t,keys)=>{let i=1;while(i<keys.length&&t>keys[i][0])i++;if(i===keys.length)return keys[i-1][1];const k=rise(t,keys[i-1][0],keys[i][0]);return keys[i-1][1].map((v,j)=>v+k*(keys[i][1][j]-v));};
export const dishwasherTake={title:"Load dishwasher",solo:true,duration:8.8,
  cues:[[1.45,"Grip used cup"],[2.15,"Lift"],[3.25,"Turn mouth down"],[4.55,"Lower into upper rack"],[5.35,"Release in rack"],[8.8,"Rest"]]};
const {radius,height,wall,top}=rinseCupGeometry;
const tilt=-2.15,rackFloor=.725,restY=rackFloor+height/2*Math.abs(Math.cos(tilt))+radius*Math.abs(Math.sin(tilt));
export const dishwasherGeometry={radius,height,wall,top,tilt,rackFloor,dock:[.35,top+height/2,.235],slot:[.455,restY,.015]};
export function dishwasherState(time){
  const t=Math.max(0,Math.min(time,dishwasherTake.duration)),g=dishwasherGeometry;
  const center=path(t,[[0,g.dock],[1.65,g.dock],[2.2,[.40,1.025,.21]],[2.9,[.455,1.025,.04]],
    [3.55,[.455,.96,.015]],[4.05,[g.slot[0],g.slot[1]-.052*Math.cos(g.tilt),g.slot[2]-.052*Math.sin(g.tilt)]],[4.85,g.slot]]);
  const angle=path(t,[[0,[0]],[2.75,[0]],[3.55,[g.tilt]]])[0];
  const grip=hold(t,1.06,1.45,5.05,5.48);
  return {t,center,tilt:angle,grip,owner:t<=1.65?"counter":t>=4.85?"upper rack":"right",
    label:t<1.06?"Reach":t<1.65?"Grip":t<2.75?"Lift":t<3.55?"Turn":t<4.85?"Lower":t<5.48?"Release":t<8.5?"Return":"Rest"};
}
export function dishwasherPose(time,role){
  const q=dishwasherState(time),{t}=q,active=hold(t,.08,1.18,5.48,8.45);
  const low=hold(t,3.55,4.85,5.48,7.35);
  return {id:"loadDishwasher",t,role,end:dishwasherTake.duration,dishwasher:q,active,gap:0,offset:0,start:0,
    cup:q.center,grip:q.grip,reach:hold(t,.5,1.10,5.48,6.7),feet:[[0,0,0],[0,0,0]],
    squat:(role?.112:.145)*active+(role?.085:.115)*low,bow:.32*active+.08*low,pitch:.65*active+.10*low,
    nod:.04*hold(t,4.85,5.10,5.50,5.80),face:{smile:.06+.13*hold(t,5.05,5.8,7.8,8.5),
      brow:.10*active,blink:hold(t,.30,.41,.46,.59)+hold(t,5.7,5.81,5.89,6.02)}};
}
// Unload reuses the fitted, reversible grip path through the locating tine.
// The state is independently authored: a clean cup begins supported in the
// rack, is rotated upright in the hand, then rests on the empty counter.
export const dishwasherUnloadTake={title:"Unload dishwasher",solo:true,duration:8.8,
  cues:[[2.42,"Approach open rack"],[3.75,"Grip clean cup"],[3.95,"Lift off tine"],[5.25,"Turn upright"],[7.15,"Set on counter"],[7.74,"Release"],[8.8,"Rest"]]};
export function dishwasherUnloadState(time){
  const t=Math.max(0,Math.min(time,dishwasherUnloadTake.duration));
  const motionTime=dishwasherUnloadTake.duration-t,q=dishwasherState(motionTime);
  return {...q,t,motionTime,label:t<2.42?"Reach rack":t<3.32?"Approach cup":t<3.95?"Grip":t<5.25?"Lift":t<6.05?"Turn upright":t<7.15?"Lower":t<7.74?"Release":t<8.68?"Return":"Rest"};
}
export function dishwasherUnloadPose(time,role){
  const q=dishwasherUnloadState(time),{t,motionTime}=q,p=dishwasherPose(motionTime,role);
  return {...p,id:"unloadDishwasher",t,dishwasher:q,
    face:{smile:.06+.13*hold(t,7.12,7.65,8.22,8.7),brow:.10*p.active,
      blink:hold(t,.36,.47,.52,.66)+hold(t,6.8,6.91,6.99,7.12)}};
}
export function dishwasherHand(p,right,rest,track){
  if(!right)return rest;
  const q=p.dishwasher,[x,y,z]=q.center,loose=1-q.grip;
  // The same fitted tumbler surface and opposed fingers as Rinse a cup;
  // angle the open palm away before the lift and withdrawal.
  const fit=p.role?[-.027766596,.008500815,.067080591,.040935532,.231758874,.050253280,.586279048]:[-.018,.008,.066,.105,.17,-.285,.36];
  const a=fit[3]-.10*loose,b=fit[4]-.04*loose,r=fit[5]-(p.role?.175253280*loose:0);
  const palm=[x+fit[0]-.02*loose,y+fit[1]+.015*loose,z+fit[2]+.035*loose],
    along=[Math.cos(a)*Math.cos(b),Math.sin(a),-Math.cos(a)*Math.sin(b)],
    normal=[Math.sin(a)*Math.cos(b)*Math.sin(r)-Math.sin(b)*Math.cos(r),-Math.cos(a)*Math.sin(r),
      -(Math.sin(a)*Math.sin(b)*Math.sin(r)+Math.cos(b)*Math.cos(r))];
  rotateRinseGrip(q,palm,along,normal);
  const aa=Math.asin(along[1]),bb=Math.atan2(-along[2],along[0]),
    rr=Math.atan2(-normal[1]/Math.cos(aa),-Math.sin(bb)*normal[0]-Math.cos(bb)*normal[2]);
  const contact=[...palm,aa,bb,rr,.12+(fit[6]-.12)*q.grip,0];
  const ready=[.20,1.03,.35,-.43,-.08,.13,.15,0];
  // Fixed world-space retract waypoint: lift above the rim before
  // bringing the wrist back beside the torso, not through the basket.
  const clear=[.43,1.03,.34,-.37,.06,.10,.13,0];
  return track(q.motionTime??q.t,[[.12,rest],[.62,ready],[1.06,contact],[5.48,contact],[6.38,clear],[7.18,ready],[8.55,rest]]);
}
