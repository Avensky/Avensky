import type { LayoutObject, WorldLayout } from "./layoutDocument.ts";
import type { MapDocument } from "./mapDocument.ts";
import { sourceSpawns } from "./spawnDocument.ts";

/** The document owns an anchor and direction. The server derives all force parameters. */
export type TornadoRoute = { objectId: string; reverse: boolean };
export type Point = [number, number];
type Box = { center: Point; axis: Point; along: number; across: number };
const radius = 10;
const ground = new Set(["coastal-land", "coastal-land-bridge", "harbor-seabed", "terrain-grid"]);
export const isStormStrip = (o: LayoutObject) => o.piece === "terrain-sand" || o.piece === "terrain-mud";

export function validateTornadoRoute(value: unknown, ids: Set<string>) {
  const route = value as TornadoRoute;
  if (!route || typeof route.objectId !== "string" || typeof route.reverse !== "boolean" ||
      Object.keys(route).length !== 2 || !ids.has(route.objectId))
    throw Error("Choose a terrain strip and a direction for the tornado.");
}

function axes(o: LayoutObject): [Point, Point] {
  const angle = o.yaw * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
  return [[c, -s], [s, c]];
}

export function stripTrack(o: LayoutObject, reverse: boolean) {
  const [x, base, z] = o.position, [width, height, depth] = o.size;
  const axis = axes(o)[width >= depth ? 0 : 1];
  const half = Math.max(0, Math.min(80, Math.max(width, depth) / 2 - radius));
  const at = (d: number): Point => [x + axis[0] * d, z + axis[1] * d];
  const start = reverse ? half : -half;
  const corridor: Box = { center: [x, z], axis, along: half + radius, across: radius };
  return { from: at(start), to: at(-start), y: base + height, length: 2 * half, corridor };
}

// Project both oriented rectangles onto the four possible separating axes.
// Exact edge contact is safe since the wind tapers to zero at the boundary.
function overlaps(a: Box, b: Box) {
  const dx = b.center[0] - a.center[0], dz = b.center[1] - a.center[1];
  const reach = (r: Box, u: number, v: number) =>
    r.along * Math.abs(r.axis[0] * u + r.axis[1] * v) +
    r.across * Math.abs(r.axis[0] * v - r.axis[1] * u);
  const split = (u: number, v: number) =>
    Math.abs(dx * u + dz * v) >= reach(a, u, v) + reach(b, u, v) - .001;
  for (const [u, v] of [a.axis, b.axis]) if (split(u, v) || split(-v, u)) return false;
  return true;
}

function obstructs(track: ReturnType<typeof stripTrack>, base: number, o: LayoutObject) {
  const [x, y, z] = o.position, [w, h, d] = o.size;
  if (ground.has(o.piece) || o.piece === "coastal-water-visual") {
    const limit = o.piece === "coastal-water-visual" ? track.y : base;
    const top = Math.max(y + h, ...o.parts.map(p =>
      y + h * (p.position[1] + p.size[1] / 2 + Math.abs(p.rise ?? 0) / 2)));
    if (top <= limit + .001) return false;
  }
  const [axis, side] = axes(o);
  const hits = (center: Point, width: number, depth: number) =>
    overlaps(track.corridor, { center, axis, along: width / 2, across: depth / 2 });
  if (hits([x, z], w, d)) return true;
  return o.parts.some(p => {
    const u = p.position[0] * w, v = p.position[2] * d;
    return hits([x + u * axis[0] + v * side[0], z + u * axis[1] + v * side[1]],
      w * p.size[0], d * p.size[2]);
  });
}

/** Check the finished map, including generated team starts. Local drafts can
 * stay editable when later geometry changes temporarily block their route. */
export function routeConflict(layout: WorldLayout, map: MapDocument, route: TornadoRoute): string | null {
  if (layout.base !== "replace" || layout.repeat !== false || map.roads.length || map.buildings.length)
    return "Use a standalone, non-repeating district without legacy colliders.";
  const strip = layout.objects.find(o => o.id === route.objectId);
  if (!strip || !isStormStrip(strip)) return "Select a sand or mud strip.";
  const [part] = strip.parts;
  if (!strip.solid || strip.destruction?.enabled || strip.parts.length !== 1 ||
      !part || part.shape !== "box" || part.solid === false || part.rise !== undefined ||
      !part.size.every(n => n === 1) || !part.position.every((n, i) => n === (i === 1 ? .5 : 0)))
    return "Use a solid, flat strip without destruction.";
  const [width, , depth] = strip.size;
  if (Math.min(width, depth) < 20 || Math.max(width, depth) < 60)
    return "Resize the strip to at least 60 × 20 m.";
  const track = stripTrack(strip, route.reverse);
  const { center, axis } = track.corridor;
  for (const spawn of [...(layout.spawns ?? []), ...sourceSpawns(map)]) {
    const dx = spawn.position[0] - center[0], dz = spawn.position[2] - center[1];
    const along = Math.max(0, Math.abs(dx * axis[0] + dz * axis[1]) - track.length / 2);
    if (Math.hypot(along, dx * axis[1] - dz * axis[0]) < 30)
      return "Move " + spawn.id + " at least 30 m from the path.";
  }
  const obstacle = layout.objects.find(o => o !== strip && obstructs(track, strip.position[1], o));
  return obstacle ? "Clear the path near " + obstacle.name + " (" + obstacle.id + ")." : null;
}

// This preview uses the reviewed University Avenue road profile. It is
// conservative on edited drafts. Actual admission still requires Rapier.
export function universityPreviewConflict(layout: WorldLayout, strip: LayoutObject): string | null {
  const decks = [
    { id: "bin-mid-city-4", x: 630.15742, y: 30.45460, z: -460.95536, rise: .727498 },
    { id: "bin-mid-city-5", x: 691.62191, y: 30.78549, z: -462.33754, rise: .397817 },
  ];
  const near = (a: number[], b: number[]) => b.every((v, i) => Math.abs(a[i] - v) < .002);
  for (const { id, x, y, z, rise } of decks) {
    const o = layout.objects.find(item => item.id === id);
    const solids = o?.parts.filter(p => p.solid !== false);
    const p = solids?.[0];
    if (!o?.solid || o.destruction?.enabled || o.piece !== "excavated-road" || !near(o.position, [x, y, z]) ||
        !near(o.size, [62.72698, .6, 10.8]) || Math.abs(o.yaw - strip.yaw) > .001 ||
        !p || solids?.length !== 1 || p.shape !== "box" || !near(p.position, [0, .416667, 0]) ||
        !near(p.size, [1, .833333, 1]) || Math.abs((p.rise ?? 0) - rise) > .001)
      return "University Avenue changed. Review the exit road before using this plan.";
  }
  const path = stripTrack(strip, false);
  const [axis, side] = axes(strip);
  const corridor = (v: number, along: number, across: number) => {
    const center: Point = [strip.position[0] + side[0] * v, strip.position[2] + side[1] * v];
    return { ...path, corridor: { axis, center, along, across } };
  };
  const seam = corridor(10.45, 3.1, 1);
  const lanes = corridor(15.8, 43.05, 4.9);
  const obstacle = layout.objects.find(o => o !== strip && o.solid && !decks.some(d => d.id === o.id) &&
    (obstructs(seam, strip.position[1], o) || obstructs(lanes, strip.position[1], o)));
  return obstacle ? "Check the exit near " + obstacle.name + " (" + obstacle.id + ")." : null;
}
