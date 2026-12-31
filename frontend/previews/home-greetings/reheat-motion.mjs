import { island } from "./fridge-motion.mjs";

export const reheatTake={title:"Reheat a meal",solo:true,duration:8,
  cues:[[1.55,"Set time"],[2.83,"Start"],[3.55,"Hands down"],[6.64,"Meal warm"],[7.17,"Check display"],[8,"Rest"]]};
export const microwave={front:.45,depth:.39,width:.61,center:-.035,
  timer:{y:island.height+.278,z:.219},start:{y:island.height+.188,z:.219},
  face:.433,travel:.0045};
function rise(t,a,b){
  const u=Math.max(0,Math.min(1,(t-a)/(b-a)));
  return u*u*(3-2*u);
}
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));

export function reheatState(time){
  const t=Math.max(0,Math.min(reheatTake.duration,time));
  const timerPress=hold(t,1.34,1.48,1.6,1.76);
  const startPress=hold(t,2.61,2.76,2.88,3.04);
  // A short preview of an interlocked warming cycle; game time is unchanged.
  const heating=t>=2.76 && t<6.64;
  const progress=Math.min(1,Math.max(0,(t-2.76)/(6.64-2.76)));
  return {t,timerPress,startPress,heating,progress,doorClosed:true,warm:t>=6.64,
    selected:t>=1.48,seconds:t<1.48?0:t<2.76?30:Math.ceil(30*(1-progress)),
    rotation:progress*Math.PI*1.38};
}

export function reheatPose(time,role){
  const reheat=reheatState(time),{t}=reheat;
  const active=hold(t,.06,1.12,3.31,4.24),look=hold(t,.14,.7,3.05,3.73);
  const check=hold(t,5.89,6.43,7.16,7.93),watch=hold(t,3.64,4.41,5.4,6.3);
  return {id:"reheat",t,role,end:reheatTake.duration,reheat,active,offset:0,
    feet:[[0,0,0],[0,0,0]],start:0,gap:role?-.012*active:.032*active,
    squat:(role?.026:.058)*active+.018*check,
    bow:.20*active+.075*watch+.09*check,pitch:.39*look+.32*watch+.31*check,
    turn:-.18*look+.12*watch-.13*check,nod:.09*hold(t,6.64,6.85,6.99,7.24),
    face:{smile:.045+.24*hold(t,6.64,7.02,7.53,7.98),brow:.18*look+.08*watch,
      blink:hold(t,.3,.4,.45,.58)+hold(t,4.92,5.04,5.09,5.24)}};
}

export function reheatPoint(time){
  const t=Math.max(0,Math.min(reheatTake.duration,time));
  return hold(t,.56,1.23,3.1,3.77);
}
export function reheatHand(p,right,rest,track){
  if(!right)return rest;
  const {t,reheat,role}=p;
  if(t===reheatTake.duration)return rest;
  const press=(button,amount)=>{
    const a=button===microwave.timer ? .015 : -.12;
    return [microwave.face-(role?(button===microwave.timer ? .123 : .125):(button===microwave.timer ? .110 : .112))-.026*(1-amount)+microwave.travel*amount,
      button.y-(role?.004:.006),button.z+.014,a,.04,.30,.67,0];
  };
  const a=press(microwave.timer,reheat.timerPress),b=press(microwave.start,reheat.startPress);
  const clear=[.19,1.073,.32,-.43,-.16,.09,.16,0];
  const lower=[.23,1.006,.285,-.21,.02,.19,.48,0];
  return track(t,[[.08,rest],[.56,clear],[1.18,a],[1.78,a],[2.23,lower],
    [2.48,b],[3.04,b],[3.74,clear],[4.24,rest]]);
}
