import type { NavigationDestination } from "../../store/world/navigationStore";
import type { LayoutObject } from "../../worldBuilder/document/layoutDocument";
import { distance, interpolate, type DrivingMap } from "./drivingLanes.ts";
import { lanePath, locateLane, projectLane, routePoints, type LanePosition } from "./laneRoute.ts";
import { besideServiceStop, serviceTurnFilter, selectedServiceStop } from "./cityServiceRoutes.ts";
import { districtPlaces } from "./districtPlaces.ts";
import { parkingBays, trailStops } from "./liveDrivingMap.ts";

type Pose = { x: number; z: number; y?: number };
const routes = new WeakMap<DrivingMap, Map<string, number[] | null>>();

// The HUD and dashboard sample frequently. Only recompute shortest paths
// when the legal graph or endpoint lanes change, including a passed turn.
function pathBetween(map: DrivingMap, start: LanePosition, end: LanePosition, service?: ReturnType<typeof selectedServiceStop>, stopIndex = 0) {
  let paths = routes.get(map);
  if (!paths) routes.set(map, paths = new Map());
  const key = [service?.route.id, stopIndex, start.lane, end.lane, start.lane === end.lane && start.t > end.t].join("/");
  if (!paths.has(key)) {
    if (paths.size >= 16) paths.clear();
    paths.set(key, lanePath(map, start, end, service ? serviceTurnFilter(service.route, stopIndex) : undefined));
  }
  return paths.get(key);
}

function inside(bay: LayoutObject, p: Pose) {
  const [x, y, z] = bay.position, angle = bay.yaw * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  return p.y !== undefined && Math.abs(p.y - y) < 1.5 &&
    Math.abs((p.x-x)*c - (p.z-z)*s) <= bay.size[0]/2 &&
    Math.abs((p.x-x)*s + (p.z-z)*c) <= bay.size[2]/2;
}

// A double-loaded row can be accessed from either direction on its aisle.
// Check the untrimmed span for end stalls, then project onto the legal lanes.
// Never snap to a cross aisle, a parallel ramp behind the bay or another deck.
function approaches(map: DrivingMap, bay: LayoutObject) {
  const [x, y, z] = bay.position, angle = bay.yaw * Math.PI / 180;
  const nx = Math.sin(angle), nz = Math.cos(angle);
  const candidates: LanePosition[] = [];
  for (const [i, lane] of map.lanes.entries()) {
    if (lane.mode !== "road") continue;
    const a = map.junctions[lane.from], b = map.junctions[lane.to];
    const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz);
    if (!length || Math.abs(dx * nx + dz * nz) > length * .25) continue;
    const t = ((x - a.x) * dx + (z - a.z) * dz) / (length * length);
    if (t < 0 || t > 1) continue;
    const p = interpolate(a, b, t);
    const gap = (x - p.x) * nx + (z - p.z) * nz - bay.size[2] / 2;
    if (gap < 0 || gap > 5 || Math.abs(p.y - y) > .5) continue;
    candidates.push(projectLane(lane, i, { x, y, z }));
  }
  return candidates.sort((a,b) => a.distance - b.distance);
}

export function drivingDirections(map: DrivingMap, pose: Pose, heading: number | undefined, destination: NavigationDestination) {
  if (destination.serviceComplete) return null;
  const bays = parkingBays(map);
  const from = bays.find(bay => inside(bay, pose));
  const place = destination.placeId ? districtPlaces(map).find(p => p.placeId === destination.placeId) : undefined;
  if (destination.placeId && (!place || place.x !== destination.x || place.y !== destination.y || place.z !== destination.z)) return null;
  const bayId = destination.parkingBayId ?? place?.parkingBayId;
  const to = bayId ? bays.find(bay => bay.id === bayId) : undefined;
  if (bayId && (!to || !inside(to, destination))) return null;
  const starts = from ? approaches(map, from) : [locateLane(map, pose, heading)];
  if (destination.trailId) {
    const stop = trailStops(map).find(t=>t.trailId===destination.trailId);
    if (!stop || stop.x!==destination.x || stop.z!==destination.z || stop.y!==destination.y) return null;
    if (Math.hypot(pose.x-stop.x,(pose.y ?? stop.y)-stop.y,pose.z-stop.z)<8) return [stop];
    const goals = map.lanes.flatMap((lane,i)=>{
      if (lane.road!==stop.trailId) return [];
      const projection=projectLane(lane,i,stop);
      return projection.distance<3 ? [projection] : [];
    });
    // Both directions pass the waypoint. Pick the shorter legal approach
    // even when the driver gets there from the opposite end of the beach.
    let best = Infinity, result = null;
    for (const start of starts) {
      if (!start || start.distance>80) continue;
      for (const goal of goals) {
        const path = pathBetween(map,start,goal);
        if (!path) continue;
        const points = routePoints(map,path,start.point,goal.point,pose);
        const length=points.reduce((n,p,i)=>i ? n+distance(points[i-1],p) : n,0);
        if (length<best) { result=points; best=length; }
      }
    }
    return result;
  }
  if (place?.parkingBayId && (!to || to.id !== place.parkingBayId)) return null;
  if (to && place && inside(to, pose)) return [place];
  if (place && !to && Math.hypot(pose.x-place.x, (pose.y ?? place.y)-place.y, pose.z-place.z)<8) return [place];
  const service = selectedServiceStop(map, destination);
  if (destination.serviceRouteId && !service) return null;
  if (service && besideServiceStop(destination, pose)) return [service.stop.position.point];
  const goals = service ? [service.stop.position] : to ? approaches(map, to).filter(p => !place || map.lanes[p.lane].road === place.roadId)
    : [locateLane(map, destination, undefined, "road", place?.roadId)];
  for (const start of starts) {
    if (!start || start.distance > 80) continue;
    for (const goal of goals) {
      if (!goal || goal.distance > 80) continue;
      const path = pathBetween(map, start, goal, service, destination.stopIndex);
      if (path) {
        const points = routePoints(map, path, start.point, goal.point, pose);
        if (to && place) points.push(place);
        return points;
      }
    }
  }
  return null;
}
