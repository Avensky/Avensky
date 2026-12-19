// Disposable candidate on the named road release. This tool only writes stdout.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { terrainIndices, terrainPatch, validateTerrain } from '../src/worldBuilder/document/terrainGrid.ts';
import { area, intersection } from './i5-sr905-support-footprint.mjs';

const release = JSON.parse(readFileSync(new URL('../tests/fixtures/i5-sr905-road-release.json', import.meta.url)));
const ids = ['bi-i5-905-ramp-0', 'bi-sr905-west-0', 'bi-sr905-0'];
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

function vertices(object) {
  assert.equal(object.yaw, 0);
  assert.equal(object.terrain.columns, 2);
  assert.equal(object.terrain.surface, 'firm');
  assert.ok(object.solid && !object.parts.length);
  return object.terrain.points.map(point => point.map((v,i) => object.position[i]+v*object.size[i]));
}

export function faces(object) {
  const points = vertices(object), indices = terrainIndices(object.terrain);
  const result = [];
  for (let i=0; i<indices.length; i+=3) {
    const corners = indices.slice(i,i+3).map(index => points[index]);
    result.push({corners, plan:corners.map(([x,,z]) => [x,z])});
  }
  return result;
}

export function barycentric({plan:[a,b,c]}, [x,z]) {
  const det = (b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]);
  assert.ok(Math.abs(det)>1e-9);
  const u = ((x-a[0])*(c[1]-a[1])-(z-a[1])*(c[0]-a[0]))/det;
  const v = ((b[0]-a[0])*(z-a[1])-(b[1]-a[1])*(x-a[0]))/det;
  return [1-u-v,u,v];
}

export function height(face, point) {
  return barycentric(face,point).reduce((y,w,i) => y+w*face.corners[i][1],0);
}

// Reuse the source triangles when fitting a sequence of edge stations.
export function supportSampler(object) {
  const mesh = faces(object);
  return point => {
    const face = mesh.find(candidate =>
      barycentric(candidate, point).every(weight => weight >= -1e-8 && weight <= 1 + 1e-8));
    return face ? height(face, point) : undefined;
  };
}

export function objectHeight(object, point) {
  const y = supportSampler(object)(point);
  assert.ok(y !== undefined, `navigation point outside fitted support: ${object.id}`);
  return y;
}

// Split a GPS chord wherever it crosses a fitted triangle edge. The pavement
// height is affine between consecutive crossings on this single road ribbon.
export function supportedChord(object, lane) {
  const dx = lane.end.x-lane.start.x, dz = lane.end.z-lane.start.z;
  const planAt = t => [lane.start.x+t*dx, lane.start.z+t*dz];
  const breaks = [0,1];
  const triangles = faces(object);
  for (const triangle of triangles) {
    const start = barycentric(triangle,planAt(0)), end = barycentric(triangle,planAt(1));
    for (let i=0;i<3;i++) {
      if (start[i]*end[i]>=0) continue;
      const t = start[i]/(start[i]-end[i]);
      if (barycentric(triangle,planAt(t)).every(w=>w>=-1e-9)) breaks.push(t);
    }
  }
  breaks.sort((a,b)=>a-b);
  const stations = breaks.filter((t,i)=>!i || t-breaks[i-1]>1e-10);
  return stations.map((t,i)=>{
    if (i) objectHeight(object,planAt((stations[i-1]+t)/2)); // reject an uncovered span
    const [x,z]=planAt(t);
    return {x,y:objectHeight(object,[x,z]),z};
  });
}

