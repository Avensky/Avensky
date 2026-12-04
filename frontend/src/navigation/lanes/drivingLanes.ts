import { modelAsset, modelSolid } from "../../worldBuilder/models/modelCatalog.ts";
import { laneObstacles } from "./laneObstacles.ts";
import measured from "./highwayCenterlines.json" with { type: "json" };
import { excavationRun } from "../../worldBuilder/generation/excavationProfile.ts";
import type { LayoutObject, V3 } from "../../worldBuilder/document/layoutDocument.ts";
import { roadAsset } from "../../worldBuilder/roads/roadCatalog.ts";
import { kitAsset } from "../../worldBuilder/mapKit/catalog.ts";
import { worldSocket } from "../../worldBuilder/mapKit/sockets.ts";

export type LanePoint = {
  x: number;
  y: number;
  z: number;
};
type Flow = "both" | "forward" | "reverse";
type Corridor = {
  road: string;
  a: LanePoint;
  b: LanePoint;
  width: number;
  flow: Flow;
  mode?: Transport;
};

export type Transport = "road" | "trolley";

export type DrivingLane = {
  mode: Transport;
  road: string;
  from: number;
  to: number;
  start: LanePoint;
  end: LanePoint;
  length: number;
  next: number[];
};

export type DrivingMap = {
  version: 1;
  junctions: LanePoint[];
  lanes: DrivingLane[];
};
const point = ([x, y, z]: V3): LanePoint => ({ x, y, z });

export const distance = (a: LanePoint, b: LanePoint) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

export function interpolate(a: LanePoint, b: LanePoint, t: number): LanePoint {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
}

function corridors(item: LayoutObject): Corridor[] {
  if (!item.solid)
    return [];
  const [w, h, d] = item.size;
  const [x, y, z] = item.position;
  const angle = item.yaw * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
  const local = (u: number, height: number, v: number) => ({ x: x + u * c + v * s, y: y + height, z: z - u * s + v * c });
  const line = (ux: number, vz: number, height: number, width: number, flow: Flow = "both"): Corridor => ({ road: item.id, a: local(-ux, height, -vz), b: local(ux, height, vz), width, flow });
  if (item.model && modelSolid("floor",item.model)) {
    const asset=modelAsset(item.model.asset);
    if (asset?.paths) return asset.paths.flatMap(path=>{
      const sx=w/asset.size[0], sz=d/asset.size[2];
      const points=path.points.map(([x,y,z])=>local(x*sx,y*h/asset.size[1],z*sz));
      return points.slice(1).map((b,i)=>{
        const a=points[i], dx=(b.x-a.x)/sx, dz=(b.z-a.z)/sz;
        const width=path.width*sx*sz*Math.hypot(dx,dz)/Math.hypot(dx*sx,dz*sz);
        return {road:item.id,a,b,width,flow:"both" as const};
      });
    });
  }
  if (item.road) {
    const asset = roadAsset(item.road.asset);
    if (!asset || !item.road.collision.surface)
      return [];
    const { min, max } = asset.surface;
    const width = (max[0] - min[0]) * w / asset.size[0], length = (max[2] - min[2]) * d / asset.size[2];
    const height = max[1] * h / asset.size[1];
    if (asset.id === "intersection")
      return [line(width / 2, 0, height, length), line(0, length / 2, height, width)];
    const flow = item.road.variant.flow;
    const direction = flow === "one-way-reverse" ? "reverse" :
      flow === "one-way-forward" || (flow === "source" && asset.id === "road_narrow") ? "forward" : "both";
    // The road kit's normalized forward axis is local -Z.
    return [line(0, -length / 2, height, width, direction)];
  }
  if (item.piece === "garage-turn" || item.piece === "garage-ramp-turn") {
    // Preserve the 24 ft aisle as a fraction of the 60 or 84 ft module when resized.
    const wraps = item.piece === "garage-ramp-turn";
    const aisle = w * 2 / (wraps ? 7 : 5);
    const lines = [line(w / 2, 0, h, d)];
    for (const offset of wraps ? [-aisle / 2, w / 2 - aisle / 2] : [0]) {
      lines.push({road: item.id, a: local(offset, h, -d / 2), b: local(offset, h, d / 2), width: aisle, flow: "both"});
    }
    return lines;
  }
  if (item.piece === "intersection")
    return [line(w / 2, 0, h, d), line(0, d / 2, h, w)];
  if (item.piece === "road")
    return [line(0, d / 2, h, w)];
  if (item.piece === "coastal-road" || item.piece === "canal-breakable")
    return w > d ? [line(w / 2, 0, h, d)] : [line(0, d / 2, h, w)];
  if (item.piece === "excavated-road" || item.piece === "trolley-track" || item.piece === "exchange-ramp") {
    const run = excavationRun(item);
    if (!run)
      return [];
    const { a, b, width } = run;
    return [{ road: item.id, a: point(a), b: point(b), width, flow: "both", mode: item.piece === "trolley-track" ? "trolley" : "road" }];
  }
  const asset = kitAsset(item.piece);
  if (asset?.sockets.length !== 2)
    return [];
  const [a, b] = asset.sockets.map(socket => worldSocket(item, asset, socket));
  const samples = (measured as Record<string, number[][]>)[item.piece];
  if (samples) {
    const deck = samples.map(([px, py, pz]) => local(px * w / asset.size[0], py * h / asset.size[1], pz * d / asset.size[2]));
    return deck.slice(1).map((end, i) => ({ road: item.id, a: deck[i], b: end, width: Math.min(a.width, b.width), flow: "both" }));
  }
  return [{ road: item.id, a: point(a.position), b: point(b.position), width: Math.min(a.width, b.width), flow: "both" }];
}
const seam = .14, grade = .25;
type Cut = {
  t: number;
  node: number;
};

