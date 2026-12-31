import type { PhysicsSnapshot } from "../../store/session/networkStore";
import type { MapSnapshot } from "../../store/world/worldStore";
import { destroyedAssetKey } from "../../world/destroyedAssets.ts";
import { bridgeAngle } from "../../world/props/bridgeMotion.ts";
import type { LayoutObject, WorldLayout } from "../../worldBuilder/document/layoutDocument";
import { buildDrivingMap, hasDrivingSurface, type DrivingMap } from "./drivingLanes.ts";
import { summitTiming } from "./summitTrial.ts";
import type { CircuitTiming } from "./viaductLap.ts";
import { ridgeTunnelPlaces } from "./ridgeTunnel.ts";
import { binationalPlaces } from "./binationalPlaces.ts";
import { bindCityServiceRoutes } from "./cityServiceRoutes.ts";
import { bindDistrictPlaces, type DistrictPlace } from "./districtPlaces.ts";
import { bindCircuit, layoutCircuit, type LaneCircuit } from "./quayCircuit.ts";

const metadata = new WeakMap<WorldLayout, { lifts: string[]; network: boolean }>();
function describe(layout: WorldLayout) {
  let info = metadata.get(layout);
  if (!info) {
    info = {
      lifts: layout.objects.filter(o => o.piece === "canal-lift").map(o => o.id),
      // An isolated stunt ramp over a legacy city must not replace its streets.
      network: layout.objects.some(o => (layout.base !== "overlay" ||
        !["ramp", "coastal-ramp", "ramp-low", "ramp-roof", "launch-gallery"].includes(o.piece)) && hasDrivingSurface(o)),
    };
    metadata.set(layout, info);
  }
  return info;
}

// Motion ticks must not invalidate the graph every frame. Close on the raise
// command and keep both leaves unavailable until the deck has settled.
export function roadClosures(layout?: WorldLayout, snapshot?: PhysicsSnapshot | null) {
  if (!layout) return "";
  // Runtime panel and lamp IDs never own lanes. Keep authored obstacles
  // in the closure key so removing a barricade can still reopen a route.
  const keys = destroyedAssetKey(snapshot?.asset_health);
  const damage = keys.includes("@")
    ? keys.split("|").filter(id => !/^(?:-?\d+,-?\d+\/)?@/.test(id)).join("|")
    : keys;
  const { lifts } = describe(layout);
  if (!lifts.length) return damage;
  const motion = snapshot?.drawbridge;
  if (!snapshot || motion?.broken || motion?.target_angle || bridgeAngle(snapshot.tick, motion) > 1e-6)
    return [...lifts, damage].join("|");
  return damage;
}

const parking = new WeakMap<DrivingMap, LayoutObject[]>();
export const parkingBays = (map: DrivingMap) => parking.get(map) ?? [];
const circuits = new WeakMap<DrivingMap, { name: string; track: LaneCircuit | null }>();
export const liveCircuit = (map: DrivingMap | null) => map && circuits.get(map);

const summitTrials=new WeakMap<DrivingMap,CircuitTiming>();
export const liveSummitTrial=(map:DrivingMap|null)=>map ? summitTrials.get(map) : undefined;

const cache = new WeakMap<MapSnapshot, { closed: string; tx: number; tz: number; map: DrivingMap }>();
function shifted(objects: LayoutObject[], [x,y,z]: number[], prefix = ""): LayoutObject[] {
  if (!(x || y || z || prefix)) return objects;
  return objects.map(o => ({
    ...o, id: prefix + o.id,
    position: [o.position[0] + x, o.position[1] + y, o.position[2] + z],
  }));
}

/** Share the installed, world-space graph between the HUD and the physical
 * console. An empty graph still owns a closed road network. Only an absent
 * authored network permits the legacy collider router. */
