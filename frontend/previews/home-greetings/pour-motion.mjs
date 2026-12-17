import {packLeftoversTake} from "./pack-leftovers-motion.mjs";
import {napkinTake} from "./napkin-motion.mjs";
import {biteTake} from "./bite-motion.mjs";
import { portionTake } from "./portion-motion.mjs";
import { wipeTake } from "./wipe-motion.mjs";
import { brushFrame } from "./basin-motion.mjs";

// Local table coordinates. Rotate the complete setting half a turn for Dorian.
const clamp = x => Math.max(0, Math.min(1, x));
const smooth = x => x*x*(3-2*x);
const rise = (t,a,b) => smooth(clamp((t-a)/(b-a)));
const hold = (t,a,b,c,d) => rise(t,a,b)*(1-rise(t,c,d));

function take(title, stop) {
  return {title, solo:true, duration:stop+3.34,
    cues:[[1.23,"Grip"],[2.21,"Lift"],[3.08,"Pour"],[stop+.67,"Level"],
      [stop+1.81,"Set down"],[stop+2.19,"Release"],[stop+3.34,"Rest"]]};
}
export const pourTakes = {tea:take("Pour tea",4.58), milk:take("Add milk",3.58)};
const answerAt=1.9, pourAt=4.3;
export const guestFill=.22;
export const guestSeat=[-.055,.797,-.116];

export function refillTake(reply="ask") {
  if(!["ask","accept","decline"].includes(reply))throw RangeError("Unknown refill reply");
  const cues=[[1.22,"Offer tea"],[answerAt,"Wait for Vesper"]];
  if(reply!=="ask")cues.push([2.8,reply==="accept"?"Yes":"No thanks"],[pourAt,"Hands clear"]);
  if(reply==="accept")for(const [t,label] of pourTakes.tea.cues)cues.push([pourAt+t,label]);
  return {title:"Refill Vesper’s cup",reply,cues,duration:cues.at(-1)[0],returnFrom:reply==="ask"?null:0};
}

export function refillState(take,time) {
  const t=Math.max(0,Math.min(time,take.duration));
  const pouring=take.reply==="accept" && t>=pourAt;
  const q=pourState("tea",pouring?t-pourAt:0,guestSeat);
  const fill=guestFill+.56*q.progress;
  const waiting=take.reply==="ask" && t===answerAt;
  const phase=waiting?"Vesper’s choice":t<answerAt?"Offer tea":pouring?q.phase:
    t>3.1?"Return":take.reply==="accept"?"Yes":"No thanks";
  return {...q,fill,surface:guestSeat[1]+.005+.08*fill,phase,waiting,pouring,elapsed:t};
}

export const tableTakes = {packLeftovers:packLeftoversTake(),napkin:napkinTake(),bite:biteTake(),portion:portionTake(),...pourTakes, stir:{title:"Stir sugar",solo:true,duration:6.8,
  cues:[[1.36,"Grip"],[1.82,"Lift"],[3.4,"Stir"],[5.34,"Rest spoon"],[5.75,"Release"],[6.8,"Return"]]},
  refill:refillTake(), wipe:wipeTake};
export const stirSeat = [.192,.797,-.142];

// Spoon and cup use setting coordinates, the grip uses actor-local coordinates.
// The same narrow-handle frame drives the mesh and the wrist target.
export function stirState(time) {
  const t=clamp(time/6.8)*6.8, elapsed=Math.min(t,6.8-t);
  const grip=rise(elapsed,1.05,1.36), lift=rise(elapsed,1.46,1.95);
  const progress=rise(t,1.95,4.85), phase=6*Math.PI*progress;
  const dx=Math.cos(phase), dz=Math.sin(phase);
  const pitch=.29+lift*(.055*dx-.22), yaw=.14+.065*lift*dz, roll=.065*lift*dz;
  const angles=[pitch,yaw,roll];
  const {shaft,center}=brushFrame([0,0,0,...angles]);
  const bowl=[stirSeat[0]+.017*dx,.8156+.0084*lift,stirSeat[2]+.017*dz];
  const axis=[-shaft[0],shaft[1],-shaft[2]];
  const handle=bowl.map((x,i)=>x+.146*axis[i]);
  return {t,elapsed,angles,center,axis,handle,bowl,grip,lift,progress,phase,
    sugar:1-rise(t,2,4.7),owner:lift>0?"right":"cup",
    label:t<1.05?"Reach":t<1.46?"Grip":t<1.95?"Lift":t<4.85?"Stir":t<5.34?"Rest spoon":t<5.75?"Release":"Return"};
}

