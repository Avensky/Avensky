import { deckBreak, laneDeck, onDeck } from "./viaductLaneSurface.ts";
import { distance, interpolate, laneTurn, type DrivingLane, type DrivingMap, type LanePoint, type Transport } from "./drivingLanes.ts";
import {filletOffsetSockets, type OffsetSocketJoin} from './offsetSocketTurn.ts';

export type LanePosition = {
  lane: number;
  t: number;
  point: LanePoint;
  distance: number;
};

export function projectLane(l: DrivingLane, lane: number, p: { x: number; z: number; y?: number }): LanePosition {
  const dx = l.end.x - l.start.x, dz = l.end.z - l.start.z, squared = dx * dx + dz * dz;
  const t = Math.max(0, Math.min(1, ((p.x - l.start.x) * dx + (p.z - l.start.z) * dz) / (squared || 1)));
  const point = onDeck(interpolate(l.start, l.end, t),laneDeck(l));
  const gap = Math.hypot(p.x - point.x, p.z - point.z, p.y === undefined ? 0 : p.y - point.y);
  return { lane, t, point, distance: gap };
}

export function locateLane(map: DrivingMap, p: {
  x: number;
  z: number;
  y?: number;
}, heading?: number, mode: Transport = "road", road?: string): LanePosition | null {
  let best: LanePosition | null = null, score = Infinity;
  for (const [lane, l] of map.lanes.entries()) {
    if (l.mode !== mode || (road !== undefined && l.road !== road))
      continue;
    const candidate = projectLane(l, lane, p);
    const dx = l.end.x - l.start.x, dz = l.end.z - l.start.z, length = Math.hypot(dx, dz);
    const alignment = heading === undefined ? 0 : 1 - (Math.sin(heading) * dx + Math.cos(heading) * dz) / length;
    // Never let a favorable heading on the overpass beat the driver's deck.
    const height = heading === undefined || p.y === undefined ? 0 : Math.abs(p.y - candidate.point.y);
    const cost = candidate.distance + alignment * 5 + 4 * Math.max(0, height - 1.25);
    if (cost < score) {
      best = candidate;
      score = cost;
    }
  }
  return best;
}
/** Dijkstra on legal exits only. A destination behind the driver on the same
 * one-way lane requires a legal lap back to that lane. */

export function lanePath(map: DrivingMap, start: Pick<LanePosition, "lane" | "t">, end: Pick<LanePosition, "lane" | "t">,
  allowTurn?: (from: DrivingLane, to: DrivingLane) => boolean): number[] | null {
  if (start.lane === end.lane && start.t <= end.t)
    return [start.lane];
  const cost = new Map<number, number>(), parent = new Map<number, number>(), open = new Set<number>();
  function visit(from: number, to: number, d: number) {
    if (d >= (cost.get(to) ?? Infinity))
      return;
    cost.set(to, d);
    parent.set(to, from);
    open.add(to);
  }
  const first = map.lanes[start.lane];
  for (const n of first.next)
    if (!allowTurn || allowTurn(first, map.lanes[n])) visit(-1, n, distance(first.end, map.lanes[n].start));
  while (open.size) {
    let current = -1, best = Infinity;
    for (const n of open)
      if (cost.get(n)! < best) {
        current = n;
        best = cost.get(n)!;
      }
    if (current === end.lane) {
      const path = [];
      for (let n = current; n !== -1; n = parent.get(n)!)
        path.push(n);
      return [start.lane, ...path.reverse()];
    }
    open.delete(current);
    const l = map.lanes[current];
    for (const n of l.next)
      if (!allowTurn || allowTurn(l, map.lanes[n])) visit(current, n, best + l.length + distance(l.end, map.lanes[n].start));
  }
  return null;
}

export function routePoints(map: DrivingMap, path: number[], start: LanePoint, end: LanePoint,
  pose?: {x:number;z:number;y?:number}) {
  const points = [start], joins:OffsetSocketJoin[]=[];
  for (let i = 0; i < path.length - 1; i++) {
    const a = map.lanes[path[i]], b = map.lanes[path[i + 1]];
    const seam = deckBreak(a,points[points.length-1],a.end);
    if (seam) points.push(seam);
    points.push(a.end);
    const before=points.length-1;
    points.push(...laneTurn(a, b));
    joins.push({from:path[i],to:path[i+1],pathIndex:i,before,after:points.length-1});
  }
  const seam = deckBreak(map.lanes[path[path.length-1]],points[points.length-1],end);
  if (seam) points.push(seam);
  points.push(end);
  return filletOffsetSockets(map,path,points,joins,pose).filter((p,i,all)=>!i||distance(p,all[i-1])>.005);
}
