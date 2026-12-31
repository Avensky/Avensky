import type { LayoutObject, V3 } from "../document/layoutDocument.ts";

export const parkBenchSize:V3=[1.8964,.9555,.5654];
export const parkBenchPiece="stage-prop-166";
const slat=.47, thickness=.075;
// Shared normalized catalog geometry for the editor proxy and batched street furniture.
export function parkBenchParts() {
  const metal="#364956",wood="#996741";
  const parts:[V3,V3,string][]=[];
  for(const d of [-.3,0,.3]) parts.push([[0,slat,d],[1,thickness,.27],wood]);
  for(const y of [.7,.9]) parts.push([[0,y,-.43],[1,.15,.09],wood]);
  for(const x of [-.38,.38]) parts.push(
    [[x,.48,-.41],[.045,.96,.115],metal],[[x,.22,.32],[.045,.44,.115],metal],
    [[x,.41,0],[.045,.07,.91],metal],
  );
  return parts;
}
export type BenchMount={id:string;x:number;y:number;z:number;yaw:number};
export const setback=.78;
const round=(v:number)=>+v.toFixed(5);

// Feet are the unobstructed standing point, in metres. Local +Z faces out.
export function benchSeats({id,x,y,z,yaw}:BenchMount,height:number,offsets:number[]) {
  const c=Math.cos(yaw),s=Math.sin(yaw);
  return offsets.map((u,index)=>({
    id:id+"-"+index, height:round(height), yaw:round(yaw),
    feet:[round(x+c*u+s*setback),round(y),round(z-s*u+c*setback)] as V3,
  }));
}
export function catalogBenchSeats(item:Pick<LayoutObject,"piece"|"id"|"position"|"size"|"yaw">) {
  if(item.piece!==parkBenchPiece) return [];
  const {id,position:[x,y,z],size:[w,h,d]}=item;
  const top=h*(slat+thickness/2);
  // Leave scaled scenery outside the calibrated human seating envelope decorative.
  if(w<.8||w>2.4||top<.39||top>.57||d<.45||d>.7) return [];
  return benchSeats({id,x,y,z,yaw:item.yaw*Math.PI/180},top,w<1.6?[0]:[-w*.23,w*.23]);
}
