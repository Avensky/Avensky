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

type GroundFace = { sourceIndex:number; id: string; triangle: number; points: V3[]; det: number; box: ReturnType<typeof bounds> };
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

function indexGround(ground: LayoutObject[], exclude?: string) {
  const buckets = new Map<string,GroundFace[]>();
  for (const [sourceIndex,item] of ground.entries()) {
    if (item.id === exclude) throw Error("Exclude the proposed pavement from the survey");
    let triangle = 0;
    for (const points of terrainFaces([item])) {
      const index = triangle++;
      const det = cross(points[0],points[1],points[2]);
      if (Math.abs(det) < epsilonM2) continue;
      const face = {sourceIndex,id:item.id,triangle:index,points,det,box:bounds(points)};
      for (const key of cells(face.box)) {
        if (!buckets.has(key)) buckets.set(key,[]);
        buckets.get(key)!.push(face);
      }
    }
  }
  return (box: ReturnType<typeof bounds>) =>
    new Set(cells(box).flatMap(key => buckets.get(key) ?? []));
}

function height([a,b,c]: V3[], det: number, p: V3) {
  return a[1] + ((b[1]-a[1])*cross(a,p,c) + (c[1]-a[1])*cross(a,b,p))/det;
}

// Integrate a linear ground-minus-design height over a triangle. When
// signs differ, the lone corner on one side of zero forms a smaller
// triangle. Its area scales by the two edge fractions to zero height.
function addVolume(total: {cutM3:number; fillM3:number}, areaM2: number, a: number, b: number, c: number) {
  const [low,mid,high] = [a,b,c].sort((x,y) => x-y);
  const net = areaM2*(low+mid+high)/3;
  if (low >= 0) total.cutM3 += net;
  else if (high <= 0) total.fillM3 -= net;
  else if (mid <= 0) {
    const cut = areaM2*(high/(high-low))*(high/(high-mid))*high/3;
    total.cutM3 += cut;
    total.fillM3 += cut-net;
  } else {
    const fill = areaM2*(-low/(high-low))*(-low/(mid-low))*(-low)/3;
    total.fillM3 += fill;
    total.cutM3 += net+fill;
  }
}

/** Compare actual solid terrain-grid triangles, including their collision
 * diagonal and placement. Supply only the ground layer under review.
 * Uncovered plan area stays unknown even when another part has excess.
 */
export function reviewPavement(pavement: LayoutObject, ground: LayoutObject[]) {
  const candidatesFor = indexGround(ground,pavement.id);
  const spans = [];
  const totals = {cutM3:0, fillM3:0};
  for (const triangle of terrainFaces([pavement])) {
    if (!(area(triangle)>epsilonM2)) throw Error("Collapsed pavement footprint");
    const road = bounds(triangle);
    const candidates = candidatesFor(road);
    let remaining = [triangle], coveredM2 = 0;
    let peak: Peak | null = null;
    for (const {id,points,det,box} of candidates) {
      if (box.x1<=road.x0 || box.x0>=road.x1 || box.z1<=road.z0 || box.z0>=road.z1) continue;
      const sign = Math.sign(det);
      const {inside} = partition(triangle,points,sign);
      const overlapM2 = area(inside);
      if (overlapM2 <= epsilonM2) continue;
      coveredM2 += overlapM2;
      remaining = remaining.flatMap(poly => partition(poly,points,sign).outside);
      // Both planes are affine, so an overlap vertex attains the maximum.
      const depths = [];
      for (const p of inside) {
        const y = height(points,det,p);
        const excessM = y-p[1];
        depths.push(excessM);
        if (!peak || excessM > peak.excessM) peak = {design:p, ground:{kind:"terrain",id,y}, excessM};
      }
      for (let i=2; i<inside.length; i++) {
        const areaM2 = Math.abs(cross(inside[0],inside[i-1],inside[i]))/2;
        addVolume(totals,areaM2,depths[0],depths[i-1],depths[i]);
      }
    }
    const unknownM2 = remaining.reduce((sum,poly) => sum+area(poly),0);
    // Compare summed coverage with its union on each face. A hole on
    // one side must not cancel duplicate ground on the other.
    const extraM2 = coveredM2-(area(triangle)-unknownM2);
    spans.push({triangle:spans.length, peak, unknownM2, ambiguous:extraM2 > epsilonM2});
  }
  if (!spans.length) throw Error("Expected a solid terrain-grid pavement");
  return {
    spans,
    earthwork: spans.some(s => s.unknownM2 > 0 || s.ambiguous) ? null : totals,
    cuts: spans.filter(s => s.peak && s.peak.excessM > 1e-5),
    unknownM2: spans.reduce((sum,s) => sum+s.unknownM2,0),
  };
}