export function buildDrivingMap(objects: readonly LayoutObject[], closed: ReadonlySet<string> = new Set()): DrivingMap {
  const roads = objects.filter(item => !closed.has(item.id)).flatMap(corridors).filter(r => distance(r.a, r.b) > .24 && r.width >= 2.2);
  const roadBlocked = laneObstacles(objects, closed, .85, 1.5);
  const railBlocked = roads.some(r => r.mode === "trolley") ? laneObstacles(objects, closed, 1.25, 3.7) : roadBlocked;
  const junctions: LanePoint[] = [], cuts: Cut[][] = roads.map(() => []);
  const buckets = new Map<string, number[]>();
  const modes: Transport[] = [];
  function node(p: LanePoint, mode: Transport) {
    const bx = Math.floor(p.x), bz = Math.floor(p.z);
    for (let i = bx - 1; i <= bx + 1; i++)
      for (let j = bz - 1; j <= bz + 1; j++) {
        for (const id of buckets.get(i + "," + j) ?? []) {
          const n = junctions[id];
          if (modes[id] === mode && Math.abs(n.y - p.y) <= grade && Math.hypot(n.x - p.x, n.z - p.z) <= seam)
            return id;
        }
      }
    modes.push(mode);
    const id = junctions.push(p) - 1, key = bx + "," + bz;
    if (!buckets.has(key))
      buckets.set(key, []);
    buckets.get(key)!.push(id);
    return id;
  }
  function cut(i: number, t: number, id: number) {
    if (!cuts[i].some(c => c.node === id))
      cuts[i].push({ t, node: id });
  }
  roads.forEach((r, i) => { cut(i, 0, node(r.a, r.mode ?? "road")); cut(i, 1, node(r.b, r.mode ?? "road")); });
  function join(i: number, t: number, j: number, u: number) {
    if ((roads[i].mode ?? "road") !== (roads[j].mode ?? "road"))
      return;
    if (t < -.00001 || t > 1.00001 || u < -.00001 || u > 1.00001)
      return;
    t = Math.max(0, Math.min(1, t));
    u = Math.max(0, Math.min(1, u));
    if (roads[i].mode === "trolley" && ((t > .001 && t < .999) || (u > .001 && u < .999)))
      return;
    const p = interpolate(roads[i].a, roads[i].b, t), q = interpolate(roads[j].a, roads[j].b, u);
    if (Math.abs(p.y - q.y) > grade || Math.hypot(p.x - q.x, p.z - q.z) > seam)
      return;
    const id = node(interpolate(p, q, .5), roads[i].mode ?? "road");
    cut(i, t, id);
    cut(j, u, id);
  }
  // Sweep in X; a road on a bridge only joins another surface at the same elevation.
  const order = roads.map((r, i) => ({ i, min: Math.min(r.a.x, r.b.x), max: Math.max(r.a.x, r.b.x) })).sort((a, b) => a.min - b.min);
  for (const [index, left] of order.entries()) {
    const i = left.i, a = roads[i], ax = a.b.x - a.a.x, az = a.b.z - a.a.z;
    for (let k = index + 1; k < order.length && order[k].min <= left.max + seam; k++) {
      const j = order[k].i, b = roads[j];
      if (Math.min(a.a.z, a.b.z) > Math.max(b.a.z, b.b.z) + seam || Math.min(b.a.z, b.b.z) > Math.max(a.a.z, a.b.z) + seam)
        continue;
      const bx = b.b.x - b.a.x, bz = b.b.z - b.a.z, dx = b.a.x - a.a.x, dz = b.a.z - a.a.z, determinant = ax * bz - az * bx;
      if (Math.abs(determinant) > .0001) {
        join(i, (dx * bz - dz * bx) / determinant, j, (dx * az - dz * ax) / determinant);
      }
      else {
        for (const t of [0, 1]) {
          const p = interpolate(a.a, a.b, t);
          join(i, t, j, ((p.x - b.a.x) * bx + (p.z - b.a.z) * bz) / (bx * bx + bz * bz));
          const q = interpolate(b.a, b.b, t);
          join(i, ((q.x - a.a.x) * ax + (q.z - a.a.z) * az) / (ax * ax + az * az), j, t);
        }
      }
    }
  }
  const lanes: DrivingLane[] = [], exits: number[][] = junctions.map(() => []);
  function lane(road: Corridor, from: number, to: number) {
    const a = junctions[from], b = junctions[to], length = Math.hypot(b.x - a.x, b.z - a.z);
    if (length < .2)
      return;
    const offset = road.flow === "both" && road.mode !== "trolley" ? Math.min(road.width * .24, 2.5) : 0;
    const rightX = -(b.z - a.z) * offset / length, rightZ = (b.x - a.x) * offset / length;
    const shift = (p: LanePoint) => ({ ...p, x: p.x + rightX, z: p.z + rightZ });
    // Reserve asphalt on either side of the junction for the steering arc.
    const trim = Math.min(7, length * .30) / length;
    const start = shift(interpolate(a, b, trim)), end = shift(interpolate(a, b, 1 - trim));
    if ((road.mode === "trolley" ? railBlocked : roadBlocked)(start, end, road.road))
      return;
    exits[from].push(lanes.length);
    lanes.push({ mode: road.mode ?? "road", road: road.road, from, to, start, end, length: distance(start, end), next: [] });
  }
  roads.forEach((road, i) => {
    const ordered = cuts[i].sort((a, b) => a.t - b.t);
    for (let k = 1; k < ordered.length; k++) {
      const a = ordered[k - 1].node, b = ordered[k].node;
      if (road.flow !== "reverse")
        lane(road, a, b);
      if (road.flow !== "forward")
        lane(road, b, a);
    }
  });
  for (const l of lanes)
    l.next = exits[l.to].filter(id => {
      const next = lanes[id];
      if (next.to === l.from)
        return false;
      const blocked = l.mode === "trolley" ? railBlocked : roadBlocked;
      let previous = l.end;
      for (const p of laneTurn(l, next)) {
        if (blocked(previous, p, l.road, next.road))
          return false;
        previous = p;
      }
      return true;
    });
  return { version: 1, junctions, lanes };
}

export function laneTurn(a: DrivingLane, b: DrivingLane): LanePoint[] {
  const reach = distance(a.end, b.start) * .45;
  const c = interpolate(a.end, a.start, -reach / a.length), d = interpolate(b.start, b.end, -reach / b.length);
  const steps = Math.max(2, Math.ceil(distance(a.end, b.start) / 1.4));
  return Array.from({ length: steps }, (_, i) => {
    const t = (i + 1) / steps;
    const p = interpolate(a.end, c, t), q = interpolate(c, d, t), r = interpolate(d, b.start, t);
    return interpolate(interpolate(p, q, t), interpolate(q, r, t), t);
  });
}
