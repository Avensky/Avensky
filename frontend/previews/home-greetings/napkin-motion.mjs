// Folded personal table linen: two small dabs, never a hand across the face.
import {portionGrip} from "./portion-motion.mjs";
import {biteLips,bitePlate} from "./bite-motion.mjs";
const rise=(t,a,b)=>{const x=Math.max(0,Math.min(1,(t-a)/(b-a)));return x*x*(3-2*x);};
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));
const mix=(a,b,k)=>a.map((v,i)=>v+(b[i]-v)*k);
export const napkinRest=[.216,.81,-.148],napkinHalf=[.038,.020,.041],napkinPlate=[...bitePlate];
// Cloth support points were fitted to the actual visible lips/face; unlike a
// bite, the cloth should not penetrate the lips.
export const napkinLips=biteLips.map(([x,y,z],role)=>[x+(role?.0015:-.008),y,z]);
export function napkinTake(){
  return {title:"Use a napkin",solo:true,duration:8.4,cues:[[1.15,"Reach"],[1.64,"Lift linen"],[3.35,"Dab"],[3.82,"Dab again"],[4.53,"Lower"],[5.98,"Set down"],[6.45,"Release"],[8.4,"Rest"]]};
}
const fitted=[
  [-.002842,.039970,.063539,-.090819,.226648,.259450],
  [-.011047,.031113,.058229,-.066515,.240329,.109292],
];
const thumbGrip=[
  [-.994057,.822226,1.129937,.260390,-.475953,.201489],
  [-.226215,.363810,.956152,.399481,-.476399,.794910],
];
export function napkinGrip(digit,segment,role){
  return digit===4?thumbGrip[role].slice(segment*3,segment*3+3):portionGrip(digit,segment,role,"roll");
}
const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
const frame=([a,b,r])=>{
  const {sin,cos}=Math;
  const f=[cos(a)*cos(b),sin(a),-cos(a)*sin(b)];
  const n=[sin(a)*cos(b)*sin(r)-sin(b)*cos(r),-cos(a)*sin(r),-sin(a)*sin(b)*sin(r)-cos(b)*cos(r)];
  return [f,n,[f[1]*n[2]-f[2]*n[1],f[2]*n[0]-f[0]*n[2],f[0]*n[1]-f[1]*n[0]]];
};
const table=v=>[-v[0],v[1],-v[2]];
export function napkinState(time,role,take=napkinTake()){
  const t=Math.max(0,Math.min(take.duration,time));
  const grip=hold(t,1.15,1.56,6.04,6.45);
  const lift=hold(t,1.64,2.56,4.78,5.98),mouth=hold(t,2.56,3.35,4.02,4.78);
  const dab=hold(t,3.53,3.65,3.73,3.88);
  const [dx,dy,dz,pitch,yaw,roll]=fitted[role];
  const angles=[pitch+.65*lift-.10*mouth,yaw+.64*lift+.91*mouth,roll-.22*mouth];
  const old=frame([pitch,yaw,roll]),next=frame(angles);
  const rotate=delta=>delta.map((_,i)=>next.reduce((sum,v,k)=>sum+dot(old[k],delta)*v[i],0));
  const basis=[[1,0,0],[0,1,0],[0,0,1]].map(v=>table(rotate(table(v))));
  // The exposed edge, not the wrist or the cloth center, approaches the lips.
  // Superellipse exponent matches the folded linen mesh in napkin-room.
  const a=basis.map((v,i)=>v[0]*napkinHalf[i]),dual=1/(1-.42/2);
  const norm=Math.pow(a.reduce((s,v)=>s+Math.pow(Math.abs(v),dual),0),1/dual);
  const corner=a.map((v,i)=>Math.sign(v)*napkinHalf[i]*Math.pow(Math.abs(v)/norm,dual-1));
  const edge=corner.map((_,i)=>basis.reduce((s,v,k)=>s+corner[k]*v[i],0));
  const contact=napkinLips[role].map((v,i)=>v-edge[i]-(i===0?.016*dab:0));
  const high=[.329,role?1.02:1.08,-.055];
  const center=mix(mix(napkinRest,high,lift),contact,mouth);
  return {t,center,basis,edge,angles,offset:rotate([dx,dy,dz]),grip,lift,mouth,dab,
    owner:t<1.64||t>=5.98?"table":"right",
    label:t<1.15?"Reach":t<1.64?"Grip":t<3.35?"Lift":t<4.02?"Dab lips":t<5.98?"Lower":t<6.45?"Release":"Return"};
}
export function napkinHand(p,right,lap,track,blend){
  const q=p.napkin,t=q.t;
  if(!right)return blend(lap,[.255,lap[1]+.024,p.role?.29:.32,-.68,.42,1.34,.05,0],hold(t,.04,.8,7.15,8.22));
  const [x,y,z]=q.center,[dx,dy,dz]=q.offset,loose=1-q.grip;
  const contact=[p.gap-x+dx-.028*loose,y+dy+.048*loose,-z+dz+.055*loose,
    ...q.angles,.12+.25*q.grip,0];
  const clear=[.305,.987,.31,.12,.20,.53,.075,0],outside=[.22,.888,.355,-.08,.22,1.04,.075,0];
  return track(t,[[.05,lap],[.37,outside],[.79,clear],[1.15,contact],[6.45,contact],[7.06,clear],[7.65,outside],[8.22,lap]]);
}
export function napkinPose(p,time,take){
  const q=napkinState(time,p.role,take),t=q.t,active=hold(t,.05,1.12,6.53,8.12);
  const reach=active*(1-q.lift);
  return {...p,id:"napkin",t,napkin:q,active,grip:q.grip,cup:null,feet:[[-.13,0,0],[-.13,0,0]],
    bow:.055+.16*reach,pitch:(p.role?-.105:.09)+.35*reach,turn:-.065*reach,nod:0,
    face:{smile:.075+.10*hold(t,4.5,5.05,7.2,8.1),brow:.07*q.mouth,
      blink:hold(t,.22,.32,.38,.52)+hold(t,3.45,3.55,3.64,3.78)+hold(t,6.6,6.7,6.8,6.94)}};
}
