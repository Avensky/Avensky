import { excavationRun } from "../../worldBuilder/generation/excavationProfile.ts";
import { waterfrontPlaces } from "../../worldBuilder/generation/waterfrontPlaces.ts";
import type { LayoutObject } from "../../worldBuilder/document/layoutDocument";
import type { DrivingMap, LanePoint } from "./drivingLanes.ts";
import { locateLane } from "./laneRoute.ts";

export type DistrictPlace = LanePoint & { placeId: string; roadId: string; name: string; category: string };
const bound = new WeakMap<DrivingMap, DistrictPlace[]>();
const empty: DistrictPlace[] = [];
export const districtPlaces = (map: DrivingMap | null) => (map && bound.get(map)) ?? empty;

// Buildings face local +Z. The carrier's visitor stop is a separate object on
// the promenade, so drivers reach the quay even if the ship sits far offshore.
function entrance(object: LayoutObject, quay?: LayoutObject): LanePoint {
  if (quay) return {x:quay.position[0], y:quay.position[1], z:quay.position[2]};
  const yaw = object.yaw * Math.PI / 180;
  const [x,y,z] = object.position;
  return {x:x+Math.sin(yaw)*object.size[2]/2, y, z:z+Math.cos(yaw)*object.size[2]/2};
}

export function bindDistrictPlaces(map: DrivingMap, objects: LayoutObject[]) {
  const sites = objects.filter(o => Object.hasOwn(waterfrontPlaces, o.id));
  if (!sites.length) return;
  const quay = objects.find(o => o.id === "waterfront-big-e-entrance");
  const roads = objects.flatMap(o => {
    if (o.piece !== "excavated-road" || !o.solid) return [];
    const run = excavationRun(o);
    return run ? [{id:o.id, ...run}] : [];
  });
  const stops: DistrictPlace[] = [];
  for (const site of sites) {
    if (site.id === "waterfront-big-e" && !quay) continue;
    const door = entrance(site, site.id === "waterfront-big-e" ? quay : undefined);
    // Identify the physical street first. A barricade on its last segment
    // must not silently move the destination to a parallel or elevated road.
    let bestDistance = 22, roadId = "";
    for (const {id, a, b} of roads) {
      const dx = b[0]-a[0], dz = b[2]-a[2];
      const t = Math.max(0, Math.min(1, ((door.x-a[0])*dx+(door.z-a[2])*dz)/(dx*dx+dz*dz || 1)));
      const dy = a[1]+(b[1]-a[1])*t-door.y;
      if (Math.abs(dy)>3) continue;
      const distance = Math.hypot(a[0]+dx*t-door.x, dy, a[2]+dz*t-door.z);
      if (distance<bestDistance) { bestDistance=distance; roadId=id; }
    }
    if (!roadId) continue;
    const curb = locateLane(map,door,undefined,"road",roadId);
    if (curb && Math.abs(curb.point.y-door.y)<=3 && curb.distance<=22) {
      const {category} = waterfrontPlaces[site.id as keyof typeof waterfrontPlaces];
      stops.push({...curb.point, roadId, placeId:site.id, name:site.name, category});
    }
  }
  bound.set(map,stops);
}
