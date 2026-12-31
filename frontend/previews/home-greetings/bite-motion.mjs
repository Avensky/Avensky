// A seated finger-food bite: one serving leaves and returns to its own plate.
// The table-local positions are rotated with the actor's place setting.
import {portionKinds,portionPlate} from "./portion-motion.mjs";
export {portionKinds as biteKinds};
const rise=(t,a,b)=>{const x=Math.max(0,Math.min(1,(t-a)/(b-a)));return x*x*(3-2*x);};
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));
const mix=(a,b,k)=>a.map((v,i)=>v+(b[i]-v)*k);
export const bitePlate=[...portionPlate];
export const biteMoment=3.66;
export function biteTake(kind="roll"){
  if(!portionKinds.includes(kind))throw RangeError("Unknown food");
  return {title:"Take a bite",solo:true,kind,duration:8,
    cues:[[1.15,"Reach"],[1.64,"Grip"],[2.56,"Raise food"],[3.38,"Mouth contact"],
      [biteMoment,"Bite"],[4.5,"Lower food"],[5.65,"Rest on plate"],[6.16,"Release"],[8,"Rest"]]};
}
// Fitted seated lip anchors in table space (Dorian Original 06 / Vesper pants).
export const biteLips=[[.5141,1.229,0],[.5672,1.1576,0]];
export function biteState(time,role,take=biteTake()){
  const t=Math.max(0,Math.min(take.duration,time)),fruit=take.kind==="fruit";
  const radius=fruit?.035:.039,halfHeight=fruit?.035:.029;
  const grip=hold(t,1.15,1.56,5.76,6.16);
  const lift=hold(t,1.64,2.56,4.65,5.65),mouth=hold(t,2.56,3.38,3.91,4.65);
  const start=[bitePlate[0],bitePlate[1]+halfHeight,bitePlate[2]-.041];
  const high=[.329,role?1.02:1.08,-.055];
  const lip=biteLips[role];
  const contact=[lip[0]-radius+.001,lip[1],lip[2]];
  const center=mix(mix(start,high,lift),contact,mouth);
  return {t,kind:take.kind,center,radius,halfHeight,grip,lift,mouth,bitten:t>=biteMoment,
    owner:t<1.64||t>=5.65?"personal plate":"right",
    label:t<1.15?"Reach":t<1.64?"Grip":t<3.38?"Raise":t<biteMoment?"Mouth contact":t<3.91?"Bite":t<5.65?"Lower":t<6.16?"Release":"Return"};
}
const fitted=[
  {roll:[-.002842,.025970,.063539,-.090819,.226648,.259450],fruit:[-.008512,.016902,.064712,.034944,.230564,.147120]},
  {roll:[-.011047,.017113,.058229,-.066515,.240329,.109292],fruit:[-.010706,.012978,.051900,.114676,.281037,.005514]},
];
export function biteHand(p,right,lap,track,blend){
  const q=p.bite,t=q.t;
  if(!right)return blend(lap,[.255,lap[1]+.024,p.role?.29:.32,-.68,.42,1.34,.05,0],hold(t,.04,.8,6.85,7.82));
  const [x,y,z]=q.center,loose=1-q.grip;
  const [dx,dy,dz,pitch,yaw,roll]=fitted[p.role][q.kind];
  // As the elbow folds, roll the grasp with it rather than merely lifting
  // a horizontal wrist. Rotate the palm offset in the same local frame.
  const angles=[pitch+.65*q.lift+.08*q.mouth,yaw+.64*q.lift+.91*q.mouth,roll];
  const frame=([a,b,r])=>{
    const {sin,cos}=Math;
    const f=[cos(a)*cos(b),sin(a),-cos(a)*sin(b)];
    const n=[sin(a)*cos(b)*sin(r)-sin(b)*cos(r),-cos(a)*sin(r),-sin(a)*sin(b)*sin(r)-cos(b)*cos(r)];
    const side=[f[1]*n[2]-f[2]*n[1],f[2]*n[0]-f[0]*n[2],f[0]*n[1]-f[1]*n[0]];
    return [f,n,side];
  };
  const old=frame([pitch,yaw,roll]),next=frame(angles),delta=[dx,dy,dz];
  const coeff=old.map(v=>v.reduce((sum,n,i)=>sum+n*delta[i],0));
  const offset=delta.map((_,i)=>next.reduce((sum,v,k)=>sum+coeff[k]*v[i],0));
  const contact=[p.gap-x+offset[0]-.028*loose,y+offset[1]+.048*loose,-z+offset[2]+.055*loose,
    ...angles,.12+.25*q.grip,0];
  const clear=[.305,.987,.31,.12,.20,.53,.075,0],outside=[.22,.888,.355,-.08,.22,1.04,.075,0];
  return track(t,[[.05,lap],[.37,outside],[.79,clear],[1.15,contact],[6.16,contact],
    [6.76,clear],[7.25,outside],[7.82,lap]]);
}
export function bitePose(p,time,take){
  const q=biteState(time,p.role,take),t=q.t,active=hold(t,.05,1.12,6.23,7.72);
  const reach=active*(1-q.lift);
  return {...p,id:"bite",t,bite:q,active,grip:q.grip,cup:null,feet:[[-.13,0,0],[-.13,0,0]],
    bow:.055+.16*reach,pitch:(p.role?-.105:.09)+.35*reach,turn:-.065*reach,
    nod:0,face:{smile:.075+.19*hold(t,4.18,4.72,6.76,7.7),brow:.12*q.mouth,
      blink:hold(t,.22,.32,.38,.52)+hold(t,3.56,3.71,3.79,3.96)+hold(t,6.22,6.33,6.39,6.53)}};
}
