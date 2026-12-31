import { batterPose,batterTake } from "./batter-motion.mjs";
import { seasonPose,seasonTake } from "./season-motion.mjs";

export const cookLanes=[-.65,.65];
const rise=(t,a,b)=>{const u=Math.max(0,Math.min(1,(t-a)/(b-a)));return u*u*(3-2*u);};
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));

export function cookTogetherTake(swapped=false,reply="accept"){
  return {title:"Cook alongside a partner",swapped,reply,duration:reply==="decline"?3.2:12,
    cues:reply==="decline"?[[.9,"Offer"],[2,"Decline"],[3.2,"Rest"]]:
      [[1.4,"Agree on tasks"],[4,"Prepare"],[7.7,"Mix and season"],[10.8,"Set utensils down"],[12,"Rest"]]};
}
export function cookTask(take,role){
  return (!!role!==!!take.swapped)?"season":"batter";
}
export function cookTime(time,take,role){
  const task=cookTask(take,role),duration=task==="batter"?batterTake.duration:seasonTake.duration;
  return take.reply==="decline"?0:Math.max(0,Math.min(duration,time-(role?1.35:.85)));
}
export function cookTogetherPose(time,role,take=cookTogetherTake()){
  const t=Math.max(0,Math.min(take.duration,time));
  const task=cookTask(take,role),local=cookTime(t,take,role);
  const p=(task==="batter"?batterPose:seasonPose)(local,role);
  // Look towards the neighbor before reaching and after releasing both tools.
  const look=take.reply==="decline"?hold(t,.13,.62,1.7,2.75):
    hold(t,.04,.35,.58,1.05)+hold(t,11.35,11.58,11.72,12);
  const decline=take.reply==="decline";
  const shake=decline&&role?.23*hold(t,.7,.96,1.65,1.95)*Math.sin((t-.7)*2*Math.PI/1.06):0;
  const nod=decline?(role?0:.11*hold(t,1.65,1.95,2.15,2.54)):.086*look;
  return {...p,id:"cookTogether",t,end:take.duration,together:true,offset:cookLanes[role],
    turn:p.turn+(role?1:-1)*.58*look+shake,nod:p.nod+nod,
    face:{...p.face,blink:decline?hold(t,.9,1.01,1.06,1.18):p.face.blink,smile:p.face.smile+(decline?.06:.20)*look,
      brow:p.face.brow+.12*look}};
}
