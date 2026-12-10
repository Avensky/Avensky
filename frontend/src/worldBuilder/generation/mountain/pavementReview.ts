import type { LayoutObject, V3 } from "../../document/layoutDocument.ts";
import { terrainFaces } from "../landSurvey.ts";

const epsilonM2 = 1e-9;
const cross = (a: V3, b: V3, p: V3) =>
  (b[0]-a[0])*(p[2]-a[2]) - (b[2]-a[2])*(p[0]-a[0]);

function area(poly: V3[]) {
  let twice = 0;
  for (let i=2; i<poly.length; i++) twice += cross(poly[0],poly[i-1],poly[i]);
  return Math.abs(twice)/2;
}

// Partition a convex pavement polygon by the three ground half-planes.
// Each emitted remainder lies outside one edge and inside all earlier
// edges. Subtracting these footprints once prevents double-counting cover.
function partition(poly: V3[], triangle: V3[], sign: number) {
  const outside: V3[][] = [];
  let inside = poly;
  for (let i=0; i<3 && inside.length; i++) {
    const a = triangle[i], b = triangle[(i+1)%3];
    const keep: V3[] = [], rest: V3[] = [];
    let prev = inside.at(-1)!;
    for (const p of inside) {
      const d = sign*cross(a,b,prev), e = sign*cross(a,b,p);
      if ((d < 0) !== (e < 0)) {
        const t = d/(d-e);
        const q = prev.map((v,k) => v+t*(p[k]-v)) as V3;
        keep.push(q);
        rest.push(q);
      }
      (e < 0 ? rest : keep).push(p);
      prev = p;
    }
    if (area(rest) > epsilonM2) outside.push(rest);
    inside = keep;
  }
  return {inside,outside};
}

type GroundFace = { id: string; points: V3[]; det: number; box: ReturnType<typeof bounds> };
type Peak = { design: V3; ground: {kind: "terrain"; id: string; y: number}; excessM: number };

function bounds(points: V3[]) {
  if (points.some(p => !p.every(v => Number.isFinite(v) && Math.abs(v)<1e6)))
    throw Error("Invalid projected survey coordinates");
  const xs = points.map(p => p[0]), zs = points.map(p => p[2]);
  return {x0:Math.min(...xs), x1:Math.max(...xs), z0:Math.min(...zs), z1:Math.max(...zs)};
}

function cells({x0,x1,z0,z1}: ReturnType<typeof bounds>) {
  const keys: string[] = [];
  for (let x=Math.floor(x0/32); x<=Math.floor(x1/32); x++)
    for (let z=Math.floor(z0/32); z<=Math.floor(z1/32); z++) {
      if (keys.length >= 4096) throw Error("Split large survey triangles");
      keys.push(x+","+z);
    }
  return keys;
}

/** Compare actual solid terrain-grid triangles, including their collision
 * diagonal and placement. Supply only the ground layer under review.
 * Uncovered plan area stays unknown even when another part has excess.
 */
export function reviewPavement(pavement: LayoutObject, ground: LayoutObject[]) {
  const buckets = new Map<string,GroundFace[]>();
  for (const item of ground) {
    if (item.id === pavement.id) throw Error("Exclude the proposed pavement from the survey");
    for (const points of terrainFaces([item])) {
      const det = cross(points[0],points[1],points[2]);
      if (Math.abs(det) < epsilonM2) continue;
      const face = {id:item.id,points,det,box:bounds(points)};
      for (const key of cells(face.box)) {
        if (!buckets.has(key)) buckets.set(key,[]);
        buckets.get(key)!.push(face);
      }
    }
  }
  const spans = [];
  for (const triangle of terrainFaces([pavement])) {
    if (!(area(triangle)>epsilonM2)) throw Error("Collapsed pavement footprint");
    const road = bounds(triangle);
    const candidates = new Set(cells(road).flatMap(key => buckets.get(key) ?? []));
    let remaining = [triangle];
    let peak: Peak | null = null;
    for (const {id,points,det,box} of candidates) {
      if (box.x1<=road.x0 || box.x0>=road.x1 || box.z1<=road.z0 || box.z0>=road.z1) continue;
      const sign = Math.sign(det);
      const {inside} = partition(triangle,points,sign);
      if (area(inside) <= epsilonM2) continue;
      remaining = remaining.flatMap(poly => partition(poly,points,sign).outside);
      const [a,b,c] = points;
      // Both planes are affine, so an overlap vertex attains the maximum.
      for (const p of inside) {
        const y = a[1] + ((b[1]-a[1])*cross(a,p,c) + (c[1]-a[1])*cross(a,b,p))/det;
        const excessM = y-p[1];
        if (!peak || excessM > peak.excessM) peak = {design:p, ground:{kind:"terrain",id,y}, excessM};
      }
    }
    const unknownM2 = remaining.reduce((sum,poly) => sum+area(poly),0);
    spans.push({triangle:spans.length, peak, unknownM2});
  }
  if (!spans.length) throw Error("Expected a solid terrain-grid pavement");
  return {
    spans,
    cuts: spans.filter(s => s.peak && s.peak.excessM > 1e-5),
    unknownM2: spans.reduce((sum,s) => sum+s.unknownM2,0),
  };
}
