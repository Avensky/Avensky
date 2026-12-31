import { sofaAction, sofaHand } from "./sofa-motion.mjs";

export const lateTakes = {
  supper: { title:"A place at the table", duration:15, places:2,
    cues:[[.84,"Grip"],[1.95,"Pull"],[4.62,"Step in"],[5.75,"Sit"],[7.4,"Conversation"],[9.2,"Rise"],[11.25,"Clear seat"],[12.94,"Grip again"],[14.1,"Tuck in"]] },
  bedside: { title:"One last message", duration:11, side:1,
    cues:[[1.55,"Sit"],[2.87,"Pick up"],[4.66,"Read"],[5.72,"Reply"],[7.06,"Send"],[8.79,"Set down"],[10.28,"Rest"]] },
  sleep: { title:"Lights out", duration:18, side:1,
    cues:[[1.47,"Lift feet"],[2.87,"Turn in"],[4.18,"Take covers"],[5.84,"Lie back"],[8.4,"Sleep"],[10.7,"Wake"],[12.6,"Fold back"],[14.23,"Turn out"],[15.83,"Plant"],[17.6,"Stand"]] },
};

const { sin,cos,PI }=Math;
const ease=(t,a,b)=>{ const u=Math.max(0,Math.min(1,(t-a)/(b-a))); return u*u*(3-2*u); };
const span=(t,a,b,c,d)=>ease(t,a,b)*(1-ease(t,c,d));
const mix=(a,b,u)=>a.map((v,i)=>v+(b[i]-v)*u);
const arc=(a,b,u,h,out=0)=>{
  const v=mix(a,b,u);
  v[1]+=4*u*(1-u)*h;
  v[2]+=4*u*(1-u)*out;
  return v;
};
const blink=(t,c)=>span(t,c-.085,c,c+.025,c+.166);
export const mattress=.554;
export const seatPitch=.91;
export const tableEnd=places=>seatPitch*(places/2-1)/2;
export const seatZ=(places,row)=>tableEnd(places)-seatPitch*row;
export const rowCount=n=>[2,4,6].includes(n)?n/2:1;

// A blocked aisle rules out both chairs served by it. Use the opposite
// end before walking any actor through the occupied middle of a long table.
export function reserveEnd(places,occupied,blocked) {
  for(const row of new Set([0,rowCount(places)-1])) {
    for(const side of [1,0]) {
      const index=2*row+side;
      if (!occupied.has(index) && !blocked.has(index)) {
        occupied.add(index);
        let held=true;
        return { index, release:()=>{
          if(!held)return false;
          held=false;
          return occupied.delete(index);
        } };
      }
    }
  }
  return null;
}

export function chairTrack(time,entry=1) {
  const t=Math.min(time,15-time);
  const pull=ease(t,.96,1.98);
  const scoot=.115*ease(t,5.75,6.42);
  const chair=.708+.365*pull-scoot;
  const grip=span(t,.13,.84,2.07,2.72);
  const sit=ease(t,4.65,5.81);
  const lean=span(t,4.33,4.96,5.13,6.01);
  const feet=[0,1].map(i=>{
    const lead=entry===1?i:1-i;
    const step=lead*.45;
    const a=ease(t,.92+step,1.36+step);
    const b=ease(t,2.14+i*.32,2.46+i*.32), b2=ease(t,2.78+i*.32,3.10+i*.32);
    const c=ease(t,3.43+lead*.3,3.72+lead*.3), d=ease(t,4.03+lead*.3,4.32+lead*.3);
    const y=.048*(sin(PI*a)+sin(PI*b)+sin(PI*b2)+sin(PI*c)+sin(PI*d));
    return [-(1.084+.24*a-.335*(b+b2)),y,-entry*.537*(1-.5*(c+d))];
  });
  const [x,,z]=mix(feet[0],feet[1],.5);
  return { feet, chair, grip, sit, lean, gap:-x+.411*sit-scoot, offset:z };
}

function dinnerPose(t,role,take) {
  const row=take.row||0, guest=role===1 && row===0;
  const entry=take.entry??1;
  const z=entry*seatZ(take.places,row)*(role?-1:1);
  const p=guest?chairTrack(t,entry):{chair:.958, grip:0, sit:1, lean:0, gap:.95,
    feet:[[-.654,0,0],[-.654,0,0]],offset:0};
  const beats=guest?7.22:role?4.84+row*.83:row?9.41+row*.85:6.22;
  const speech=span(t,beats-.68,beats,beats+.25,beats+1);
  const laugh=span(t,7.47+.1*row,7.92+.1*row,8.22,8.91);
  const listen=span(t,.39+row*.2,1.67,5.23,6.18)+span(t,9.38,10.29,13.7,14.65);
  const bow=.051*p.sit+.39*p.lean+.136*p.grip+.07*speech+.013*sin(t*2.71+row)*p.sit-.066*laugh;
  return { ...p,id:"supper",dining:true,t,role,guest,entry,end:15,start:0,offer:0,speech,laugh,beat:0,
    offset:z+p.offset,feet:p.feet.map(([x,y,d])=>[x,y,d+z]),
    active:Math.max(speech,p.grip),bow,nod:.075*span(t,beats+.75,beats+1,beats+1,beats+1.3),
    turn:guest?-.83*p.grip*entry:-entry*(role?-1:1)*(.09+.22*row)*listen,
    pitch:guest?.26*p.grip+.23*p.lean-.04*p.sit:-.068-.18*listen,
    face:{smile:.11+.32*speech+.48*laugh,brow:.26*speech,blink:blink(t,2.2+row+role)+blink(t,8+row*.4)+blink(t,13.4-role)} };
}

