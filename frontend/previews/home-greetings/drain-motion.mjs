import { island } from "./fridge-motion.mjs";
import { roundGrip } from "./measure-motion.mjs";
import { panPoint } from "./flip-motion.mjs";

export const drainTake={title:"Drain a pot",solo:true,duration:8,
  cues:[[1.62,"Grip handles"],[2.52,"Lift"],[3.54,"Tip away"],
    [4.88,"Drain"],[5.74,"Level"],[6.31,"Set down"],[6.85,"Release"],[8,"Rest"]]};
export const strainer={x:.409,y:island.height+.119,z:.224,radius:.117,
  bottom:-.095,top:.052,basin:island.height-.116};
function rise(t,a,b){
  const f=Math.min(1,Math.max(0,(t-a)/(b-a)));
  return f*f*(3-2*f);
}
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));

export function drainState(time){
  const t=Math.min(drainTake.duration,Math.max(0,time));
  const lift=hold(t,1.72,2.52,5.74,6.31);
  const tip=.46*hold(t,2.55,3.49,4.88,5.7)+.54*hold(t,3.49,4.63,4.88,5.7);
  const pan={x:strainer.x+.023*lift,y:strainer.y+.158*lift,tilt:-1.62*tip};
  const handle={x:pan.x,y:pan.y,yaw:-.32};
  const left={...handle,z:-strainer.z,grip:hold(t,1.02,1.4,6.47,6.85),
    wrap:hold(t,.53,1.02,6.85,7.34)};
  const right={...handle,z:strainer.z,grip:hold(t,1.23,1.62,6.36,6.75),
    wrap:hold(t,.73,1.23,6.75,7.25)};
  const gripFrame={...pan,tilt:pan.tilt*.45};
  return {t,pan,gripFrame,left,right,lift,tip,owner:lift>0?"both":"rack"};
}

export function drainPose(time,role){
  const drain=drainState(time),{t,lift,tip}=drain;
  const active=hold(t,.04,1.12,6.8,7.96),check=hold(t,4.55,4.86,4.94,5.31);
  return {id:"drain",t,role,end:drainTake.duration,drain,active,offset:0,
    feet:[[0,0,0],[0,0,0]],start:0,
    gap:(role?-.028:.004)*active,squat:(role?.057:.079)*active-.035*lift,
    bow:.251*active-.062*lift+.022*tip,pitch:.69*active-.18*lift+.04*tip,
    turn:.15*hold(t,.08,.67,.93,1.62),nod:.057*check,
    face:{smile:.06+.17*hold(t,4.72,5.2,6.7,7.94),brow:.14*check,
      blink:hold(t,.29,.39,.43,.56)+hold(t,4.63,4.74,4.78,4.91)}};
}

export function drainHand(p,right,rest,track){
  const {t}=p.drain,target=roundGrip(p.role,right,right?p.drain.right:p.drain.left);
  const ready=[.206,1.072,.335,-.39,-.15,.06,.16,0];
  return right?track(t,[[.21,rest],[.73,ready],[1.23,target],[6.75,target],[7.25,ready],[7.86,rest]])
    :track(t,[[.03,rest],[.53,ready],[1.02,target],[6.85,target],[7.34,ready],[7.98,rest]]);
}

// Sample the outlet at emission so a scrub or rewind reproduces the falling arc.
export function drainDrop(t,age){
  const release=t-age,flow=hold(release,3.02,3.5,4,4.72);
  if(!flow)return null;
  const {pan}=drainState(release);
  const [x,y]=panPoint(pan,.13,.052);
  return {x:x+.14*age,y:y-.36*age-4.905*age*age,radius:.01*flow};
}
