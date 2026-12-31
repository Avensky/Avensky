import { boardTop } from "./produce-motion.mjs";

export const measureTake={title:"Measure ingredients",solo:true,duration:11,
  cues:[[1.1,"Reach right"],[1.54,"Grip"],[3.65,"Weigh red pepper"],[4.09,"Release"],
    [5.5,"Check weight"],[6.6,"Reach left"],[7.04,"Grip"],[9.15,"Add second pepper"],
    [9.59,"Release"],[11,"Check total"]]};
export const scaleTop=boardTop+.038;
function rise(t,a,b){
  const x=Math.min(1,Math.max(0,(t-a)/(b-a)));
  return x*x*(3-2*x);
}
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));

function portion(t,side){
  const lift=hold(t,1.54,2.14,3.05,3.65),over=rise(t,1.99,3.2);
  return {t,lift,over,wrap:hold(t,.6,1.1,4.09,4.61),grip:hold(t,1.1,1.45,3.75,4.09),
    x:.38+.045*over,y:boardTop+.06+.13*lift+(scaleTop-boardTop)*over,
    z:side*(.29-.238*over),yaw:-.52+.56*over,
    owner:t<1.54?"board":t>=3.65?"scale":side>0?"right":"left"};
}

export function measureState(time){
  const t=Math.max(0,Math.min(measureTake.duration,time));
  return {t,right:portion(t,1),left:portion(t-5.5,-1),grams:t<4.1?0:t<9.6?120:255};
}

export function measurePose(time,role){
  const measure=measureState(time),{t,right,left}=measure;
  const active=hold(t,.06,1.1,9.75,10.94),lift=right.lift+left.lift;
  const look=q=>hold(q.t,0,1.05,1.99,3.32),near=look(right)+look(left);
  const read=q=>hold(q.t,3.9,4.33,4.54,5.23),check=read(right)+read(left);
  const blink=q=>hold(q.t,.21,.32,.36,.49)+hold(q.t,4.63,4.74,4.78,4.92);
  return {id:"measure",t,role,end:measureTake.duration,measure,active,offset:0,
    feet:[[0,0,0],[0,0,0]],start:0,
    gap:role?-.054*(active-near):.052*near-.02*(active-near),
    squat:role?.085*active-.032*lift:.07*active+.042*near,
    bow:.31*active-.09*lift,pitch:.8*active-.13*lift,
    turn:.49*(look(left)-look(right)),nod:.074*check,
    face:{smile:.07+.24*read(left),brow:.18*check,blink:blink(right)+blink(left)}};
}

export function measureHand(p,right,rest,track){
  const q=right?p.measure.right:p.measure.left;
  const {t}=q,target=roundGrip(p.role,right,q);
  return track(t,[[.04,rest],[.6,[.189,1.056,.372,-.43,-.21,.05,.16,0]],
    [1.1,target],[4.09,target],[4.61,[.223,1.109,.30,-.4,-.09,.1,.17,0]],[5.46,rest]]);
}

// Fitted palm centre and finger orientation for upright 66 mm grips.
export function roundGrip(role,right,{x,y,z,yaw,grip}){
  const loose=1-grip,side=(role?-.2567:right?-.355:-.18764)+yaw;
  const radius=(role?.06074:right?.06622:.067585)+.035*loose;
  return [x+radius*Math.sin(side)-.04*loose,y,Math.abs(z)+radius*Math.cos(side),
    role?.04:.105-.1*loose,(role?.2:.17)+yaw,role?-.125:-.285,.12+.24*grip,0];
}
