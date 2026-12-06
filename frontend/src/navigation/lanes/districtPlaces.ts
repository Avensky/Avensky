import { excavationRun } from "../../worldBuilder/generation/excavationProfile.ts";
import { waterfrontPlaces } from "../../worldBuilder/generation/waterfrontPlaces.ts";
import type { LayoutObject } from "../../worldBuilder/document/layoutDocument";
import type { DrivingMap, LanePoint } from "./drivingLanes.ts";
import { locateLane } from "./laneRoute.ts";

export type DistrictPlace = LanePoint & { placeId: string; parkingBayId?: string; roadId: string; name: string; category: string };
const bound = new WeakMap<DrivingMap, DistrictPlace[]>();
const empty: DistrictPlace[] = [];
export const districtPlaces = (map: DrivingMap | null) => (map && bound.get(map)) ?? empty;

type PlaceDefinition = { category: string; entranceId?: string; doorstep?: boolean };
const definitions: Readonly<Record<string, PlaceDefinition>> = {
  ...waterfrontPlaces,
  "waterfront-big-e": { ...waterfrontPlaces["waterfront-big-e"], entranceId: "waterfront-big-e-entrance" },
  "west-ridge-library": { category: "Civic", entranceId: "west-ridge-library-entrance", doorstep: true },
};

// A separately authored entrance locates the public arrival point on a quay
// or plaza. Other buildings face local +Z.
function entrance(object: LayoutObject, marker?: LayoutObject): LanePoint {
  if (marker) {
    const [x, y, z] = marker.position;
    return { x, y, z };
  }
  const yaw = object.yaw * Math.PI / 180;
  const [x,y,z] = object.position;
  return {x:x+Math.sin(yaw)*object.size[2]/2, y, z:z+Math.cos(yaw)*object.size[2]/2};
}

export function bindDistrictPlaces(map: DrivingMap, objects: LayoutObject[]) {
  const isOverlook = (o:LayoutObject) => /^(?:land-\d+-)*aster-overlook$/.test(o.id) && o.piece==="parking-bay" && !o.solid;
  const sites = objects.filter(o => Object.hasOwn(definitions, o.id) || isOverlook(o));
  if (!sites.length) return;
  const byId = new Map(objects.map(object => [object.id, object]));
  const roads = objects.flatMap(o => {
    if (o.piece !== "excavated-road" || !o.solid) return [];
    const run = excavationRun(o);
    return run ? [{id:o.id, ...run}] : [];
  });
  const stops: DistrictPlace[] = [];
  for (const site of sites) {
    const parking = isOverlook(site);
    const { category, entranceId, doorstep }: PlaceDefinition = parking ? {category:"Parks"} : definitions[site.id];
    const marker = entranceId ? byId.get(entranceId) : undefined;
    if (entranceId && !marker) continue;
    const door = entrance(site, parking ? site : marker);
    if (doorstep) {
      const facade = entrance(site);
      if (Math.hypot(facade.x - door.x, facade.z - door.z) > 4 || Math.abs(facade.y - door.y) > 1) continue;
    }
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
      stops.push({...(parking ? door : curb.point), ...(parking && {parkingBayId:site.id}),
        roadId, placeId:site.id, name:site.name, category});
    }
  }
  bound.set(map,stops);
}
