import { island } from "./fridge-motion.mjs";
import { roundGrip } from "./measure-motion.mjs";

export const ovenTake={title:"Slide a dish into oven",solo:true,duration:6,
  cues:[[1.52,"Grip drawer"],[2.03,"Check rails"],[3.36,"Slide in"],
    [3.85,"Seat drawer"],[4.52,"Release"],[5.26,"Check window"],[6,"Rest"]]};
export const ovenGeometry={open:.326,closed:.554,y:island.height+.232,z:.208,
  front:.112,rack:island.height+.135};
function rise(t,a,b){
  const u=Math.max(0,Math.min(1,(t-a)/(b-a)));
  return u*u*(3-2*u);
}
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));

export function ovenState(time){
  const t=Math.max(0,Math.min(ovenTake.duration,time));
  const {open,closed,y,z}=ovenGeometry;
  // The final centimetre seats gently after the main push.
  const slide=.95*rise(t,2.03,3.36)+.05*rise(t,3.36,3.85);
  const x=open+(closed-open)*slide,handle={x,y,yaw:-.32};
  const left={...handle,z:-z,grip:hold(t,.98,1.33,4.14,4.52),
    wrap:hold(t,.51,.98,4.52,5.11)};
  const right={...handle,z,grip:hold(t,1.17,1.52,3.98,4.35),
    wrap:hold(t,.68,1.17,4.35,4.98)};
  return {t,x,slide,left,right,latched:t>=3.85,
    light:rise(t,3.85,4.06),owner:t>=1.52 && t<=3.98?"both":"rails"};
}

export function ovenPose(time,role){
  const oven=ovenState(time),{t,slide}=oven;
  const active=hold(t,.03,1.09,4.98,5.98),push=slide*(1-rise(t,4.54,5.29));
  const look=hold(t,4.39,4.87,5.12,5.58);
  return {id:"oven",t,role,end:ovenTake.duration,oven,active,offset:0,
    feet:[[0,0,0],[0,0,0]],start:0,
    gap:(role?-.009:.015)*active-.041*push,squat:(role?.034:.048)*active+.012*look,
    bow:.165*active+.147*push+.048*look,pitch:.65*active-.17*slide*active+.035*look,
    turn:.14*hold(t,.09,.63,.9,1.62)-.08*hold(t,1.65,1.97,2.08,2.52),
    nod:.043*hold(t,4.83,5.03,5.08,5.29),
    face:{smile:.04+.21*hold(t,3.98,4.48,5.32,5.97),brow:.16*look,
      blink:hold(t,.35,.45,.49,.61)+hold(t,3.89,4,4.04,4.17)}};
}

export function ovenHand(p,right,rest,track){
  if(p.t===ovenTake.duration)return rest;
  const {oven}=p,target=roundGrip(p.role,right,right?oven.right:oven.left);
  const ready=[.185,1.081,.332,-.39,-.15,.06,.16,0];
  const clear=[.298,1.092,.358,-.35,-.16,.07,.17,0];
  return right?track(oven.t,[[.18,rest],[.68,ready],[1.17,target],[4.35,target],[4.98,clear],[5.83,rest]])
    :track(oven.t,[[0,rest],[.51,ready],[.98,target],[4.52,target],[5.11,clear],[6,rest]]);
}

export const ovenCheckTake={title:"Check oven",solo:true,duration:5,
  cues:[[.8,"Read indicator"],[1.78,"Lean down"],[3.1,"Look through glass"],
    [3.84,"Check colour"],[5,"Rest"]]};

// Inspect the later batch through a closed door. Neither hand takes a grip.
export function ovenCheckPose(time,role){
  const t=Math.max(0,Math.min(ovenCheckTake.duration,time));
  const active=hold(t,.08,1.72,3.33,4.93),lean=hold(t,.58,1.79,3.24,4.61);
  const scan=hold(t,1.38,1.97,2.16,2.78)-hold(t,2.16,2.82,2.98,3.45);
  return {id:"ovenCheck",t,role,end:ovenCheckTake.duration,active,ovenCheck:true,
    feet:[[0,0,0],[0,0,0]],start:0,offset:.016*scan,gap:(role?.115:.15)*lean,
    squat:(role?.131:.169)*lean,bow:.105*active+.424*lean,
    pitch:.50*hold(t,.04,.7,3.69,4.88)-.067*lean,turn:.117*scan,
    nod:.073*hold(t,3.12,3.37,3.46,3.78),
    face:{smile:.04+.23*hold(t,2.95,3.5,4.33,4.96),brow:.21*lean,
      blink:hold(t,.41,.52,.56,.69)+hold(t,3.54,3.65,3.69,3.83)}};
}