export function stirHand(p,lap,track) {
  const q=p.stir, [x,y,z]=q.handle;
  const [pitch,yaw,roll]=q.angles;
  const {sin,cos}=Math;
  const along=[cos(pitch)*cos(yaw),sin(pitch),-cos(pitch)*sin(yaw)];
  const normal=[sin(pitch)*cos(yaw)*sin(roll)-sin(yaw)*cos(roll),-cos(pitch)*sin(roll),
    -sin(pitch)*sin(yaw)*sin(roll)-cos(yaw)*cos(roll)];
  // Keep the shaft outside the closing fingers until the pinch settles.
  const open=1-q.grip;
  const forward=(p.role ? .0175 : .0125)+.043*open;
  const inward=(p.role ? .02575 : .0225)+.04*open;
  const [a,b,c]=q.center.map((v,i)=>v+forward*along[i]+inward*normal[i]);
  const curl=p.role ? .81 : .72;
  const contact=[p.gap-x-a,y-b,-z-c,...q.angles,.05+(curl-.05)*q.grip,0];
  const clear=[.194,1.018,.274,.18,.18,.41,.09,0];
  return track(q.elapsed,[[.06,lap],[.58,clear],[1.05,contact]]);
}

export const spoutTip = [-.09,.084,0];
export const cupSeat = [.047,.797,-.116];

export function reservePour(id, owner, occupied, {jug=true,cup=true,seat=true,spoon=false,sugar=false,guest=false,cloth=false,spill=false,busyHand=false,fill=0}={}) {
  if (id==="packLeftovers" || id==="napkin" || id==="bite" || id==="portion" || !Object.hasOwn(tableTakes,id) || !cup || !seat || occupied.has("tea")) return null;
  if (id==="refill" && (!guest || owner!=="Dorian")) return null;
  if (id==="wipe" && (!cloth || !spill || busyHand)) return null;
  const level=id==="wipe" ? .35 : id==="stir" ? .84 : id==="milk" ? .68 : id==="refill" ? guestFill : 0;
  if (fill!==level || (id==="stir" ? !spoon || !sugar : id!=="wipe" && !jug)) return null;
  const ticket={owner,release(){
    if(occupied.get("tea")===ticket)occupied.delete("tea");
  }};
  occupied.set("tea",ticket);
  return ticket;
}

export function pourState(id,time,seat=cupSeat) {
  const {duration}=pourTakes[id], milk=id==="milk", t=Math.max(0,Math.min(time,duration));
  const stop=duration-3.34;
  const reach=hold(t,.1,.98,stop+2.19,stop+3.21);
  const grip=hold(t,.98,1.23,stop+1.91,stop+2.19);
  const lift=hold(t,1.33,2.28,stop+.79,stop+1.81);
  const lean=hold(t,.03,.85,stop+2.19,stop+3.15);
  const tip=hold(t,2.28,3.08,stop,stop+.74);
  const angle=tip*(milk ? .38 : .54);
  const [sx,sy]=spoutTip;
  const dx=sx*Math.cos(angle)-sy*Math.sin(angle);
  const dy=sx*Math.sin(angle)+sy*Math.cos(angle);
  const [cx,base,cz]=seat;
  const x=.192+lift*(cx-dx-.192), y=.855+lift*(milk ? .119 : .149), z=-.142+lift*(cz+.142);
  const progress=rise(t,2.98,stop+.08);
  const fill=milk ? .68+.16*progress : .68*progress;
  const stream=hold(t,2.98,3.06,stop,stop+.08);
  const phase=t<.98?"Reach":t<1.33?"Grip":t<2.28?"Lift":t<2.98?"Tilt":
    stream>0?"Pour":t<stop+.79?"Level":t<stop+1.81?"Set down":t<stop+2.19?"Release":"Return";
  return {t,phase,reach,grip,lift,lean,tip,progress,fill,stream,angle,
    owner:lift>0?"right":"table",jug:[x,y,z,angle],outlet:[x+dx,y+dy,z],surface:base+.005+.08*fill};
}
