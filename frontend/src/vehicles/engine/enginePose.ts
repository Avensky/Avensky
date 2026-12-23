import layouts from "./fleetBays.json" with { type: "json" };
import { Vector3, type Box3 } from "three";

const anchors = new Map([
  ["brz", [.65,1.47,1]], ["camaro", [.84,1.56,1.09]], ["supra", [.78,1.26,.95]],
]);
export const hasBay=(id:string)=>anchors.has(id);
export function fleetBay(id:string):string|undefined {
  return Object.hasOwn(layouts,id) ? layouts[id as keyof typeof layouts] : undefined;
}
export function trialEngine(id:string) {
  const layout=fleetBay(id);
  return !!layout && layout!=="electric" && layout!=="motorcycle";
}
export function enginePose(vehicle:string,bounds:Box3,hasHood:boolean) {
  const anchor=hasHood && anchors.get(vehicle);
  if(anchor){
    const [y,z,scale]=anchor;
    return {mount:vehicle==="camaro"?"bay" as const:"overlay" as const,center:new Vector3(0,y,z),scale,rear:false};
  }
  const size=bounds.getSize(new Vector3());
  const rear=vehicle==="timecar" || fleetBay(vehicle)==="mid-V8";
  const tall=/sierra|fortuner|landcruiser|land-cruiser|wrangler|tacoma|sprinter|granvia/.test(vehicle);
  const scale=Math.min(1.04,size.x*.45,size.z*.197);
  const center=bounds.getCenter(new Vector3());
  center.z=rear?bounds.min.z+.87*scale:bounds.max.z-.87*scale;
  center.y=bounds.min.y+Math.min(tall?1.06:.78,size.y*(tall?.50:.475));
  return {mount:"cutaway" as const,center,scale,rear};
}
