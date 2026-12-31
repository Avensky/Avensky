import type { NavigationDestination } from "../../store/world/navigationStore";
import type { DistrictPlace } from "./districtPlaces.ts";
import { industryFrontages, type IndustryFrontage } from "./threeCityIndustry.ts";
import type { DrivingLane, DrivingMap, LanePoint } from "./drivingLanes.ts";
import { lanePath, projectLane, routePoints, type LanePosition } from "./laneRoute.ts";

// Design positions sit on the right-hand lane next to each service frontage.
// Bind them to an open piece of the surveyed asphalt each time the graph changes.
type Frontage = { name: string; road: string; x: number; z: number; heading: readonly [number, number] };
const frontages = {
  ...industryFrontages,
  plaza: {name: "Works Plaza deliveries", road: "drivable-city-3-avenue-3-0", x: 1505, z: 27.5, heading: [-1, 0]},
  dockStop: {name: "Dock Street stop", road: "drivable-city-3-avenue-3-0", x: 1245, z: 32.5, heading: [1, 0]},
  worksStop: {name: "Works Plaza stop", road: "drivable-city-3-avenue-3-0", x: 1505, z: 32.5, heading: [1, 0]},
  harborStop: {name: "Harbor Street stop", road: "drivable-city-3-avenue-3-1", x: 1635, z: 32.5, heading: [1, 0]},
} as const satisfies Record<string, Frontage>;

type Plan = {id: string; name: string; vehicle: string; stops: readonly (keyof typeof frontages)[]; articulated?: boolean; minutes?: readonly number[]};
const plans: Plan[] = [
  {id: "eastbank-deliveries", name: "Local deliveries", vehicle: "Delivery truck", stops: ["warehouse", "plaza"]},
  {id: "eastbank-fuel", name: "Refinery fuel run", vehicle: "Oil tanker", articulated: true, stops: ["refinery", "fuel"]},
  {id: "eastbank-freight", name: "Port container haul", vehicle: "Volvo tractor + container trailer", articulated: true, stops: ["quay", "warehouse"]},
  {id: "eastbank-bus", name: "Eastbank Crosstown", vehicle: "Bus", stops: ["dockStop", "worksStop", "harborStop"], minutes: [0, 2, 4]},
  {id:"three-cities-industry", name:"Cross-city industry deliveries", vehicle:"Delivery truck",
    stops:["downtownYard","quay","yellowBrick","freightRow","dockside","eastCanal","freightServices","performance",
      "foundryRow","autoRepair","freightCourt","fuel","canalBrick","publicWorks","warehouse","storage","refinery"]},
];

export type CityServiceRoute = {
  id: string; name: string; vehicle: string;
  stops: { name: string; position: LanePosition }[];
  points: LanePoint[];
  articulated?: boolean;
  /** Planned offsets in minutes from an outbound departure every quarter hour. */
  minutes?: readonly number[];
};
const bindings = new WeakMap<DrivingMap, CityServiceRoute[]>();
export const cityServiceRoutes = (map: DrivingMap | null) => (map && bindings.get(map)) ?? [];

function bindStop(map: DrivingMap, site: Frontage, originX: number, originZ: number) {
  const target = { x: site.x + originX, y: .06, z: site.z + originZ };

  let best: LanePosition | undefined;
  for (const [i, lane] of map.lanes.entries()) {
    if (lane.road !== site.road) continue;
    const dx = lane.end.x - lane.start.x, dz = lane.end.z - lane.start.z;
    if (dx * site.heading[0] + dz * site.heading[1] < .85 * Math.hypot(dx, dz)) continue;
    const projected = projectLane(lane, i, target);
    if (projected.distance <= 6 && Math.abs(projected.point.y - target.y) < 1 &&
        (!best || projected.distance < best.distance)) best = projected;
  }
  return best && {name: site.name, position: best};
}

/** Tight right turns clip the inside curb with a long trailer. On this industrial
 * grid the loading gates have surveyed alternatives using the wider left turns. */
export function eastbankTruckTurn(from: DrivingLane, to: DrivingLane) {
  if (!from.road.startsWith("drivable-city-3-") || !to.road.startsWith("drivable-city-3-")) return true;
  const ax = from.end.x - from.start.x, az = from.end.z - from.start.z;
  const bx = to.end.x - to.start.x, bz = to.end.z - to.start.z;
  const turningRight = ax * bz - az * bx > 0;
  const straightAhead = ax * bx + az * bz >= Math.hypot(ax, az) * Math.hypot(bx, bz) * Math.cos(Math.PI / 6);
  return !turningRight || straightAhead;
}