// Clip a tie-in segment against the three horizontal half-planes. Terrain
// and shoulder elevations are linear over the resulting interval, so both
// the largest step up and the largest step down occur at its endpoints.
function clipSegment(a: V3, b: V3, {points,det}: GroundFace) {
  let lo = 0, hi = 1;
  for (let i=0; i<3; i++) {
    const p = points[i], q = points[(i+1)%3];
    const from = cross(p,q,a)/det, to = cross(p,q,b)/det;
    if (from < 0 && to < 0) return;
    if (from < 0) lo = Math.max(lo,from/(from-to));
    if (to < 0) hi = Math.min(hi,from/(from-to));
  }
  if (hi > lo) return {lo,hi};
}

type Surface = Peak["ground"] & {triangle:number};
export type GroundConflict = {xz:[number,number]; lower:Surface; upper:Surface};
type Conflict = GroundConflict & {fraction:number};
type Interval = {lo:number; hi:number; face:GroundFace};

function layerRange(faces:Iterable<GroundFace>, p:V3) {
  let lower:Surface|undefined, upper:Surface|undefined;
  let upperSourceIndex = -1;
  for (const {id,triangle,points,det,sourceIndex} of faces) {
    const y=height(points,det,p);
    if (!lower || y<lower.y) lower={kind:"terrain",id,triangle,y};
    if (!upper || y>upper.y) {
      upper={kind:"terrain",id,triangle,y};
      upperSourceIndex=sourceIndex;
    }
  }
  const conflictAt:GroundConflict|null=lower && upper && upper.y-lower.y>1e-5
    ? {xz:[p[0],p[2]],lower,upper} : null;
  return {upper,upperSourceIndex,conflictAt};
}

// The general land survey picks the topmost surface. A contour needs a
// single ground layer, including at shared triangle edges and vertices.
export function terrainPointReview(ground:LayoutObject[]) {
  const candidatesFor=indexGround(ground);
  const read=(x:number,z:number)=>{
    const p:V3=[x,0,z];
    const active=[];
    for (const face of candidatesFor(bounds([p]))) {
      const {points:[a,b,c],det}=face;
      const v=cross(a,p,c)/det, w=cross(a,b,p)/det;
      if (Math.min(v,w,1-v-w)>=-1e-7) active.push(face);
    }
    return layerRange(active,p);
  };
  // Use the same clipped intervals as the coverage audit when attributing
  // a short span. Point lookup allows a small barycentric tolerance at seams.
  const supportAtFraction=(a:V3,b:V3,t:number)=>{
    const faces=[];
    for (const face of candidatesFor(bounds([a,b]))) {
      const span=clipSegment(a,b,face);
      if (span && span.lo<=t && t<=span.hi) faces.push({sourceIndex:face.sourceIndex,triangle:face.triangle});
    }
    return faces;
  };
  // A skewed edge can change either tire's support height before it reaches
  // the centerline. Clip both tire paths against the same collision faces.
  const axleMeshStations=(a:V3,b:V3,halfWidth:number)=>{
    const dx=b[0]-a[0], dz=b[2]-a[2], length=Math.hypot(dx,dz);
    const ux=dx/length, uz=dz/length;
    const box=bounds([a,b]);
    const padX=Math.abs(uz)*halfWidth, padZ=Math.abs(ux)*halfWidth;
    const offset=(p:V3,side:number):V3=>[p[0]-uz*side,p[1],p[2]+ux*side];
    const tirePaths=[-halfWidth,halfWidth].map(side=>[offset(a,side),offset(b,side)]);
    const stations=new Set<number>();
    for (const face of candidatesFor({x0:box.x0-padX,x1:box.x1+padX,z0:box.z0-padZ,z1:box.z1+padZ})) {
      for (const [from,to] of tirePaths) {
        const span=clipSegment(from,to,face);
        if (span) {
          stations.add(span.lo*length);
          stations.add(span.hi*length);
        }
      }
      for (const [x,,z] of face.points) {
        const along=(x-a[0])*ux+(z-a[2])*uz;
        const across=(z-a[2])*ux-(x-a[0])*uz;
        if (along>0 && along<length && Math.abs(across)<=halfWidth) stations.add(along);
      }
    }
    return stations;
  };
  // Between mesh events the tire heights and each intersected edge's lateral
  // fraction are affine. Their product makes axle clearance quadratic.
  const axleClearanceExtrema=(a:V3,b:V3,half:number)=>{
    const dx=b[0]-a[0], dz=b[2]-a[2], length=Math.hypot(dx,dz);
    const ux=dx/length, uz=dz/length;
    const wheel=(p:V3,side:number):V3=>[p[0]-uz*side,0,p[2]+ux*side];
    const [left0,right0,left1,right1]=[a,b].flatMap(p=>[-half,half].map(side=>{
      const [x,,z]=wheel(p,side);
      return read(x,z).upper?.y;
    }));
    if (left0===undefined || right0===undefined || left1===undefined || right1===undefined) return [];
    const tilt=right0-left0, tiltChange=(right1-left1)-tilt;
    if (tiltChange===0) return [];
    const middle:V3=[a[0]+dx/2,0,a[2]+dz/2];
    const result=new Set<number>();
    for (const face of candidatesFor(bounds([wheel(middle,-half),wheel(middle,half)]))) {
      for (let i=0;i<3;i++) {
        const p=face.points[i], q=face.points[(i+1)%3];
        const ex=q[0]-p[0], ez=q[2]-p[2], along=ex*ux+ez*uz;
        if (Math.abs(along)<1e-12) continue;
        const atMid=((middle[0]-p[0])*ux+(middle[2]-p[2])*uz)/along;
        if (atMid<0 || atMid>1) continue;
        const across=-(p[0]+atMid*ex-middle[0])*uz+(p[2]+atMid*ez-middle[2])*ux;
        if (Math.abs(across)>half) continue;
        const fraction=(across+half)/(2*half);
        const drift=(ez*ux-ex*uz)*length/(along*2*half);
        const quadratic=drift*tiltChange;
        if (quadratic<=0) continue;
        const slope=(left1-left0)+drift*(tilt+tiltChange/2)+fraction*tiltChange-(q[1]-p[1])*length/along;
        const t=.5-slope/(2*quadratic);
        if (t>0 && t<1) result.add(t);
      }
    }
    return [...result];
  };
  function* nearbyVertices(corners:V3[]) {
    const box=bounds(corners);
    for (const face of candidatesFor(box)) {
      for (const point of face.points)
        if (point[0]>=box.x0 && point[0]<=box.x1 && point[2]>=box.z0 && point[2]<=box.z1) yield point;
    }
  }
  return Object.assign(read,{reviewSpan:edgeReader(candidatesFor,true),supportAtFraction,axleMeshStations,axleClearanceExtrema,nearbyVertices});
}

