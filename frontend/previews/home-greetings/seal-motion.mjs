import { boardTop } from "./produce-motion.mjs";
import { roundGrip } from "./measure-motion.mjs";

export const sealTake={title:"Seal a container",solo:true,duration:6,
  cues:[[1.4,"Steady container"],[2.05,"Cover pump"],[2.96,"Pump"],
    [3.55,"Lock"],[4.22,"Check seal"],[4.96,"Release handle"],[6,"Rest"]]};
export const canister={x:.401,z:.061,top:boardTop+.161,travel:.026};
function rise(t,a,b){
  const f=Math.min(1,Math.max(0,(t-a)/(b-a)));
  return f*f*(3-2*f);
}
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));

export function sealState(time){
  const t=Math.min(sealTake.duration,Math.max(0,time));
  // The first stroke springs back. The second latches flush with the collar.
  const press=hold(t,2.09,2.5,2.61,2.95)+rise(t,3.04,3.5);
  const left={x:.385,y:boardTop+.11,z:-.177,yaw:-.32,
    grip:hold(t,1.02,1.4,4.58,4.96),wrap:hold(t,.53,1.02,4.96,5.45)};
  return {t,left,press,locked:t>=3.5,height:canister.top+canister.travel*(1-press),
    contact:t>=2 && t<=3.68};
}

export function sealPose(time,role){
  const seal=sealState(time),{t,press}=seal;
  const active=hold(t,.04,1.12,4.88,5.96),check=hold(t,3.93,4.2,4.31,4.62);
  return {id:"seal",t,role,end:sealTake.duration,seal,active,offset:0,
    feet:[[0,0,0],[0,0,0]],start:0,
    gap:(role?-.028:.017)*active,squat:(role?.057:.079)*active,
    bow:.251*active+.019*press*hold(t,2,2.09,3.68,4.01),pitch:.69*active+.06*check,
    turn:.21*hold(t,.08,.67,.93,1.62)-.13*hold(t,1.26,1.98,4.1,4.8),nod:.07*check,
    face:{smile:.06+.21*hold(t,3.6,4.15,5.05,5.97),brow:.18*check,
      blink:hold(t,.29,.39,.43,.56)+hold(t,3.65,3.75,3.79,3.93)}};
}

export function sealHand(p,right,rest,track){
  const {t,left,height}=p.seal;
  if(!right){
    const target=roundGrip(p.role,false,left),ready=[.206,1.072,.335,-.39,-.15,.06,.16,0];
    return track(t,[[.03,rest],[.53,ready],[1.02,target],[4.96,target],[5.45,ready],[5.98,rest]]);
  }
  const ready=[.22,1.154,.312,-.31,-.09,.53,.14,0];
  const cover=y=>[canister.x+.018,y,canister.z-.015,.234,.38,1.15,0,0];
  // Palm centre to fitted heel of the hand, with the thumb clear of the rim.
  const high=cover(1.14),target=cover(height+(p.role?.02956:.0364));
  return track(t,[[.29,rest],[.99,ready],[1.58,high],[2,target],[3.68,target],
    [4.07,high],[4.71,ready],[5.61,rest]]);
}
