import type { EarlyLeft } from "./intersectionMedian.ts";

// These two south arms touch only eastbound Palm. Keep the raised
// divider in place when placing road openings, paint and turn guides.
export function keepsPalmMedian(name:string):boolean {
  return name==="Thermal" || name==="18th";
}

// Estimated from the aerials. Distance to the junction centre includes
// the taper. Positive is eastbound and leads into the north arm.
const earlyLefts=new Map<string,EarlyLeft>([
  ["12th",{dir:-1,reach:76,taper:32}],
  // Opposing pockets share 117 m between 10th and 11th. Their tapers
  // touch at the full-width centre of the same raised island.
  ["11th",{dir:1,reach:58.5,taper:26}],
  ["10th",{dir:-1,reach:58.5,taper:26}],
]);
export const earlyPalmLeft=(name:string)=>earlyLefts.get(name);