// Height differences are linear between endpoints. Compare the full
// range at each endpoint. A middle layer may agree with both extremes
// independently even when the extremes disagree with each other.
function layerConflict(intervals:Interval[], point:(t:number)=>V3): Conflict | null {
  if (intervals.length<2) return null;
  const events=intervals.flatMap(({lo,hi,face})=>[
    {t:lo,enter:true,face},{t:hi,enter:false,face},
  ]).sort((a,b)=>a.t-b.t);
  const active=new Set<GroundFace>();
  for (let i=0; i<events.length;) {
    const t=events[i].t;
    let j=i;
    while (j<events.length && events[j].t===t) {
      if (events[j].enter) active.add(events[j].face);
      j++;
    }
    // End faces still participate at a shared seam.
    if (active.size>1) {
      const {conflictAt}=layerRange(active,point(t));
      if (conflictAt) return {fraction:t,...conflictAt};
    }
    for (;i<j;i++) if (!events[i].enter) active.delete(events[i].face);
  }
  return null;
}

export function atStation(witness:Conflict|null, fromM:number, toM:number) {
  return witness && {...witness,stationM:fromM+witness.fraction*(toM-fromM)};
}

/** One spatial index for a batch of projected edge segments. Preserve
 * both signed extremes since a smaller opposite face can reverse a cut. */
export function terrainEdgeReview(ground: LayoutObject[], exclude?: string) {
  return edgeReader(indexGround(ground,exclude));
}

