import type { PhysicsSnapshot } from "../../store/session/networkStore";
import type { MapSnapshot } from "../../store/world/worldStore";
import { destroyedAssetKey } from "../../world/destroyedAssets.ts";
import { bridgeAngle } from "../../world/props/bridgeMotion.ts";
import type { LayoutObject, WorldLayout } from "../../worldBuilder/document/layoutDocument";
import { buildDrivingMap, hasDrivingSurface, type DrivingMap } from "./drivingLanes.ts";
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
  const damage = destroyedAssetKey(snapshot?.asset_health);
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
  if (!repeats) {
    parking.set(map, objects.filter(o => o.piece === "parking-bay" && !o.solid));
    // Bind the starting gate in the same shifted coordinates as the lane graph.
    const course = layoutCircuit(layout);
    if (course) circuits.set(map, { name: course.name, track: bindCircuit(map, objects, course) });
  }
  cache.set(world, { closed, tx, tz, map });
  return map;
}
