import { brushFrame } from "./basin-motion.mjs";
import { seasonTake, seasonPose } from "./season-motion.mjs";
import { boardTop } from "./produce-motion.mjs";

export const tasteDuration=8.4;
export const tasteTake={title:"Taste and adjust",solo:true,duration:tasteDuration+seasonTake.duration,
  cues:[[1.18,"Reach"],[1.6,"Grip spoon"],[3.45,"Raise sample"],[4.21,"Taste"],
    [5.32,"Consider"],[6.8,"Rest spoon"],[7.22,"Release"],[8.4,"Check seasoning"],
    ...seasonTake.cues.map(([t,label])=>[t+tasteDuration,label])]};
export const spoonDock=[.41,boardTop+.105,.316],spoonLength=.155;
function rise(t,a,b){
  const u=Math.max(0,Math.min(1,(t-a)/(b-a)));
  return u*u*(3-2*u);
}
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));
const blend=(a,b,k)=>a.map((v,i)=>v+(b[i]-v)*k);

export function tasteState(time,role){
  const t=Math.min(tasteDuration,Math.max(0,time)),elapsed=Math.min(t,tasteDuration-t);
  const grip=rise(elapsed,1.18,1.54),lift=rise(elapsed,1.63,2.35);
  const raise=hold(t,2.26,3.13,5.09,6.14),sip=hold(t,3.04,3.56,4.14,4.75);
  const angles=blend(blend([.1,.05,Math.PI/2],[.57,.61,1.56],raise),[.92,.89,1.36],sip);
  const {shaft,center:offset}=brushFrame([0,0,0,...angles]);
  const lip=role?[.10145,1.5014,0]:[.1412,1.6014,0];
  const contact=lip.map((v,i)=>v-spoonLength*shaft[i]);
  const high=[.396,role?1.325:1.419,.218];
  const center=blend(blend(blend(spoonDock,[.41,1.18,.316],lift),high,raise),contact,sip);
  const tip=center.map((v,i)=>v+spoonLength*shaft[i]);
  return {t,elapsed,grip,lift,raise,sip,angles,center,tip,shaft,offset,
    sample:1-rise(t,3.66,4.04),owner:elapsed<1.63?"rest":"right"};
}

// Move the Hands view from the spoon to the mouth and ease across to the mill.
export function tasteView(time,side){
  const near=hold(time,1.68,3.41,4.2,6.72);
  const mill=rise(time,7.29,tasteDuration+.32);
  const focus=blend([.4*side,1.02,.254*side,.233,.29],
    [.21*side,side===1?1.566:1.47,.084*side,.194,.274],near);
  return blend(focus,[.414*side,1.075,-.042*side,.264,.353],mill);
}

export function tastePose(time,role){
  if(time>=tasteDuration)return seasonPose(time-tasteDuration,role);
  const taste=tasteState(time,role),{t,elapsed,grip,lift,raise,sip}=taste;
  const active=rise(elapsed,.04,1.14),low=active-lift,check=hold(t,4.56,4.95,5.16,5.68);
  return {id:"taste",t,role,end:tasteDuration,taste,active,grip,offset:0,gap:0,
    feet:[[0,0,0],[0,0,0]],start:0,squat:.057*low,
    bow:.28*low+.12*(lift-raise),pitch:.74*low+.48*(lift-raise)+.22*(raise-sip),
    turn:-.41*low-.16*(lift-raise),nod:.09*check,
    face:{smile:.07+.13*check,brow:.25*check+.12*raise,
      blink:hold(t,.3,.4,.45,.6)+hold(t,3.7,3.87,4,4.24)+hold(t,6.28,6.39,6.45,6.58)}};
}

export function tasteHand(p,right,rest,track){
  if(!right)return rest;
  const {elapsed,grip,center,offset,angles}=p.taste;
  // Match the fitted narrow spoon pinch. Open away from the shaft.
  const [a,b,r]=angles,{sin,cos}=Math;
  const along=[cos(a)*cos(b),sin(a),-cos(a)*sin(b)];
  const normal=[sin(a)*cos(b)*sin(r)-sin(b)*cos(r),-cos(a)*sin(r),
    -sin(a)*sin(b)*sin(r)-cos(b)*cos(r)];
  const forward=(p.role?.0175:.0125)+.043*(1-grip);
  const inward=(p.role?.02575:.0225)+.04*(1-grip);
  const palm=center.map((x,i)=>x-offset[i]-forward*along[i]-inward*normal[i]);
  const target=[...palm,...angles,.05+((p.role?.81:.72)-.05)*grip,0];
  return track(elapsed,[[.04,rest],[.63,[.227,1.112,.356,-.27,-.09,.63,.12,0]],
    [1.18,target]]);
}