// Clip the chord to each pavement triangle, retaining its affine height profile.
export function pavementIntervals(object, lane) {
  const start=[lane.start.x,lane.start.z], end=[lane.end.x,lane.end.z];
  const intervals = [];
  for (const face of faces(object)) {
    const a=barycentric(face,start), b=barycentric(face,end);
    let lo=0,hi=1;
    for (let i=0;i<3;i++) {
      if (a[i]<0 && b[i]<0) { hi=-1; break; }
      if (a[i]<0) lo=Math.max(lo,a[i]/(a[i]-b[i]));
      if (b[i]<0) hi=Math.min(hi,a[i]/(a[i]-b[i]));
    }
    if (hi-lo<=1e-10) continue;
    const planAt = t => start.map((value, i) => value + t*(end[i]-value));
    intervals.push({lo, hi, startY:height(face,planAt(lo)), endY:height(face,planAt(hi))});
  }
  return intervals;
}

// Earliest nonzero interval of the directed lane inside any support triangle.
export function firstPavementEntry(object, lane) {
  let first = null;
  for (const span of pavementIntervals(object, lane)) {
    if (!first || span.lo < first.lo) first = span;
  }
  if (!first) return null;
  const plan = ['x','z'].map(axis => lane.start[axis] + first.lo*(lane.end[axis]-lane.start[axis]));
  return {fraction:first.lo, plan, surfaceY:first.startY,
    distanceToLaneEndM:Math.hypot(plan[0]-lane.end.x,plan[1]-lane.end.z)};
}

// Where two installed surfaces overlap inside the proposed strip, no single
// patch height can be closer to both than half their vertical separation.
export function supportConflictWithin(patch, supports) {
  const footprint = faces(patch);
  const meshes = supports.map(faces);
  let worst = null;
  for (let i = 0; i < meshes.length; i++) for (let j = i+1; j < meshes.length; j++) {
    for (const left of meshes[i]) for (const right of meshes[j]) {
      const common = intersection(left.plan, right.plan);
      if (area(common) <= 1e-10) continue;
      for (const face of footprint) {
        const clipped = intersection(common, face.plan);
        if (area(clipped) <= 1e-10) continue;
        for (const plan of clipped) {
          const heights = [height(left, plan), height(right, plan)];
          const gapM = Math.abs(heights[0] - heights[1]);
          if (!worst || gapM > worst.gapM) {
            worst = {plan, supportIds:[supports[i].id, supports[j].id], heights, gapM};
          }
        }
      }
    }
  }
  return worst;
}

// The difference between two triangle planes is affine. Its extrema on a
// clipped convex polygon occur at vertices, including interior diagonal cuts.
export function overlapHeights(a,b) {
  let overlapM2 = 0, lowest = null, highest = null, crosses = false;
  for (const left of faces(a)) for (const right of faces(b)) {
    const polygon = intersection(left.plan,right.plan);
    const clippedArea = area(polygon);
    if (clippedArea <= 1e-10) continue;
    overlapM2 += clippedArea;
    const deltas = polygon.map(p => {
      const deltaM = height(left,p)-height(right,p);
      if (!lowest || deltaM < lowest.deltaM) lowest = {plan:p,deltaM};
      if (!highest || deltaM > highest.deltaM) highest = {plan:p,deltaM};
      return deltaM;
    });
    if (Math.min(...deltas)<=0 && Math.max(...deltas)>=0) crosses=true;
  }
  return {overlapM2,lowest,highest,crosses};
}

function compare(a,b) {
  const {overlapM2,lowest,highest}=overlapHeights(a,b);
  return {overlapM2,maxHeightDifferenceM:lowest ? Math.max(Math.abs(lowest.deltaM),Math.abs(highest.deltaM)) : null};
}

function rebuild(object, points) {
  const rows = [];
  for (let i=0;i<points.length;i+=2) rows.push(points.slice(i,i+2));
  const patch = terrainPatch(object.id,object.name,rows,object.color,object.piece,object.terrain.surface);
  // Retain source precision at the shared edge when re-anchoring the box.
  const normalized = points.map(point => point.map((v,i) => (v-patch.position[i])/patch.size[i]));
  const terrain = {...object.terrain,points:normalized};
  validateTerrain(terrain);
  return {...object,position:patch.position,size:patch.size,terrain};
}

