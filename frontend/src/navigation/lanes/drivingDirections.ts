import type { NavigationDestination } from "../../store/world/navigationStore";
import type { LayoutObject } from "../../worldBuilder/document/layoutDocument";
import { distance, interpolate, type DrivingMap, type LanePoint } from "./drivingLanes.ts";
import { centralParkingAccess } from "./centralParking.ts";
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

type Access = NonNullable<ReturnType<typeof centralParkingAccess>>;
type Stop = { access: Access; point: LanePoint; parked: boolean };
type Approach = LanePosition & { via?: LanePoint };
const driveways = new WeakMap<DrivingMap, Access[]>();

function parkingStop(bay: LayoutObject): Stop | undefined {
  const access = centralParkingAccess(bay);
  if (!access) return;
  const [x,y,z] = bay.position;
  return { access, point: { x, y: y-.003, z }, parked: true };
}

// Keep the route on the driveway while backing out or passing an earlier
// stall. Snapping to the closest street here can cut through a building.
function inDriveway(map: DrivingMap, pose: Pose): Stop | undefined {
  if (pose.y === undefined) return;
  let entries = driveways.get(map);
  if (!entries) {
    entries = [];
    for (const bay of parkingBays(map)) {
      const entry = centralParkingAccess(bay);
      if (entry && !entry.curb) entries.push(entry);
    }
    driveways.set(map, entries);
  }
  for (const access of entries) {
    const { mouth, aisle } = access;
    const dx = aisle.x-mouth.x, dz = aisle.z-mouth.z, length = Math.hypot(dx,dz);
    const along = ((pose.x-mouth.x)*dx + (pose.z-mouth.z)*dz)/length;
    // The first six metres are still in the two-way street.
    if (along < 6 || along > length+3) continue;
    const p = interpolate(mouth, aisle, Math.min(1, along/length));
    if (Math.hypot(p.x-pose.x,p.z-pose.z) <= 3 && Math.abs(p.y-pose.y) < 1.5)
      return { access, point: { x:pose.x, y:p.y, z:pose.z }, parked:false };
  }
}

function streetApproaches(map: DrivingMap, stop: Stop, leaving: boolean) {
  const { road, mouth, aisle, curb } = stop.access;
  const candidates: Approach[] = [];
  for (const [i,lane] of map.lanes.entries()) {
    if (lane.mode !== "road" || lane.road !== road) continue;
    const projection = projectLane(lane, i, mouth);
    if (Math.abs(projection.point.y-mouth.y) > .5) continue;
    const a = map.junctions[lane.from], b = map.junctions[lane.to];
    const dx = b.x-a.x, dz = b.z-a.z, length = Math.hypot(dx,dz);
    if (!length) continue;
    const along = ((mouth.x-a.x)*dx + (mouth.z-a.z)*dz)/length;
    if (along < -.01 || along > length+.01) continue;
    const forward = ((aisle.x-mouth.x)*dx + (aisle.z-mouth.z)*dz)/length;
    if (Math.abs(forward) > 1) {
      // The court entrance continues through the final junction. Its mouth
      // is offset from the street axis and beyond the trimmed lane endpoint.
      if ((forward < 0) !== leaving || distance(leaving ? a : b, mouth) > 3) continue;
      candidates.push({ ...projection, via:mouth });
    } else {
      // Approach from the adjacent lane on the same side of the centerline.
      if (Math.abs((mouth.x-a.x)*dz - (mouth.z-a.z)*dx) > .1*length) continue;
      const side = curb ? stop.point : aisle;
      if ((side.x-mouth.x)*(projection.point.x-mouth.x) +
          (side.z-mouth.z)*(projection.point.z-mouth.z) <= 0) continue;
      candidates.push(projection);
    }
  }
  return candidates;
}

function toStreet(stop: Stop, approach: Approach) {
  const points = [stop.point];
  if (stop.parked && !stop.access.curb) points.push(stop.access.aisle);
  if (approach.via) points.push(approach.via);
  return points;
}

// A double-loaded row can be accessed from either direction on its aisle.
// Check the untrimmed span for end stalls, then project onto the legal lanes.
// Never snap to a cross aisle, a parallel ramp behind the bay or another deck.
function approaches(map: DrivingMap, bay: LayoutObject) {
  // A moved or stale city marker has no verified access to its former road.
  if (bay.id.startsWith("sd-park-")) return [];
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
  const exit = from ? parkingStop(from) : inDriveway(map, pose);
  const entry = to && parkingStop(to);
  if (entry && from === to) return [entry.point];
  const starts = exit ? streetApproaches(map, exit, true) : from ? approaches(map, from) : [locateLane(map, pose, heading)];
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
        if (exit) points.unshift(...toStreet(exit,start));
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
  if (exit && entry && !entry.access.curb && !exit.access.curb &&
      exit.access.road === entry.access.road && distance(exit.access.mouth,entry.access.mouth) < .01) {
    const points = exit.parked ? [exit.point, exit.access.aisle] : [exit.point];
    points.push(entry.access.aisle, entry.point);
    return points.filter((p,i) => !i || distance(p, points[i-1]) > .005);
  }
  const goals = service ? [service.stop.position] : entry ? streetApproaches(map, entry, false)
    : to ? approaches(map, to).filter(p => !place || map.lanes[p.lane].road === place.roadId)
    : [locateLane(map, destination, undefined, "road", place?.roadId)];
  for (const start of starts) {
    if (!start || start.distance > 80) continue;
    for (const goal of goals) {
      if (!goal || goal.distance > 80) continue;
      const path = pathBetween(map, start, goal, service, destination.stopIndex);
      if (path) {
        const points = routePoints(map, path, start.point, goal.point, pose);
        if (exit) points.unshift(...toStreet(exit,start));
        if (entry) points.push(...toStreet(entry,goal).reverse());
        if (to && place) points.push(place);
        return points;
      }
    }
  }
  return null;
}