function edgeReader(candidatesFor:ReturnType<typeof indexGround>, includeStations=false) {
  return (a: V3, b: V3) => {
    const intervals = [];
    const point = (t:number) => a.map((v,k) => v+t*(b[k]-v)) as V3;
    let low: Peak | null = null, high: Peak | null = null, worst: Peak | null = null;
    for (const face of candidatesFor(bounds([a,b]))) {
      const span = clipSegment(a,b,face);
      if (!span) continue;
      intervals.push({...span,face});
      for (const t of [span.lo,span.hi]) {
        const design = point(t);
        const y = height(face.points,face.det,design);
        const excessM = y-design[1];
        const sample: Peak = {design,ground:{kind:"terrain",id:face.id,y},excessM};
        if (!low || excessM < low.excessM) low = sample;
        if (!high || excessM > high.excessM) high = sample;
        if (!worst || Math.abs(excessM)>Math.abs(worst.excessM)) worst = sample;
      }
    }
    const lengthM=Math.hypot(b[0]-a[0],b[2]-a[2]);
    const gaps: {lo:number; hi:number; lengthM:number}[]=[];
    function gap(lo:number,hi:number) {
      if (hi>lo) gaps.push({lo,hi,lengthM:(hi-lo)*lengthM});
    }
    let end = 0;
    const conflictAt=layerConflict(intervals,point);
    for (const {lo,hi} of intervals.sort((u,v) => u.lo-v.lo)) {
      gap(end,lo);
      end=Math.max(end,hi);
    }
    gap(end,1);
    const unknownM=gaps.reduce((sum,g)=>sum+g.lengthM,0);
    const stations=includeStations ? intervals.flatMap(({lo,hi})=>[lo,hi]) : undefined;
    return {unknownM,gaps,low,high,worst,stations,conflict:conflictAt!==null,conflictAt};
  };
}

/** Station follows the centerline. Preserve the actual plan length on
 * a mitered wall or tapered shoulder instead of using station difference. */
export function stationGap({lo,hi,lengthM}: {lo:number; hi:number; lengthM:number}, fromM:number, toM:number) {
  const station=(t:number)=>fromM+t*(toM-fromM);
  return {fromM:station(lo),toM:station(hi),lengthM};
}

/** Compare the two outside collision edges with the selected ground layer.
 * Conflicting overlapping faces require review even if one agrees.
 */
export function reviewTieIns(tile: LayoutObject, ground: LayoutObject[]) {
  const review = terrainEdgeReview(ground,tile.id);
  const faces = [...terrainFaces([tile])];
  if (!faces.length) throw Error("Expected a solid terrain-grid preview");
  const stride = 2*(tile.terrain!.columns-1);
  const issues = [];
  for (let i=0; i<faces.length; i+=stride) {
    const [leftA,leftB] = faces[i];
    const [rightA,,rightB] = faces[i+stride-1];
    for (const [side,a,b] of [[1,leftA,leftB],[-1,rightA,rightB]] as const) {
      const {unknownM,worst,conflictAt} = review(a,b);
      if (conflictAt || unknownM > 1e-9 || (worst && Math.abs(worst.excessM)>1e-5))
        issues.push({row:i/stride,side,unknownM,worst,conflictAt});
    }
  }
  return issues;
}

/** Test an ordered strip of validated sculpt grids with shared end rows.
 * Consecutive spans share a checked seam. Nonadjacent plan intersections
 * require a new alignment or separate structure review at any elevation.
 */
export function sculptOverlap(tiles: LayoutObject[], options: {checkNeighborSpans?:boolean} = {}) {
  function* faces() {
    let row = 0;
    for (const tile of tiles) {
      const stride = 2*(tile.terrain!.columns-1);
      let index = 0;
      for (const points of terrainFaces([tile])) {
        yield {row,points};
        if (++index % stride === 0) row++;
      }
    }
  }
  return stripOverlap(faces(), options);
}

/** Generated strips normally skip neighboring spans. Survey rows may
 * wrap across columns, so their intake also tests faces in the same and
 * adjacent spans. Shared edges have zero intersection area in either mode. */
export function stripOverlap(faces: Iterable<{row:number; points:V3[]}>, {checkNeighborSpans=false} = {}) {
  type Face = { row: number; points: V3[]; box: ReturnType<typeof bounds> };
  const buckets = new Map<string,Face[]>();
  for (const {row,points} of faces) {
    const box = bounds(points);
    const keys = cells(box);
    const seen = new Set<Face>();
    for (const key of keys) {
      const bucket = buckets.get(key) ?? [];
      for (const other of bucket) {
        if ((!checkNeighborSpans && other.row >= row-1) || seen.has(other)) continue;
        const b = other.box;
        if (b.x1<=box.x0 || b.x0>=box.x1 || b.z1<=box.z0 || b.z0>=box.z1) continue;
        seen.add(other);
        const [a,c,d] = other.points;
        const {inside} = partition(points,other.points,Math.sign(cross(a,c,d)));
        const overlapM2 = area(inside);
        if (overlapM2 > epsilonM2) return {firstRow:other.row,secondRow:row,overlapM2};
      }
    }
    const face = {row,points,box};
    for (const key of keys) {
      if (!buckets.has(key)) buckets.set(key,[]);
      buckets.get(key)!.push(face);
    }
  }
  return null;
}
