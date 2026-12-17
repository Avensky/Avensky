// One portion travels from a shared dish to the selected seated actor's plate.
// Coordinates are in table space before rotating the table for Dorian.
const rise=(t,a,b)=>{const x=Math.max(0,Math.min(1,(t-a)/(b-a)));return x*x*(3-2*x);};
const hold=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));
export const portionKinds=["roll","fruit"];
export const portionPlate=[.212,.802,.065];
export const servingPlate=[.12,.832,-.212];
export function portionTake(kind="roll"){
  if(!portionKinds.includes(kind))throw RangeError("Unknown portion");
  return {title:"Take a portion",solo:true,kind,duration:6.8,
    cues:[[.92,"Reach"],[1.55,"Grip"],[2.27,"Lift"],[3.40,"Move to plate"],
      [4.24,"Set down"],[4.84,"Release"],[6.8,"Rest"]]};
}
export function portionState(time,take=portionTake()){
  const t=Math.max(0,Math.min(take.duration,time));
  const fruit=take.kind==="fruit", radius=fruit?.035:.039, halfHeight=fruit?.035:.029;
  const grip=hold(t,1.15,1.55,4.35,4.84);
  const lift=hold(t,1.64,2.27,3.40,4.24),carry=rise(t,2.27,3.40);
  const start=[fruit?.143:.17,servingPlate[1]+halfHeight,fruit?-.22:-.185];
  const end=[portionPlate[0],portionPlate[1]+halfHeight,portionPlate[2]-.041];
  const center=start.map((v,i)=>v+(end[i]-v)*carry+(i===1?.145*lift:0));
  return {t,kind:take.kind,center,grip,lift,carry,radius,halfHeight,
    owner:t<1.64?"serving dish":t<4.24?"right":"personal plate",
    label:t<1.15?"Reach":t<1.64?"Grip":t<2.27?"Lift":t<3.40?"Transfer":t<4.24?"Lower":t<4.84?"Release":"Return"};
}
export function portionHand(p,lap,track){
  const q=p.portion,[x,y,z]=q.center,loose=1-q.grip;
  // A side grip leaves the roll supported until the fingers close.
  // Release outward and upward before returning to the lap.
  const [dx,dy,dz,pitch,yaw,roll]=fittedGrip[p.role][q.kind];
  const contact=[p.gap-x+dx-.028*loose,y+dy+.048*loose,-z+dz+.055*loose,
    pitch,yaw,roll,.12+.25*q.grip,0];
  if(p.packLeftovers&&p.role){
    // Open the smaller fitted fingers outward before withdrawal (and
    // approach with the same clearance); the fully held grip is unchanged.
    const releaseArc=hold(q.t,4.35,4.47,4.65,4.84)+hold(q.t,1.15,1.35,1.43,1.55);
    contact[1]+=.010*loose+.010*releaseArc+.006*Math.sqrt(loose);
    contact[2]+=.025*loose+.010*releaseArc+.018*Math.sqrt(loose);
  }
  if(p.lastPiece&&p.role)contact[1]+=.003; // Clear the last-piece plate lip.
  const clear=[.305,.987,.31,.12,.20,.53,.075,0];
  const outside=[.22,.888,.355,-.08,.22,1.04,.075,0];
  return track(q.t,[[.05,lap],[.37,outside],[.79,clear],[1.15,contact],[4.84,contact],[5.49,clear],[5.98,outside],[6.62,lap]]);
}
export function portionPose(p,time,take){
  const q=portionState(time,take),active=hold(q.t,.05,1.12,4.95,6.43);
  return {...p,id:"portion",t:q.t,portion:q,active,grip:q.grip,cup:null,
    bow:.055+(.25-.09*q.carry)*active,pitch:(p.role?-.105:.09)+.47*active,
    turn:-.13*active*(1-q.carry),nod:.075*hold(q.t,4.25,4.65,4.86,5.26),
    face:{smile:.075+.21*hold(q.t,3.4,4.57,5.72,6.6),brow:.13*hold(q.t,.55,1.5,2.22,3.2),
      blink:hold(q.t,.25,.35,.4,.53)+hold(q.t,4.75,4.85,4.89,5.04)}};
}

// Hand-sized portions use separate contact frames for the two fitted rigs.
// The shapes are checked against skin vertices, not just the wrist anchor.
const fittedGrip=[
  { roll:[-0.002842,0.025970,0.063539,-0.090819,0.226648,0.259450,-1.048324,1.304263,0.694849,0.357661,-0.406333,0.466691], fruit:[-0.008512,0.016902,0.064712,0.034944,0.230564,0.147120,-0.415653,0.802756,0.497068,0.506220,-0.365106,0.539182] },
  { roll:[-0.011047,0.017113,0.058229,-0.066515,0.240329,0.109292,-0.076129,0.433052,0.815701,0.330089,-0.296939,0.871250], fruit:[-0.010706,0.012978,0.051900,0.114676,0.281037,0.005514,0.458225,-0.054071,1.427721,-1.114460,0.135247,1.344516] },
];
export function portionGrip(digit,segment,role,kind,lastPiece=false){
  if(digit===4)return fittedGrip[role][kind].slice(6+3*segment,9+3*segment);
  const angle=[.76,.66,.50,.36][digit]+segment*.65-(lastPiece&&role&&digit===3?.15:0);
  return [Math.cos(angle),[-.24,-.06,.24,.42][digit],Math.sin(angle)];
}
