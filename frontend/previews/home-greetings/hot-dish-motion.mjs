import { island } from "./fridge-motion.mjs";
import { ovenGeometry } from "./oven-motion.mjs";
import { roundGrip } from "./measure-motion.mjs";

export const hotDishTake={title:"Take out a hot dish",solo:true,duration:7,
  cues:[[1.64,"Grip insulated handles"],[2.32,"Lift clear"],[3.78,"Draw out"],
    [4.89,"Lower onto trivet"],[5.59,"Release"],[7,"Rest"]]};
export const carrier={start:.555,end:.313,offset:.16,z:.208,handle:.112,
  trivet:island.height+.02,lip:.602,depth:.222};
function rise(t,a,b){
  const u=Math.max(0,Math.min(1,(t-a)/(b-a)));
  return u*u*(3-2*u);
}
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));

export function hotDishState(time){
  const t=Math.max(0,Math.min(hotDishTake.duration,time));
  const {start,end,z,handle,trivet}=carrier;
  const pull=rise(t,2.32,3.78),lower=rise(t,3.84,4.89);
  const x=start+(end-start)*pull;
  const bottom=ovenGeometry.rack+.045*rise(t,1.82,2.32)
    -(ovenGeometry.rack+.045-trivet)*lower;
  const grip={x,y:bottom+handle,yaw:-.32};
  const left={...grip,z:-z,grip:hold(t,1.12,1.48,5.23,5.59),
    wrap:hold(t,.55,1.12,5.59,6.14)};
  const right={...grip,z,grip:hold(t,1.26,1.64,5.06,5.45),
    wrap:hold(t,.68,1.26,5.45,6)};
  return {t,x,bottom,left,right,pull,lower,
    support:t<=1.82?"rack":t<4.89?"both":"trivet"};
}

export function hotDishPose(time,role){
  const oven=hotDishState(time),{t,pull,lower}=oven;
  const active=hold(t,.04,1.1,5.82,6.98),reach=active*(1-pull);
  const check=hold(t,4.83,5.19,5.27,5.6);
  return {id:"hotDish",t,role,end:hotDishTake.duration,oven,active,offset:0,
    feet:[[0,0,0],[0,0,0]],start:0,
    gap:(role?-.009:.015)*active-.041*reach,squat:(role?.034:.048)*active+.019*lower*active,
    bow:.169*active+.143*reach+.029*lower*active,pitch:(.49+.127*pull+.1*lower)*active,
    turn:.11*hold(t,.1,.49,.75,1.33)-.086*hold(t,3.3,3.69,3.82,4.33),
    nod:.047*check,face:{smile:.04+.22*hold(t,4.86,5.28,6.18,6.95),
      brow:.15*hold(t,1.58,2.16,3.49,4.46),
      blink:hold(t,.24,.34,.38,.51)+hold(t,5.17,5.27,5.32,5.46)}};
}

export function hotDishHand(p,right,rest,track){
  const {t,oven}=p;
  if(t===hotDishTake.duration)return rest;
  const target=roundGrip(p.role,right,right?oven.right:oven.left);
  const approach=[.298,1.098,.358,-.35,-.16,.07,.17,0];
  const release=[.175,1.035,.33,-.39,-.15,.06,.16,0];
  return right?track(t,[[.13,rest],[.68,approach],[1.26,target],[5.45,target],[6,release],[6.87,rest]])
    :track(t,[[0,rest],[.55,approach],[1.12,target],[5.59,target],[6.14,release],[7,rest]]);
}
