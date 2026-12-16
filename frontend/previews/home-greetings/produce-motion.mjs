import { island } from "./fridge-motion.mjs";

export const produceTake={title:"Wash produce",solo:true,duration:8.4,
  cues:[[1.28,"Reach"],[1.65,"Grip"],[2.25,"Lift"],[3.05,"Under tap"],
    [4.92,"Turn pepper"],[5.63,"Drain"],[6.67,"Set down"],[7.12,"Release"],[8.4,"Rest"]]};
export const boardTop=island.height+.023, pepperRadius=.033, tapX=.46, tapZ=.041;
function rise(t,a,b){
  const x=Math.min(1,Math.max(0,(t-a)/(b-a)));
  return x*x*(3-2*x);
}
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));

export function produceState(time){
  const t=Math.max(0,Math.min(produceTake.duration,time));
  const lift=hold(t,1.73,2.29,6.09,6.67),over=hold(t,2.21,3.04,5.43,6.19);
  const rinse=hold(t,3.04,3.48,4.69,5.19);
  const sweep=rinse*Math.sin((t-3.1)*5);
  const grip=hold(t,1.28,1.65,6.76,7.12);
  return {t,grip,over,lift,wrap:hold(t,.79,1.28,7.12,7.61),
    x:.38+(tapX-.38)*over+.012*sweep,
    y:boardTop+.06+.138*lift-.036*over+.012*sweep,
    z:.29+(tapZ-.29)*over+.009*sweep,
    yaw:-.44+.49*over+.24*sweep,
    flow:hold(t,3.05,3.21,4.9,5.07),
    owner:t<1.73 || t>=6.67?"board":"right"};
}

export function producePose(time,role){
  const produce=produceState(time),{t,over,grip}=produce;
  const active=hold(t,.05,1.22,7.18,8.35),low=active*(1-produce.lift);
  return {id:"produce",t,role,end:produceTake.duration,produce,grip,active,gap:role?-.061*over:.052*low-.03*over,offset:0,
    feet:[[0,0,0],[0,0,0]],start:0,squat:role?.085*active-.043*produce.lift:.072*active+.04*low,
    bow:.21*active+.11*low,pitch:.69*active+.15*low,turn:-.52*active+.42*over,
    nod:.06*hold(t,5.12,5.33,5.39,5.68),
    face:{smile:.08+.2*hold(t,4.88,5.38,6.7,8.24),brow:.16*hold(t,.4,1.31,1.7,2.32),
      blink:hold(t,.28,.38,.42,.55)+hold(t,4.9,5.01,5.04,5.2)+hold(t,7.24,7.33,7.38,7.51)}};
}

export function produceHand(p,right,rest,track){
  if(!right)return track(p.active,[[0,rest],[1,[.096,rest[1]+.03,.302,-1.19,.11,.13,.21,0]]]);
  const {t,grip,x,y,z,yaw}=p.produce;
  const side=(p.role?-.2567:-.361)+yaw;
  const radius=(p.role?.06074:.06622)+.028*(1-grip);
  const target=[x+radius*Math.sin(side)-.04*(1-grip),y,z+radius*Math.cos(side),
    p.role?.04:.105-.10*(1-grip),(p.role?.2:.17)+yaw,p.role?-.125:-.285,.12+.24*grip,0];
  const ready=[.189,1.056,.372,-.43,-.21,.05,.16,0];
  return track(t,[[.07,rest],[.76,ready],[1.28,target],[7.12,target],[7.64,ready],[8.33,rest]]);
}
