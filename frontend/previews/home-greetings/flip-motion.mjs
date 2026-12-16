import { boardTop } from "./produce-motion.mjs";
import { roundGrip } from "./measure-motion.mjs";

export const flipTake={title:"Flip a pancake",solo:true,duration:6.8,
  cues:[[1.62,"Grip pan"],[2.39,"Lift"],[2.94,"Slide forward"],[3.1,"Toss"],
    [3.44,"Flip"],[3.86,"Catch"],[4.55,"Check underside"],[5.06,"Set down"],
    [5.61,"Release"],[6.8,"Rest"]]};
export const skillet={x:.411,floor:boardTop+.015,gripY:.095,gripZ:.224};
export const pancake={radius:.064,half:.008,launch:3.1,land:3.44};
function rise(t,a,b){
  const f=Math.min(1,Math.max(0,(t-a)/(b-a)));
  return f*f*(3-2*f);
}
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));

function panAt(t){
  const lift=.084*hold(t,1.72,2.39,4.43,5.06);
  const dip=.027*hold(t,2.42,2.9,2.9,3.15);
  const flick=.078*hold(t,2.93,3.15,3.19,3.58);
  const tilt=.178*hold(t,2.96,3.14,3.14,3.39)-.061*hold(t,2.4,2.83,2.84,3.02);
  const x=skillet.x+.024*hold(t,2.31,2.88,2.91,3.19)-.031*hold(t,2.96,3.21,3.25,3.63);
  return {x,y:skillet.floor+lift-dip+flick,tilt};
}

// From floor-space to the cook's frame, including the rotation of the grips.
export function panPoint(pan,x,y){
  const c=Math.cos(pan.tilt),s=Math.sin(pan.tilt);
  return [pan.x+c*x-s*y,pan.y+s*x+c*y];
}
function onPan(t,pan){
  const slide=.045*rise(t,2.64,3.1);
  const [x,y]=panPoint(pan,t>=pancake.land?0:slide,pancake.half);
  return {x,y,angle:pan.tilt+(t>=pancake.land?Math.PI:0),airborne:false};
}

export function flipState(time){
  const t=Math.max(0,Math.min(flipTake.duration,time)),pan=panAt(t);
  const {launch,land}=pancake;
  let cake;
  if(t>launch && t<land){
    // Free flight between the moving pan's two contact points.
    const a=onPan(launch,panAt(launch)),b=onPan(land,panAt(land));
    const u=(t-launch)/(land-launch);
    cake={x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u+4.905*(t-launch)*(land-t),
      angle:a.angle+(b.angle-a.angle)*u,airborne:true};
  }else cake=onPan(t,pan);
  return {t,pan,cake,...skilletHands(t,pan),owner:pan.y>skillet.floor?"both":"hob"};
}

export function skilletHands(t,pan){
  const handle={x:pan.x,y:pan.y+skillet.gripY,yaw:-.32};
  const left={...handle,z:-skillet.gripZ,grip:hold(t,1.02,1.4,5.23,5.61),
    wrap:hold(t,.53,1.02,5.61,6.1)};
  const right={...handle,z:skillet.gripZ,grip:hold(t,1.23,1.62,5.12,5.51),
    wrap:hold(t,.73,1.23,5.51,6.01)};
  return {left,right};
}

export function flipPose(time,role){
  const flip=flipState(time),{t}=flip;
  const active=hold(t,.04,1.12,5.56,6.76),lift=hold(t,1.72,2.39,4.43,5.06);
  const follow=hold(t,2.87,3.25,3.29,3.71),check=hold(t,3.9,4.18,4.25,4.55);
  return {id:"flip",t,role,end:flipTake.duration,flip,active,offset:0,
    feet:[[0,0,0],[0,0,0]],start:0,
    gap:(role?-.028:.004)*active,squat:(role?.057:.079)*active-.028*lift,
    bow:.251*active-.074*lift-.024*follow,pitch:.69*active-.16*lift-.32*follow,
    turn:.15*hold(t,.08,.67,.93,1.62),nod:.066*check,
    face:{smile:.06+.22*hold(t,3.46,4.06,5.56,6.74),brow:.27*follow,
      blink:hold(t,.29,.39,.43,.56)+hold(t,4.37,4.47,4.51,4.67)}};
}

export function flipHand(p,right,rest,track){
  const take=p.plate ?? p.flip,{t}=take,target=roundGrip(p.role,right,right?take.right:take.left);
  const ready=[.206,1.072,.335,-.39,-.15,.06,.16,0];
  return right?track(t,[[.21,rest],[.73,ready],[1.23,target],[5.51,target],[6.01,ready],[6.62,rest]])
    :track(t,[[.03,rest],[.53,ready],[1.02,target],[5.61,target],[6.1,ready],[6.78,rest]]);
}

export function tiltGrip(pan,palm,along,normal){
  const c=Math.cos(pan.tilt),s=Math.sin(pan.tilt);
  [palm[0],palm[1]]=panPoint(pan,palm[0]-pan.x,palm[1]-pan.y);
  for(const v of [along,normal])[v[0],v[1]]=[c*v[0]-s*v[1],s*v[0]+c*v[1]];
}