// This job dispatches the Downtown-to-quay leg over the new viaduct. Drivers
// who are already on the original estuary bridge can still finish crossing it.
function viaductDeliveryTurn(from: DrivingLane, to: DrivingLane) {
  return !to.road.startsWith("city-estuary-") || from.road.startsWith("city-estuary-");
}

export function serviceTurnFilter(route: Pick<CityServiceRoute,"id"|"articulated">, stopIndex: number) {
  if (route.id === "three-cities-industry" && stopIndex === 1) return viaductDeliveryTurn;
  if (route.articulated && stopIndex > 0) return eastbankTruckTurn;
}

export function bindCityServiceRoutes(map: DrivingMap, originX: number, originZ: number, availableSites: ReadonlySet<string>) {
  const available = (site: IndustryFrontage) => availableSites.has(site.siteId) &&
    (!site.facilityId || availableSites.has(site.facilityId));
  const stops = Object.fromEntries(Object.entries(frontages).map(([id, site]) => [id, bindStop(map, site, originX, originZ)]));
  const routes: CityServiceRoute[] = [];
  const hasGardensApproach = map.lanes.some(lane => lane.road === "inner-viaduct-gardens-approach");
  for (const plan of plans) {
    if (plan.id === "three-cities-industry" && (!hasGardensApproach ||
        !Object.values(industryFrontages).every(available))) continue;
    const bound = plan.stops.map(id => stops[id]);
    if (!bound.every(stop => stop !== undefined)) continue;
    const points: LanePoint[] = [];
    for (let i = 1; i < bound.length; i++) {
      const start = bound[i - 1].position, end = bound[i].position;
      const path = lanePath(map, start, end, serviceTurnFilter(plan, i));
      if (!path) break;
      if (plan.id === "three-cities-industry" && i === 1 &&
          (!path.some(lane => map.lanes[lane].road === "inner-viaduct-gardens-approach") ||
           !path.some(lane => map.lanes[lane].road.startsWith("inner-viaduct-east-approach-")))) break;
      const leg = routePoints(map, path, start.point, end.point);
      points.push(...(i === 1 ? leg : leg.slice(1)));
      if (i === bound.length - 1) routes.push({...plan, stops: bound, points});
    }
  }
  bindings.set(map, routes);
  // These four sites already have individual Places entries at their gates.
  // Other industry curbs can be selected directly, even if a different stop
  // or a viaduct section has closed the through itinerary.
  const alreadyListed = new Set(["warehouse", "refinery", "performance", "autoRepair"]);
  const places: DistrictPlace[] = [];
  for (const [id, site] of Object.entries(industryFrontages)) {
    const stop = stops[id];
    if (!hasGardensApproach || !stop || !available(site) || alreadyListed.has(id)) continue;
    places.push({...stop.position.point, name:site.name, placeId:site.siteId, roadId:site.road, category:"Industry"});
  }
  return places;
}

export function serviceDestination(route: CityServiceRoute, index: number): NavigationDestination {
  return {...route.stops[index].position.point, serviceRouteId: route.id, stopIndex: index};
}

export function selectedServiceStop(map: DrivingMap | null, destination: NavigationDestination | null) {
  if (!destination?.serviceRouteId || destination.stopIndex === undefined) return;
  const route = cityServiceRoutes(map).find(r => r.id === destination.serviceRouteId);
  const stop = route?.stops[destination.stopIndex];
  if (!route || !stop) return;
  const point = stop.position.point;
  if (point.x === destination.x && point.y === destination.y && point.z === destination.z) return {route, stop};
}

export function nextServiceDestination(map: DrivingMap | null, current: NavigationDestination) {
  if (current.serviceComplete || current.stopIndex === undefined) return;
  const service = selectedServiceStop(map, current);
  if (!service) return;
  const next = current.stopIndex + 1;
  return next < service.route.stops.length ? serviceDestination(service.route, next) : {...current, serviceComplete: true as const};
}

export function besideServiceStop(stop: NavigationDestination, pose: {x: number; y?: number; z: number}) {
  return stop.y !== undefined && pose.y !== undefined && Math.abs(pose.y - stop.y) <= 3 &&
    Math.hypot(pose.x - stop.x, pose.z - stop.z) <= 3.5;
}

/** Require low speed and the correct carriageway and deck to advance the itinerary. */
export function atServiceStop(stop: NavigationDestination, [x, y, z]: readonly number[], speed: number) {
  return Math.abs(speed) < 1 && besideServiceStop(stop, {x, y, z});
}
