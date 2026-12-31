import { seatPitch,seatZ } from "./late-motion.mjs";

export const settingTop=.79;
export const settingTray={width:.338,depth:.302,base:.011,lip:.027};
export const diningCenter=.681;
const clamp=x=>Math.max(0,Math.min(1,x));
const rise=(t,a,b)=>{const u=clamp((t-a)/(b-a));return u*u*(3-2*u);};
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));

export function setPlacesTake(places=2,slot=0){
  if(![2,4,6].includes(places)||!Number.isInteger(slot)||slot<0||slot>=places)throw RangeError("Unknown place");
  return {title:"Set places",solo:true,places,slot,duration:7.8,
    cues:[[1.5,"Reach and grip"],[2.35,"Lift setting"],[3.65,"Move into place"],
      [4.57,"Lower onto table"],[5.21,"Release"],[7.8,"Rest"]]};
}

// Selected seat always faces the table. Earlier places are already set.
// All dimensions are in the host's local metres, before the hero heading.
export function placePosition(take,slot){
  const side=slot%2===take.slot%2?1:-1;
  const z=seatZ(take.places,Math.floor(slot/2))-seatZ(take.places,Math.floor(take.slot/2));
  return {x:diningCenter+side*(.52-diningCenter),z};
}
export function tablePosition(take){
  return {x:diningCenter,z:-seatZ(take.places,Math.floor(take.slot/2)),
    halfLength:Math.max(.62,seatPitch*(take.places/2-1)/2+.47),halfWidth:.431};
}

export function setPlacesState(time){
  const t=Math.max(0,Math.min(7.8,time));
  const lift=hold(t,1.64,2.35,3.65,4.57),carry=rise(t,2.35,3.65);
  const tray={x:.405+.115*carry,y:settingTop+.126*lift,z:.028*(1-carry)};
  const grip=(right)=>hold(t,right?1.21:1.07,right?1.5:1.39,right?4.88:4.81,right?5.21:5.15);
  return {t,lift,carry,tray,left:{grip:grip(false)},right:{grip:grip(true)},
    owner:t<1.64?"staging":t<4.57?"both hands":"place"};
}
export function setPlacesPose(time,role,take=setPlacesTake()){
  const setting=setPlacesState(time),{t,lift}=setting;
  const active=hold(t,.08,1.15,5.42,7.13);
  const low=active-.71*lift;
  return {id:"setPlaces",t,role,end:take.duration,setting,active,offset:0,start:0,
    feet:[[0,0,0],[0,0,0]],gap:(role?-.014:.015)*active-.025*setting.carry*active+(role?0:.028)*hold(t,.35,.8,1.5,2.1),
    squat:(role?.122:.155)*low+.018*active+(role?0:.060)*lift,
    bow:.36*active-.10*lift,pitch:.78*active-.18*lift,
    turn:-.17*hold(t,.18,.75,2.12,3.38),nod:.065*hold(t,4.57,5.03,5.35,5.78),
    face:{smile:.065+.21*hold(t,4.5,5.18,6.23,7.5),
      brow:.16*hold(t,1.15,1.52,4.2,5.17),
      blink:hold(t,.29,.39,.43,.56)+hold(t,5.33,5.43,5.48,5.63)}};
}
export function setPlacesHand(p,right,rest,track){
  const q=p.setting,loose=1-q[right?"right":"left"].grip;
  const {tray,t}=q,side=right?1:-1;
  // Bare palms hold the two side lips, fingers curled over it, without
  // floating tray handles. Both hands track the same rigid tray.
  const grip=[tray.x-.069-.025*loose,
    tray.y+settingTray.lip+.069+(p.role?.009:0)+.032*loose,
    .174+side*tray.z+.027*loose,-.20,.67,1.38-.23*loose,.17+.43*(1-loose),0];
  const approach=[.232,1.047,.363,-.46,-.09,.14,.15,0];
  const release=[.235,1.075,.36,-.43,-.08,.13,.15,0];
  return right?track(t,[[.15,rest],[.67,approach],[1.21,grip],[5.21,grip],[5.85,release],[7.41,rest]])
    :track(t,[[0,rest],[.58,approach],[1.07,grip],[5.15,grip],[5.77,release],[7.5,rest]]);
}
