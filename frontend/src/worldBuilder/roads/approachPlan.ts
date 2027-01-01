import { californiaApproach, type CaliforniaApproach } from "./californiaApproach.ts";
import { palmOptions, streetLaneKey, type StreetLanes } from "./streetSection.ts";
import { armRegulation, roadProfile } from "./roadProfiles.ts";

// Keep the editor sockets and control rules. Fit them to a variable-width
// corridor instead of dropping a fixed square of new asphalt on its grade.
type Street = { north:number; south:number; california?:CaliforniaApproach[] };
export function approachPlan(street:Street, lanes:StreetLanes, control:"stop"|"minor-stop"|"signal", bikes=false) {
  if(!street.north && !street.south) throw Error("Junction has no side street");
  const shape=street.north && street.south ? "cross" : "tee";
  // The +90° joint maps its local +X main arm to the plan's -Z.
  const id=`junction-${shape}-${control}-${streetLaneKey(lanes,!!street.north)}`+(bikes?"-cycle":"");
  const profile=roadProfile(id);
  if(!profile) throw Error("Unknown intersection profile "+id);
  const flip=street.north ? 1 : -1;
  const arms=profile.arms.map(([dx,dz])=>({
    axis:dx ? "main" as const : "side" as const,
    side:(dx || dz*flip) as -1|1,
    rule:armRegulation(profile.control,[dx,dz]),
  }));
  return {id,arms,profile,...(control==="signal" && street.california ? {masts:street.california.map(californiaApproach)} : {})};
}

// Retain the signal schedule at Palm's existing large openings. At
// smaller openings the two directions on the arterial retain priority.
export function palmJunction<T extends Street & {half:number;rightOnly?:boolean}>(street:T) {
  return {...street,...approachPlan(street,palmOptions.lanes,!street.rightOnly && street.half>=7?"signal":"minor-stop",palmOptions.bikes)};
}
