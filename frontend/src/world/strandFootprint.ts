import { strandSlope } from "./strandAlignment.ts";

export const fixtureCellSize=160;
export function fixtureCell(x:number,z:number) {
  return Math.floor(x/fixtureCellSize)+":"+Math.floor(z/fixtureCellSize);
}

// Keep the same boundary for compilation and for suppressing the old
// camera-derived pass. Test the foot, not the sector or the road centre.
export function strandFootprint(x:number,z:number) {
  return (x<1800 && z>1750 && z<4900) || strandSlope(x,z,40)!==null ||
    (x>=3850 && x<4350 && z>=14280 && z<14685);
}