function outsideReceivers(ramp,west,east) {
  let uncovered = 0;
  const westFaces = faces(west), eastFaces = faces(east);
  for (const {plan} of faces(ramp)) {
    let remaining = area(plan);
    for (const w of westFaces) remaining -= area(intersection(plan,w.plan));
    for (const e of eastFaces) {
      const onEast = intersection(plan,e.plan);
      remaining -= area(onEast);
      for (const w of westFaces) remaining += area(intersection(onEast,w.plan));
    }
    assert.ok(remaining >= -1e-8, 'review overlapping faces within a receiver');
    uncovered += Math.max(0,remaining);
  }
  return uncovered;
}

export function receiverFit(revision) {
  assert.match(revision,/^[0-9a-f]{40}$/);
  const bytes = execFileSync('git',['show',revision+':avenlab-server/src/assets/blocks/binational_practice_colliders.json'],{maxBuffer:32*1024*1024});
  assert.equal(hash(bytes),release.collisionSha256);
  const navigationBytes = execFileSync('git',['show',revision+':avenlab-server/src/assets/navigation/binational_practice.json'],{maxBuffer:32*1024*1024});
  assert.equal(hash(navigationBytes),release.navigationSha256);
  const navigation = JSON.parse(navigationBytes);
  const objects = JSON.parse(bytes).authored_layout.objects;
  const [ramp,west,east] = ids.map(id => {
    const matches = objects.filter(o => o.id===id);
    assert.equal(matches.length,1);
    return matches[0];
  });
  const seam = vertices(west).slice(-2);
  const eastPoints = vertices(east);
  const eastFit = rebuild(east,[...seam,...eastPoints.slice(2)]);
  const receivers = [...faces(west),...faces(eastFit)];
  const rampFit = rebuild(ramp,vertices(ramp).map(([x,,z]) => {
    const face = receivers.find(f => barycentric(f,[x,z]).every(w => w>=-1e-8));
    assert.ok(face,'ramp corner outside joined receivers');
    return [x,height(face,[x,z]),z];
  }));
  const measure = (r,e) => ({rampWest:compare(r,west),rampEast:compare(r,e),westEast:compare(west,e),
    outsideReceiversM2:outsideReceivers(r,west,e)});
  const fittedSupport = new Map([[rampFit.id,rampFit],[west.id,west],[eastFit.id,eastFit]]);
  const navigationReplacements = navigation.lanes.map((lane,laneIndex) => ({lane,laneIndex}))
    .filter(({lane}) => fittedSupport.has(lane.road) && (lane.from===1258 || lane.to===1258))
    .map(({lane,laneIndex}) => ({laneIndex,lane:{...lane,
      start:{...lane.start,y:objectHeight(fittedSupport.get(lane.road),[lane.start.x,lane.start.z])},
      end:{...lane.end,y:objectHeight(fittedSupport.get(lane.road),[lane.end.x,lane.end.z])}}}));
  assert.equal(navigationReplacements.length,10,'review fitted receiver navigation cardinality');
  return {candidateId:'south-bay-i5-sr905-receiver-fit-v1', revision,collisionSha256:hash(bytes),
    navigationSha256:hash(navigationBytes),
    releaseId:release.releaseId, rampAreaM2:faces(ramp).reduce((sum,f)=>sum+area(f.plan),0),
    before:measure(ramp,east), after:measure(rampFit,eastFit),
    seamEndpointErrorM:Math.max(...vertices(eastFit).slice(0,2).map((p,i)=>Math.hypot(...p.map((v,k)=>v-seam[i][k])))),
    candidateSha256:hash(JSON.stringify([rampFit,eastFit])), replacements:[rampFit,eastFit],
    navigationCandidateSha256:hash(JSON.stringify(navigationReplacements)),navigationReplacements};
}

if (import.meta.main) console.log(JSON.stringify(receiverFit(process.argv[2]),null,2));