// A single phone travels from its charging pad to the reader and back.
// Its surface and both hand targets share a local frame on either bed side.
export function bedsidePhone(t) {
  const lift=span(t,2.98,4.24,7.45,8.77);
  const pick=span(t,1.94,2.91,8.85,9.98);
  const read=sofaAction("reply",t-2.21);
  const phone={...read, lift, tap:read.tap*lift,
    center:arc([-.367,.801,.32],[-.075,1.066,.387],lift,.079),
    pitch:1.57-1.00*lift, yaw:-.07*lift };
  return { phone,pick,lift };
}
export function bedTrack(id,time,role,side=1) {
  const t=Math.max(0,Math.min(time,lateTakes[id].duration));
  const sleep=id==="sleep", u=sleep?Math.min(t,16.2-t):0;
  const sit=!role?1:sleep?1-ease(t,16.26,17.48):ease(t,.37,1.61);
  const lean=!role?0:sleep?span(t,15.91,16.53,16.74,17.74):span(t,.02,.59,.84,1.85);
  const turn=!role?1:ease(u,1.24,3.1);
  const lie=!role?1:ease(u,4.02,5.95);
  const cover=!role?1:ease(u,4.04,5.81);
  const clutch=role?span(u,3.19,3.96,5.87,6.64):0;
  const lift=!role?1:ease(u,.28,1.48);
  const stretch=!role?1:ease(u,2.24,3.79);
  const x=side*(role?1.261-.447*sit-.363*turn:-.446);
  const z=role?-.173+.087*turn:-.055;
  const yaw=side*PI/2*(1-turn);
  const roll=role?-.5*PI*lie:-1.548;
  const pause=!role?1:span(t,6.26,7.01,9.95,10.56);
  const breath=.006*sin(2.09*t+role);
  const soft=role?span(u,3.07,3.78,4.07,5.41):0;
  const phone=role&&!sleep?bedsidePhone(t):null;
  const reach=phone?phone.pick*(1-phone.lift):0;
  return { id,t,role,side,bed:true,sit,lean,turnIn:turn,lie,cover,clutch,lift,stretch,x,z,yaw,roll,
    hip:mattress+(role?.097:.125)+.036*lie,phone,
    bow:.047*(1-lie)*sit+.357*lean+.34*soft+.17*reach+breath,
    pitch:.095*(1-lie)+.19*soft+.055*lie+.27*(phone?.pick??0),
    turn:role?.54*side*reach+.12*side*lie:-.10*side,
    active:Math.max(clutch,phone?.pick??0),nod:0,
    face:{smile:.073+.21*(phone?.lift??0),blink:Math.max(pause,blink(t,1.68),blink(t,4.42),blink(t,13.22)),brow:.16*lean} };
}
export function latePose(id,time,role,take=lateTakes[id]) {
  return id==="supper"?dinnerPose(time,role,take):bedTrack(id,time,role,take.side);
}
export function lateHand(p,right,rest,ordinary) {
  if(!p.bed) {
    if (right!==(p.entry===1) || !p.grip) return ordinary;
    const handle=[p.gap-p.chair-.199,.984,.359,-.42,.07,1.48,.48,0];
    return arc(ordinary,handle,p.grip,.095,.026);
  }
  const lap=[.251,.767,.146,-.09,.24,1.5,.09,0];
  const brace=[.204,rest[1]+.092,.304,-.55,.22,.89,.116,0];
  const free=arc(mix(rest,brace,Math.max(p.sit,p.lean)),lap,p.sit,.035,.045);
  if (p.phone) {
    const {phone,pick,lift}=p.phone;
    const carrying=right===(p.side===-1);
    const key=sofaHand({sofa:phone,role:1,seatX:0},carrying);
    if (carrying) {
      const edge=[.288,.834,.36,-.50,-.12,1.27,.20,0];
      const hold=arc(edge,key,lift,.112,.013);
      return arc(free,hold,pick,.099,.038);
    }
    key[1]+=.173*(1-phone.tap);
    return mix(free,key,lift);
  }
  const support=[.068,.675,.274,-.54,.15,1.45,.09,0];
  const slide=arc(free,support,p.lift,.095,.05);
  const onTop=[-.175,.937,.133,.04,.94,1.37,.19,0];
  const grasp=[.363-.69*p.cover,.85+.094*sin(PI*p.cover)+.051*p.cover,.174,-.22+.57*p.lie,.28+.44*p.lie,1.47,.41,0];
  return arc(mix(slide,onTop,p.lie),grasp,p.clutch,.078,.032);
}