export function liveDrivingMap(world: MapSnapshot | null, closed: string, x: number | null, z: number | null): DrivingMap | null {
  const layout = world?.authored_layout;
  if (!world || !layout || (world.map_id !== "harbor_gate" && !describe(layout).network)) return null;
  const repeats = layout.repeat !== false;
  const tx = repeats ? Math.floor((x ?? 0) / world.cell[0]) : 0;
  const tz = repeats ? Math.floor((z ?? 0) / world.cell[1]) : 0;
  const last = cache.get(world);
  if (last && last.closed === closed && last.tx === tx && last.tz === tz) return last.map;

  const unavailable = new Set(closed.split("|").filter(Boolean));
  let objects: LayoutObject[];
  if (repeats) {
    // Match loaded chunks only. Bound work on streamed cities to the driver's
    // tile and its neighbours, preserving connections across tile seams.
    objects = world.chunks.flatMap(chunk => {
      if (Math.abs(chunk.x - tx) > 1 || Math.abs(chunk.z - tz) > 1) return [];
      const prefix = chunk.x + "," + chunk.z + "/";
      for (const lift of describe(layout).lifts)
        if (unavailable.has(lift)) unavailable.add(prefix + lift);
      return shifted(layout.objects, chunk.origin, prefix);
    });
  } else {
    const [ax, az] = world.layout?.kind === "fixed_grid" ? world.layout.origin : [0, 0];
    objects = ax || az ? shifted(layout.objects, [ax * world.cell[0], 0, az * world.cell[1]]) : layout.objects;
  }
  const map = buildDrivingMap(objects, unavailable);
  bindTrails(map, objects);
  if (!repeats) {
    let cityPlaces: DistrictPlace[] = [];
    if (world.map_id === "american_three_cities") {
      const origin = world.layout?.kind === "fixed_grid" ? world.layout.origin : [0, 0];
      cityPlaces = bindCityServiceRoutes(map, origin[0] * world.cell[0], origin[1] * world.cell[1],
        new Set(objects.filter(object => !unavailable.has(object.id)).map(object => object.id)));
      cityPlaces.push(...ridgeTunnelPlaces(map,objects,unavailable));
    }
    if (world.map_id==="mini_san_diego") {
      const trial=summitTiming(objects,unavailable);
      if (trial)summitTrials.set(map,trial);
    }
    if (objects.some(o => o.id === "bin-horton-cross-1-1-0" || o.id === "bi-soler-tunnel-0")) {
      cityPlaces.push(...binationalPlaces(map, objects, unavailable));
    }
    bindDistrictPlaces(map, objects, unavailable, cityPlaces);
    parking.set(map, objects.filter(o => o.piece === "parking-bay" && !o.solid));
    // Bind the starting gate in the same shifted coordinates as the lane graph.
    const course = layoutCircuit(layout);
    if (course) circuits.set(map, { name: course.name, track: bindCircuit(map, objects, course) });
  }
  cache.set(world, { closed, tx, tz, map });
  return map;
}

type TrailStop = { trailId: string; name: string; x: number; y: number; z: number; surface: "sand" | "dirt" };
const trails = new WeakMap<DrivingMap, TrailStop[]>();
export const trailStops = (map: DrivingMap | null) => (map && trails.get(map)) ?? [];

function bindTrails(map: DrivingMap, objects: LayoutObject[]) {
  const stops: TrailStop[] = [];
  for (const o of objects) {
    const grid = o.terrain;
    if (!grid?.trail || !o.solid || (grid.surface !== "sand" && grid.surface !== "dirt")) continue;
    // Only advertise a named waypoint when its actual middle segment is
    // open. Keep it on the centreline so either direction can reach it.
    const i = 3*Math.floor((grid.points.length/3-1)/2)+1;
    const [u,h,v] = grid.points[i].map((n,k)=>(n+grid.points[i+3][k])*o.size[k]/2);
    const yaw=o.yaw*Math.PI/180, c=Math.cos(yaw), s=Math.sin(yaw);
    const x=o.position[0]+u*c+v*s, y=o.position[1]+h, z=o.position[2]-u*s+v*c;
    if (!map.lanes.some(l=>l.road===o.id && Math.hypot((l.start.x+l.end.x)/2-x,(l.start.z+l.end.z)/2-z)<3)) continue;
    stops.push({trailId:o.id,name:o.name,surface:grid.surface,x,y,z});
  }
  trails.set(map,stops);
}
