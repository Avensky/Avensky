import {ease} from "./exitApproach.ts";

// Distances measured normal to travel. The existing 1.65 m shoulder
// remains at both seats. Preserve all lane stripes and median controls.
export function shoulderGain(z:number,begin:number,full:number,end:number,seat:number) {
  return (3.05-1.65)*ease(begin,full,z)*ease(seat,end,z);
}
