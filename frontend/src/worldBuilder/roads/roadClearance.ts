import type { RoadLink, RoadV3 } from "./regionalRoadNetwork.ts";

/** Game metres. Width includes shoulders, depth reaches the lowest overhead obstruction. */
export type DistrictLink = RoadLink & {
  widthM: number;
  fromLevel: number;
  toLevel: number;
  deckDepthM?: number;
  /** Straight mainline sharing this right-hand ramp's planar apron. */
  taperBeside?: string;
};

type Point = { x: number; z: number };
type Strip = ReturnType<typeof strip>;
const epsilon = 1e-8;

function bounds(corners: Point[]) {
  const xs = corners.map(p => p.x), zs = corners.map(p => p.z);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
}

function strip(link: DistrictLink, i: number) {
  const a = link.path[i], b = link.path[i + 1];
  const dx = b[0] - a[0], dz = b[2] - a[2], run = Math.hypot(dx, dz);
  const ux = dx / run, uz = dz / run, half = link.widthM / 2;
  const along = (p: Point) => (p.x - a[0]) * ux + (p.z - a[2]) * uz;
  const across = (p: Point) => (p.z - a[2]) * ux - (p.x - a[0]) * uz;
  const height = (p: Point) => a[1] + (b[1] - a[1]) * along(p) / run;
  const corner = (v: RoadV3, side: number) => ({ x: v[0] - uz * side, z: v[2] + ux * side });
  const corners = [corner(a, half), corner(b, half), corner(b, -half), corner(a, -half)];
  return {
    link, i, corners, along, across, height, half, run, ux, uz,
    outer: (p: Point) => half - across(p),
    inner: (p: Point) => half + across(p),
    ...bounds(corners),
    start: i === 0 ? link.from : undefined,
    end: i === link.path.length - 2 ? link.to : undefined,
  };
}

// A ramp centerline starts or ends inside the through pavement. Count only
// the additional shoulder-to-shoulder area. Stations and heights follow the
// mainline plane, not the normal of each turning GPS chord.
export class InvalidTaper extends Error {
  readonly linkId: string;
  constructor(linkId: string) {
    super("Check the right-hand taper against its through lane, plane and levels");
    this.linkId = linkId;
  }
}

function taperStrips(link: DistrictLink, main?: DistrictLink): Strip[] {
  const invalid = () => new InvalidTaper(link.id);
  if (!main || main.kind !== "motorway" || main.path.length !== 2 || main.taperBeside !== undefined ||
      link.kind !== "motorway_link" || link.direction !== "one_way" || main.direction !== "one_way" ||
      link.lanes !== 1 || main.lanes !== 1 || !Number.isSafeInteger(main.fromLevel) ||
      link.widthM !== main.widthM || link.deckDepthM !== main.deckDepthM ||
      link.fromLevel !== main.fromLevel || link.toLevel !== main.toLevel || main.fromLevel !== main.toLevel ||
      (link.from === main.from) === (link.to === main.to)) throw invalid();
  const frame = strip(main, 0);
  if (frame.run <= epsilon) throw invalid();
  const diverge = link.from === main.from;
  const stations = link.path.map(([x,y,z]) => {
    const p = {x,z};
    if (Math.abs(y-frame.height(p)) > 1e-5) throw invalid();
    return { at:frame.along(p), offset:frame.across(p), p };
  });
  const first = stations[0], last = stations[stations.length-1];
  if (Math.abs(first.at) > 1e-5 || Math.abs(last.at-frame.run) > 1e-5 ||
      Math.abs(diverge ? first.offset : last.offset) > 1e-5 ||
      Math.abs((diverge ? last.offset : first.offset)-main.widthM) > 1e-5) throw invalid();

  const edge = (p: Point, shift: number) => ({x:p.x-frame.uz*shift, z:p.z+frame.ux*shift});
  return stations.slice(1).map((b,i) => {
    const a = stations[i], run = b.at-a.at, delta = b.offset-a.offset;
    if (run <= epsilon || (diverge ? delta : -delta) < -epsilon) throw invalid();
    const along = (p: Point) => frame.along(p)-a.at;
    const inner = (p: Point) => frame.across(p)-frame.half;
    const outer = (p: Point) => a.offset + delta*along(p)/run - inner(p);
    const corners = [edge(a.p,frame.half), edge(b.p,frame.half),
      edge(b.p,frame.half-b.offset), edge(a.p,frame.half-a.offset)];
    return {
      ...frame, link, i, corners, along, run, inner, outer,
      ...bounds(corners),
      start:i === 0 ? link.from : undefined, end:i === stations.length-2 ? link.to : undefined,
    };
  });
}

// Clip the pavement polygon against each half-plane of its neighbour.
// The vertical gap is affine, so its extrema lie on vertices of the overlap.
function clip(polygon: Point[], distance: (p: Point) => number) {
  const output: Point[] = [];
  let prev = polygon[polygon.length - 1];
  for (const next of polygon) {
    const a = distance(prev), b = distance(next);
    if ((a < 0) !== (b < 0)) {
      const t = a / (a - b);
      output.push({ x: prev.x + t * (next.x - prev.x), z: prev.z + t * (next.z - prev.z) });
    }
    if (b >= 0) output.push(next);
    prev = next;
  }
  return output;
}

