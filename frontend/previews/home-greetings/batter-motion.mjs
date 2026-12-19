import { boardTop } from "./produce-motion.mjs";
import { roundGrip } from "./measure-motion.mjs";

export const batterTake={title:"Mix batter",solo:true,duration:9,
  cues:[[1.4,"Steady bowl"],[1.86,"Grip whisk"],[2.35,"Lift"],
    [6.55,"Mix"],[7.04,"Settle whisk"],[7.53,"Release whisk"],[8,"Release bowl"],[9,"Rest"]]};
export const bowl={x:.399,z:.058,radius:.147,top:boardTop+.119,floor:boardTop+.012};
export const whiskLength=.194;
function rise(t,a,b){
  const x=Math.min(1,Math.max(0,(t-a)/(b-a)));
  return x*x*(3-2*x);
}
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));

export function batterState(time){
  const t=Math.max(0,Math.min(batterTake.duration,time));
  const lift=hold(t,1.92,2.35,6.55,6.98);
  // Ease into four turns and finish at the same spot on the bowl floor.
  const mixed=rise(t,2.27,6.63),angle=8*Math.PI*mixed;
  const sweep=Math.sin(angle),depth=Math.cos(angle);
  const right={x:bowl.x+.042*sweep,z:bowl.z+.046*depth,
    y:bowl.floor+whiskLength+lift*(.017+.007*sweep),
    yaw:-.12-.16*depth,grip:hold(t,1.43,1.83,7.07,7.47),
    wrap:hold(t,.91,1.43,7.47,7.99),owner:t<1.92||t>=6.98?"bowl":"right"};
  const left={x:.385,y:boardTop+.11,z:-.177,yaw:-.32,
    grip:hold(t,1.02,1.4,7.58,7.96),wrap:hold(t,.53,1.02,7.96,8.45)};
  return {t,lift,mixed,angle,right,left};
}

export function batterPose(time,role){
  const batter=batterState(time),{t,lift,angle}=batter;
  const active=hold(t,.04,1.12,7.88,8.96),check=hold(t,6.87,7.21,7.32,7.74);
  return {id:"batter",t,role,end:batterTake.duration,batter,active,offset:0,
    feet:[[0,0,0],[0,0,0]],start:0,
    gap:(role?-.028:.017)*active,squat:(role?.057:.079)*active,
    bow:.251*active+.013*lift*Math.sin(angle),pitch:.69*active+.06*check,
    turn:.21*hold(t,.08,.67,.93,1.62)-.13*hold(t,1.26,1.98,7.1,7.8)
      -.045*lift*Math.cos(angle),nod:.07*check,
    face:{smile:.06+.23*hold(t,6.4,7.13,8.05,8.97),brow:.15*check,
      blink:hold(t,.29,.39,.43,.56)+hold(t,4.21,4.31,4.35,4.48)+hold(t,7.6,7.71,7.75,7.9)}};
}

export function batterHand(p,right,rest,track){
  const {t}=p.batter,target=roundGrip(p.role,right,right?p.batter.right:p.batter.left);
  const ready=right?[.216,1.142,.314,-.35,-.11,.07,.16,0]:[.206,1.072,.335,-.39,-.15,.06,.16,0];
  return right?track(t,[[.26,rest],[.91,ready],[1.43,target],[7.47,target],[7.99,ready],[8.73,rest]])
    :track(t,[[.03,rest],[.53,ready],[1.02,target],[7.96,target],[8.45,ready],[8.98,rest]]);
}
