import { boardTop } from "./produce-motion.mjs";
import { roundGrip } from "./measure-motion.mjs";

export const boilTake={title:"Boil water",solo:true,duration:8.8,
  cues:[[1.1,"Reach"],[1.5,"Grip dial"],[2.11,"Heat on"],[2.56,"Release"],
    [3.86,"Simmer"],[5.35,"Rolling boil"],[6.24,"Reach"],[6.69,"Grip dial"],
    [7.24,"Heat off"],[7.7,"Release"],[8.8,"Rest"]]};
export const pot={x:.426,z:-.065,radius:.125,water:boardTop+.116,top:boardTop+.144};
export const dial={x:.378,y:boardTop+.068,z:.246,radius:.033};
function rise(t,a,b){
  const x=Math.max(0,Math.min(1,(t-a)/(b-a)));
  return x*x*(3-2*x);
}
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));

export function boilState(time){
  const t=Math.min(boilTake.duration,Math.max(0,time));
  // The second reach follows the dial back to off. Water cools on its own clock.
  const elapsed=Math.min(t,boilTake.duration-t),power=hold(t,1.56,2.11,6.69,7.24);
  const right={...dial,yaw:-.18-.56*power,grip:hold(elapsed,1.1,1.5,2.19,2.56),
    wrap:hold(elapsed,.59,1.1,2.56,3.07)};
  return {t,elapsed,power,right,boil:hold(t,2.45,4.57,6.91,8.45),
    steam:hold(t,3.02,4.95,7.36,8.8)};
}

// Independent deterministic plumes and surface bubbles, also when scrubbing.
export function boilParticle(q,i,vapor){
  const phase=(q.t*(vapor?.74+i%3*.08:1.73+i%5*.19)+i*.618034)%1;
  const a=i*2.4+phase*.36,d=(vapor?.042:.095)*Math.sqrt((i*17%43)/43);
  const size=(vapor?.009+.008*phase:.006+.002*(i%4))*
    Math.sin(phase*Math.PI)*(vapor?q.steam:q.boil);
  return {x:pot.x+d*Math.cos(a)+(vapor?.029*phase*phase+.009*Math.sin(a+phase*7):0),
    y:pot.water+(vapor?.21*phase:size*.21),z:pot.z+d*Math.sin(a),size};
}

export function boilPose(time,role){
  const boil=boilState(time),{t,elapsed}=boil;
  const active=hold(elapsed,.04,1.08,2.56,3.64),watch=hold(t,2.52,3.53,5.27,6.28);
  const check=hold(t,4.57,4.93,5.04,5.29);
  return {id:"boil",t,role,end:boilTake.duration,boil,active,offset:0,
    feet:[[0,0,0],[0,0,0]],start:0,gap:0,squat:(role?.099:.125)*active,
    bow:.269*active+.106*watch-.024*check,pitch:.69*active+.52*watch,
    turn:-.28*active+.083*watch,nod:.074*check,
    face:{smile:.06+.19*hold(t,4.65,5.15,5.79,6.48),brow:.21*check,
      blink:hold(t,.32,.42,.46,.58)+hold(t,4.01,4.12,4.15,4.27)+hold(t,7.87,7.96,8,8.13)}};
}

export function boilHand(p,right,rest,track){
  if(!right)return rest;
  const {elapsed,right:knob}=p.boil,target=roundGrip(p.role,true,knob);
  const ready=[.201,1.057,.365,-.42,-.14,.07,.16,0];
  return track(elapsed,[[.03,rest],[.59,ready],[1.1,target],[2.56,target],
    [3.07,ready],[3.68,rest]]);
}
