import { districtAsphalt, downtownPavement } from "../../worldBuilder/roads/threeCityStreet.ts";
import { waterfrontPlaces } from "../../worldBuilder/generation/waterfrontPlaces.ts";
import type { LayoutObject } from "../../worldBuilder/document/layoutDocument";
import { drivingCorridors, type DrivingMap, type LanePoint } from "./drivingLanes.ts";
import { locateLane } from "./laneRoute.ts";

export type DistrictPlace = LanePoint & { placeId: string; parkingBayId?: string; roadId: string; name: string; category: string };
const bound = new WeakMap<DrivingMap, DistrictPlace[]>();
const empty: DistrictPlace[] = [];
export const districtPlaces = (map: DrivingMap | null) => (map && bound.get(map)) ?? empty;

type PlaceDefinition = { category: string; entranceId?: string; doorstep?: boolean };
const cityServicePlaces: Readonly<Record<string, PlaceDefinition>> = {
  "galleria-clothing": {category:"Shopping", entranceId:"galleria-clothing-gate"},
  "arcade-clothing": {category:"Shopping", entranceId:"arcade-clothing-gate"},
  "building-C2-C2-03": {category:"Police", entranceId:"orchard-police-gate"},
  "building-C3-B2-06": {category:"Police", entranceId:"port-police-gate"},
  "taxi-yard-sign": {category:"Transit", entranceId:"taxi-yard-gate"},
  "bus-yard-sign": {category:"Transit", entranceId:"bus-yard-gate"},
  "freight-warehouse": {category:"Freight", entranceId:"distribution-gate"},
  "public-gas-garage": {category:"Fuel", entranceId:"public-gas-gate"},
  "repair-shop-garage": {category:"Repair", entranceId:"repair-shop-gate"},
  "custom-shop-garage": {category:"Customization", entranceId:"custom-shop-gate"},
  "refinery-sign": {category:"Industry", entranceId:"refinery-gate-signpost"},
  "galleria-court-hall": {category:"Mall", entranceId:"galleria-clothing-gate"},
  "arcade-court-hall": {category:"Mall", entranceId:"arcade-clothing-gate"},
};
const definitions: Readonly<Record<string, PlaceDefinition>> = {
  ...waterfrontPlaces,
  ...cityServicePlaces,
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

export function bindDistrictPlaces(map: DrivingMap, objects: LayoutObject[], unavailable?: ReadonlySet<string>, additional: DistrictPlace[] = []) {
  const isOverlook = (o: LayoutObject) => /^(?:land-\d+-)*aster-overlook$/.test(o.id) && o.piece === "parking-bay" && !o.solid;
  const sites = objects.filter(o => !unavailable?.has(o.id) && (Object.hasOwn(definitions, o.id) || isOverlook(o)));
  if (!sites.length && !additional.length) return;
  const byId = new Map(objects.map(object => [object.id, object]));
  const waterfrontRoads = objects.filter(o=>o.piece==="excavated-road").flatMap(drivingCorridors);
  const cityRoads = sites.some(site=>Object.hasOwn(cityServicePlaces, site.id))
    ? objects.filter(o=>districtAsphalt(o) || downtownPavement(o)).flatMap(drivingCorridors)
    : [];
  const stops: DistrictPlace[] = [...additional];
  for (const site of sites) {
    const parking = isOverlook(site);
    const { category, entranceId, doorstep }: PlaceDefinition = parking ? {category:"Parks"} : definitions[site.id];
    const marker = entranceId ? byId.get(entranceId) : undefined;
    if (entranceId && (!marker || unavailable?.has(entranceId))) continue;
    const door = entrance(site, parking ? site : marker);
    if (doorstep) {
      const facade = entrance(site);
      if (Math.hypot(facade.x - door.x, facade.z - door.z) > 4 || Math.abs(facade.y - door.y) > 1) continue;
    }
    // Identify the physical street first. A barricade on its last segment
    // must not silently move the destination to a parallel or elevated road.
    let bestDistance = 22, roadId = "";
    const roads = Object.hasOwn(cityServicePlaces, site.id) ? cityRoads : waterfrontRoads;
    for (const {road, a, b} of roads) {
      const dx = b.x-a.x, dz = b.z-a.z;
      const t = Math.max(0, Math.min(1, ((door.x-a.x)*dx+(door.z-a.z)*dz)/(dx*dx+dz*dz || 1)));
      const dy = a.y+(b.y-a.y)*t-door.y;
      if (Math.abs(dy)>3) continue;
      const distance = Math.hypot(a.x+dx*t-door.x, dy, a.z+dz*t-door.z);
      if (distance<bestDistance) { bestDistance=distance; roadId=road; }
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