function overlap(a: Strip, b: Strip) {
  let poly = clip(a.corners, b.along);
  poly = clip(poly, p => b.run - b.along(p));
  poly = clip(poly, b.outer);
  poly = clip(poly, b.inner);
  // Shared boundaries alone have no area. Translate to avoid large-coordinate cancellation.
  let area = 0;
  for (let i = 2; i < poly.length; i++) {
    const p = poly[0], q = poly[i - 1], r = poly[i];
    area += (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x);
  }
  return Math.abs(area) > epsilon ? poly : [];
}

function joined(a: Strip, b: Strip) {
  if (a.link === b.link) return Math.abs(a.i - b.i) === 1;
  return [a.start, a.end].some(id => id !== undefined && (id === b.start || id === b.end));
}

export type Crossing = {
  upper: string; lower: string; upperSegment: number; lowerSegment: number;
  surfaceGapM: number; headroomM: number | null; at: Point;
};

/** Straight, unbanked spans only. The caller validates profiles and dimensions first. */
export function pavementCrossings(links: readonly DistrictLink[]): Crossing[] {
  const byId = new Map(links.map(link => [link.id,link]));
  const strips = links.flatMap(link => link.taperBeside === undefined
    ? link.path.slice(1).map((_, i) => strip(link, i))
    : taperStrips(link, byId.get(link.taperBeside)));
  strips.sort((a, b) => a.minX - b.minX);
  const found: Crossing[] = [];
  for (let i = 0; i < strips.length; i++) {
    const a = strips[i];
    for (let j = i + 1; j < strips.length && strips[j].minX < a.maxX; j++) {
      const b = strips[j];
      if (a.maxZ <= b.minZ || b.maxZ <= a.minZ || joined(a, b)) continue;
      const poly = overlap(a, b);
      if (!poly.length) continue;
      const gap = (p: Point) => a.height(p) - b.height(p);
      const lo = poly.reduce((p, q) => gap(p) < gap(q) ? p : q);
      const hi = poly.reduce((p, q) => gap(p) > gap(q) ? p : q);
      const [upper, lower] = gap(hi) > 0 ? [a, b] : [b, a];
      let at = upper === a ? lo : hi;
      if (gap(lo) < 0 && gap(hi) > 0) {
        const t = -gap(lo) / (gap(hi) - gap(lo));
        at = { x: lo.x + t * (hi.x - lo.x), z: lo.z + t * (hi.z - lo.z) };
      }
      const surfaceGapM = Math.abs(gap(at));
      const depth = upper.link.deckDepthM;
      found.push({
        upper: upper.link.id, lower: lower.link.id, upperSegment: upper.i, lowerSegment: lower.i,
        surfaceGapM, headroomM: depth === undefined ? null : surfaceGapM - depth, at,
      });
    }
  }
  return found;
}

/**
 * Static breakover screen. Slide a rigid horizontal wheelbase over the elevation
 * profile. For a fixed crest vertex, intrusion above the axle-contact chord is
 * quadratic between axle/vertex events. A maximum can also occur inside an
 * interval, so check its stationary point as well as both ends.
 */
export function crestIntrusion(path: readonly RoadV3[], wheelbaseM: number) {
  if (!Number.isFinite(wheelbaseM) || wheelbaseM <= 0) throw Error("Invalid wheelbase");
  const s = [0];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    const run = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (!(run >= .001)) throw Error("Collapsed profile interval");
    s.push(s[i - 1] + run);
  }
  const last = s[s.length - 1] - wheelbaseM;
  if (last < 0) return null;
  const grade = (i: number) => (path[i + 1][1] - path[i][1]) / (s[i + 1] - s[i]);
  let worst = { intrusionM: 0, stationM: 0, rearM: 0 };
  let rear = 0, front = 0, start = 0;
  while (true) {
    while (rear < s.length - 2 && s[rear + 1] <= start) rear++;
    while (front < s.length - 2 && s[front + 1] - wheelbaseM <= start) front++;
    const end = Math.min(last, s[rear + 1], s[front + 1] - wheelbaseM);
    const m = grade(rear), n = grade(front);
    const y0 = path[rear][1] + m * (start - s[rear]);
    const y1 = path[front][1] + n * (start + wheelbaseM - s[front]);
    for (let k = rear + 1; k <= front; k++) {
      const offset = s[k] - start;
      const check = (d: number) => {
        const chord = y0 + m * d + (y1 - y0 + (n - m) * d) * (offset - d) / wheelbaseM;
        const intrusionM = path[k][1] - chord;
        if (intrusionM > epsilon && intrusionM > worst.intrusionM)
          worst = { intrusionM, stationM: s[k], rearM: start + d };
      };
      check(0);
      check(end - start);
      if (m > n) {
        const peak = (m * wheelbaseM + (n - m) * offset - (y1 - y0)) / (2 * (n - m));
        if (peak > 0 && peak < end - start) check(peak);
      }
    }
    if (end >= last) break;
    start = end;
  }
  return worst;
}
