import { streetStandards } from "./streetSection.ts";
import { ease } from "./exitApproach.ts";

// Both photos show four lanes approaching Palm and two departing. The
// assignments, widths and taper lengths are estimates. "dir" is the sign
// of increasing station for a driver approaching Palm on this arm.
const throat={
  lipHalf:10,divider:.55,movements:["right","through","left","left"],
};
export const saturnQueue={
  ...throat,dir:1,forward:4,backward:2,
  limit:14534.25,start:14534.25,full:14590.875,lip:14613.75,stop:14629.8,curb:14635.337,
};
export const saturnSouth={
  ...throat,dir:-1,forward:2,backward:4,
  limit:14856.03,start:14792,full:14736,lip:14711.75,stop:14690.8,curb:14685.337,
};
export type SaturnApproach=typeof saturnQueue;

export function inSaturnApproach(q:SaturnApproach,z:number) {
  return (z-q.limit)*q.dir>=0;
}

export function saturnThroat(z:number,q=saturnQueue) {
  const {lip,curb,lipHalf}=q;
  return lipHalf+(9-lipHalf)*(z-lip)/(curb-lip);
}

// Signed offsets from the deck crown in the driver's frame, right to left.
// The through lane and first left remain continuous. Both extra turn
// pockets start at zero width. Preserve the bicycle merge north of Palm.
export function saturnLanes(z:number,half:number,spec:SaturnApproach) {
  const {start,full,divider,dir}=spec;
  const t=ease(start,full,z);
  const rim=half-.30+.05*t, pitch=(rim*2-divider)/6;
  const bike=dir>0?streetStandards.bike+streetStandards.buffer:0;
  const split=(.63+half-.30-bike)/2;
  const mix=(a:number,b:number)=>a+(b-a)*t;
  const lines=[-rim,mix(-rim,-rim+pitch),mix(-split,-rim+2*pitch),
    mix(-.63,-rim+3*pitch),mix(-.63,-rim+4*pitch),mix(.63,rim-2*pitch),mix(split,rim-pitch),rim];
  const centers=[0,1,2,3,5,6].map(i=>(lines[i]+lines[i+1])/2);
  return {lines,centers};
}

export function saturnStop(q:SaturnApproach) {
  return saturnLanes(q.stop,saturnThroat(q.stop,q),q).centers.map(d=>q.dir*d);
}
