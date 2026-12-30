import { palmOptions } from "./streetSection.ts";
import { armRegulation, roadProfile } from "./roadProfiles.ts";

// Keep the editor sockets and control rules. Fit them to a variable-width
// corridor instead of dropping a fixed square of new asphalt on its grade.
type Street = { north:number; south:number };
export function approachPlan(street:Street, lanes:2|4|6|8, control:"stop"|"minor-stop"|"signal", bikes=false) {
  if(!street.north && !street.south) throw Error("Junction has no side street");
  const shape=street.north && street.south ? "cross" : "tee";
  const id=`junction-${shape}-${control}-${lanes}`+(bikes?"-cycle":"");
  const profile=roadProfile(id);
  if(!profile) throw Error("Unknown intersection profile "+id);
  const flip=street.north ? 1 : -1;
  const arms=profile.arms.map(([dx,dz])=>({
    axis:dx ? "main" as const : "side" as const,
    side:(dx || dz*flip) as -1|1,
    rule:armRegulation(profile.control,[dx,dz]),
  }));
  return {id,arms,profile};
}

// Retain the signal schedule at Palm's existing large openings. At
// smaller openings the two directions on the arterial retain priority.
export function palmJunction<T extends Street & {half:number}>(street:T) {
  return {...street,...approachPlan(street,palmOptions.lanes,street.half>=7?"signal":"minor-stop",palmOptions.bikes)};
}
