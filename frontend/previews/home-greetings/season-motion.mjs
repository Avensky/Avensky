import { boardTop } from "./produce-motion.mjs";
import { roundGrip } from "./measure-motion.mjs";

export const seasonTake={title:"Season a dish",solo:true,duration:10,
  cues:[[1.18,"Reach"],[1.63,"Grip mill"],[2.98,"Lift over dish"],[3.48,"Grip cap"],
    [5.94,"Grind pepper"],[6.42,"Release cap"],[7.97,"Set down"],[8.51,"Release mill"],[10,"Rest"]]};
export const dish={x:.456,z:0,top:boardTop+.041,radius:.132};
export const strokes=[3.57,4.37,5.17];
function rise(t,a,b){
  const u=Math.min(1,Math.max(0,(t-a)/(b-a)));
  return u*u*(3-2*u);
}
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));

export function seasonState(time){
  const t=Math.max(0,Math.min(seasonTake.duration,time));
  const lift=hold(t,1.67,2.29,7.34,7.96),over=hold(t,2.11,2.98,6.65,7.52);
  const twist=strokes.reduce((sum,a)=>sum+hold(t,a,a+.35,a+.38,a+.75),0);
  const sweep=hold(t,3.32,5.65,6.13,6.64);
  const x=.385+.055*over+.032*sweep,z=-.25*(1-over),base=boardTop+.143*lift;
  const left={x,z,y:base+.074,yaw:-.43+.41*over+.105*twist,
    grip:hold(t,1.18,1.59,8.07,8.51),wrap:hold(t,.61,1.18,8.51,9.07)};
  // With only the left hand on the mill the cap follows the barrel.
  // The rig mirrors left-hand yaw, so the relative twist uses their sum.
  const right={x,z,y:base+.204,yaw:-left.yaw-.14+.575*twist,
    grip:hold(t,3.03,3.47,6.03,6.42),wrap:hold(t,2.45,3.03,6.42,6.99)};
  return {t,lift,over,base,twist,right,left,owner:t<1.67||t>=7.96?"board":"left"};
}

// Reconstruct each grain from its release time so seeking never re-seasons the dish.
export function pepperGrain(time,index){
  const release=strokes[Math.floor(index/12)]+.05+.022*(index%12);
  if(time<release)return null;
  const {base,left}=seasonState(release),angle=index*2.4;
  const flight=Math.sqrt(2*(base-dish.top)/9.81),dt=Math.min(time-release,flight);
  const travel=(.16+.21*((index*7)%13)/12)*dt;
  return {x:left.x+travel*Math.cos(angle),z:left.z+travel*Math.sin(angle),
    y:Math.max(dish.top,base-4.905*dt*dt),landed:dt===flight};
}

export function seasonPose(time,role){
  const season=seasonState(time),{t,lift,over,twist}=season;
  const active=hold(t,.06,1.14,8.56,9.95),low=active-lift,check=hold(t,5.9,6.24,6.37,6.82);
  return {id:"season",t,role,end:seasonTake.duration,season,active,offset:0,
    feet:[[0,0,0],[0,0,0]],start:0,
    gap:role?-.042*over:.045*low-.004*over,squat:role?.081*active-.045*lift:.103*active-.056*lift,
    bow:.30*active-.126*lift+.008*twist,pitch:.785*active-.24*lift+.11*check,
    turn:.43*(active-over)-.025*twist,nod:.058*check,
    face:{smile:.07+.21*hold(t,5.8,6.4,8.29,9.84),brow:.17*check,
      blink:hold(t,.27,.37,.4,.55)+hold(t,3.25,3.34,3.39,3.51)+hold(t,6.43,6.54,6.58,6.71)}};
}

export function seasonHand(p,right,rest,track){
  const {t}=p.season,target=roundGrip(p.role,right,right?p.season.right:p.season.left);
  const ready=right?[.226,1.215,.28,-.25,-.13,.076,.18,0]:[.202,1.06,.35,-.43,-.19,.05,.16,0];
  return right?track(t,[[1.47,rest],[2.45,ready],[3.03,target],[6.42,target],[6.99,ready],[8.07,rest]])
    :track(t,[[.04,rest],[.61,ready],[1.18,target],[8.51,target],[9.07,ready],[9.96,rest]]);
}
