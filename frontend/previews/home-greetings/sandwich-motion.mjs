import { boardTop } from "./produce-motion.mjs";

export const sandwichTake={title:"Make a sandwich",solo:true,duration:7.6,
  cues:[[1.33,"Reach"],[1.83,"Grip roll"],[2.62,"Lift"],[3.65,"Align"],
    [4.41,"Set down"],[4.94,"Press"],[5.59,"Release"],[7.6,"Rest"]]};
export const roll={start:.48,end:.365,radius:.033,half:.095,height:.063};
export const rackTop=boardTop+.071, fillingTop=boardTop+.052;

function rise(t,a,b){
  const x=Math.min(1,Math.max(0,(t-a)/(b-a)));
  return x*x*(3-2*x);
}
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));

export function sandwichState(time){
  const t=Math.max(0,Math.min(sandwichTake.duration,time));
  const lift=hold(t,1.94,2.66,3.59,4.41),carry=rise(t,2.45,3.76);
  const grip=hold(t,1.33,1.83,5.16,5.59),press=hold(t,4.48,4.89,4.98,5.34);
  return {t,lift,carry,grip,press,wrap:hold(t,.77,1.33,5.59,6.17),
    x:roll.start+(roll.end-roll.start)*carry,
    y:rackTop+.112*lift+(fillingTop-rackTop)*carry-.004*press,
    owner:t<1.94?"rack":t<4.41?"both":"filling"};
}

export function sandwichPose(time,role){
  const sandwich=sandwichState(time),{t,grip,lift,carry,press}=sandwich;
  const active=hold(t,.08,1.25,5.74,7.46),near=active*carry;
  return {id:"sandwich",t,role,end:sandwichTake.duration,sandwich,grip,active,
    feet:[[0,0,0],[0,0,0]],start:0,offset:0,
    gap:role?-.056*(active-near):.002*active+.043*near,
    squat:(role?.085:.082)*active-.022*lift+(role?0:.025)*near,
    bow:.315*active-.075*lift+.026*press,pitch:.7*active+.12*near-.074*lift,
    turn:.08*hold(t,2.71,3.27,3.52,4.18),nod:.067*hold(t,5.41,5.79,5.88,6.27),
    face:{smile:.07+.27*hold(t,4.68,5.48,6.29,7.5),brow:.14*lift,
      blink:hold(t,.25,.36,.4,.54)+hold(t,4.5,4.61,4.65,4.78)+hold(t,6.6,6.71,6.75,6.88)}};
}

export function sandwichHand(p,right,rest,track){
  const {t,x,y,grip,carry}=p.sandwich;
  const loose=1-grip,angle=-.09-.13*carry;
  const side=(p.role?-.2567:right?-.361:-.18764)+angle;
  const radius=(p.role?.06074:right?.06622:.067585)+.047*loose;
  const target=[x+radius*Math.sin(side)-.03*loose,y+(p.role?.026:.037)+.024*loose,
    roll.half+radius*Math.cos(side),p.role?.04:.105-.1*loose,
    (p.role?.2:.17)+angle,p.role?-.125:-.285,.12+.24*grip,0];
  return track(t,[[.08,rest],[.77,[.235,1.129,.302,-.33,.16,.07,.17,0]],
    [1.33,target],[5.59,target],[6.24,[.21,1.089,.325,-.48,-.07,.09,.18,0]],
    [7.46,rest]]);
}
