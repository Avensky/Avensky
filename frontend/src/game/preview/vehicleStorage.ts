import type { StagingTestVehicle } from "../../vehicles/stagingTestVehicles.ts";
import { bayFrame } from "./workshopFraming.ts";

type Craft = Pick<StagingTestVehicle, "motion" | "dimensions" | "id">;
export type HomeBay = { accessible: boolean; clearWidth: number; clearLength: number; clearHeight: number };

// Storage is separate from the scaled display. A property must advertise a
// clear accessible parking space before it can replace a work yard.
export function storageFor(craft: Craft, home?: HomeBay) {
  switch (craft.motion) {
    case "boat": return "Marina";
    case "plane": return "Airfield";
    case "helicopter": return "Helipad";
    case "drone": return "Flight pad";
  }
  const [width,height,length] = craft.dimensions;
  const large = Math.hypot(width,length)>2*bayFrame.radius || height>2*bayFrame.halfHeight;
  const equipment = /forklift|excavator|tatra|semi-truck|garbage-truck/.test(craft.id);
  if (equipment) return "Work yard";
  if (!large && !/truck/.test(craft.id)) return "Garage";
  if (home?.accessible && width+.8<=home.clearWidth && length+1<=home.clearLength &&
      height+.25<=home.clearHeight) return "Home parking";
  return "Work yard";
}
