// Disposable attribution study for the protected west entry, in game metres.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {area, intersection, triangles} from './i5-sr905-support-footprint.mjs';
import {supportSampler} from './i5-sr905-receiver-fit.mjs';
import {westSideTransition} from './i5-sr905-west-side-transition.mjs';
import {split} from './i5-sr905-edge-split.mjs';

const entry = [1078.6669084711923,2085.529244794073];
const plan = ([x,,z]) => [x,z];

// Measure the union of clipped intervals. Shared mesh edges count once even
// when a lane follows the edge or meets several polygons at a common vertex.
function laneDistance(lane, polygons) {
  const start = [lane.start.x,lane.start.z], end = [lane.end.x,lane.end.z];
  const dx = end[0]-start[0], dz = end[1]-start[1], length = Math.hypot(dx,dz);
  assert.ok(length>0);
  const station = ([x,z]) => ((x-start[0])*dx+(z-start[1])*dz)/length;
  const intervals = [];
  for (const polygon of polygons) {
    // The overlap polygons are convex; clip the segment by their triangle fan.
    for (let i=1; i+1<polygon.length; i++) {
      const triangle = [polygon[0],polygon[i],polygon[i+1]];
      if (area(triangle)<1e-10) continue;
      const points = intersection([start,end],triangle).map(station);
      if (points.length) intervals.push([Math.min(...points),Math.max(...points)]);
    }
  }
  let total=0, until=0;
  for (const [lo,hi] of intervals.sort((a,b)=>a[0]-b[0])) {
    total += Math.max(0,hi-Math.max(until,lo));
    until = Math.max(until,hi);
  }
  return total;
}

export function entryOwnership(revision,{protectWestLane=false}={}) {
  const fit = westSideTransition(revision,{protectRamp:true});
  const read = path => JSON.parse(execFileSync('git',['show',revision+':avenlab-server/src/assets/'+path],
    {maxBuffer:32*1024*1024}));
  const objects = read('blocks/binational_practice_colliders.json').authored_layout.objects;
  const lanes = read('navigation/binational_practice.json').lanes;
  const freewayId = lanes[fit.sourceAdjacency[0]].road;
  const rampId = lanes[fit.sourceAdjacency[1]].road;
  const ids = [freewayId,fit.receiverId,rampId,'bi-i5-1-0','bi-sr905-0'];
  const object = id => objects.find(row=>row.id===id);
  const sourceHits = ids.map(id=>({id,y:supportSampler(object(id))(entry)}))
    .filter(hit=>Number.isFinite(hit.y)).sort((a,b)=>b.y-a.y);
  const freeway = triangles(object(freewayId));
  function footprint(retainedFaces) {
    const polygons = [];
    for (const retained of retainedFaces) for (const fixed of freeway) {
      const overlap = intersection(retained.map(plan),fixed);
      if (area(overlap)>1e-9) polygons.push(overlap);
    }
    const laneCrossings = [];
    for (const [index,lane] of lanes.entries()) {
      if (lane.mode!=='road' || !ids.includes(lane.road)) continue;
      const distanceM = laneDistance(lane,polygons);
      if (distanceM>1e-6) laneCrossings.push({index,road:lane.road,distanceM});
    }
    return {overlapAreaM2:polygons.reduce((sum,p)=>sum+area(p),0),polygons,laneCrossings};
  }
  const entryFaces = fit.retainedWest.filter(face=>face.some(([x,,z])=>
    Math.hypot(x-entry[0],z-entry[1])<1e-7));
  assert.ok(entryFaces.length,'missing retained west entry vertex');
  if (protectWestLane) {
    const lane = lanes[4155], neighbor = lanes[4154];
    assert.ok([lane,neighbor].every(l=>l.road===fit.receiverId && l.from===1257 && l.to===1258));
    const dx=lane.end.x-lane.start.x, dz=lane.end.z-lane.start.z, run=Math.hypot(dx,dz);
    const normal=[-dz/run,dx/run];
    const offset=([x,z])=>(x-lane.start.x)*normal[0]+(z-lane.start.z)*normal[1];
    const halfWidthM=-offset([neighbor.start.x,neighbor.start.z])/2;
    assert.ok(halfWidthM>0 && Math.abs(offset([neighbor.end.x,neighbor.end.z])+2*halfWidthM)<1e-7);
    const edge = [lane.start,lane.end].map(p=>[p.x+normal[0]*halfWidthM,p.z+normal[1]*halfWidthM]);
    const freewayHeight=supportSampler(object(freewayId));
    const cut=[], seam=[];
    for (const face of entryFaces) for (const fixed of freeway) {
      // Carry west Y through both clips so the shared edge uses the fitted surface.
      const overlap=intersection(face.map(([x,y,z])=>[x,z,y]),fixed);
      if (area(overlap)<1e-9) continue;
      for (const poly of split(overlap,...edge)) {
        if (!poly.some(p=>offset(p)>halfWidthM+1e-8)) continue;
        cut.push(poly.map(([x,z])=>[x,z]));
        for (const [x,z,westY] of poly) if (Math.abs(offset([x,z])-halfWidthM)<1e-8) {
          const freewayY=freewayHeight([x,z]);
          assert.ok(Number.isFinite(freewayY));
          seam.push({x,z,westY,freewayY,stepM:westY-freewayY});
        }
      }
    }
    assert.ok(seam.length);
    return {fixtureId:'south-bay-i5-sr905-lane-protected-cut-v1',revision,worldId:fit.worldId,
      collisionSha256:fit.collisionSha256,navigationSha256:fit.navigationSha256,sourceAdjacency:fit.sourceAdjacency,
      laneId:4155,halfWidthM,edge,cut,areaM2:cut.reduce((sum,p)=>sum+area(p),0),
      westCenterM:laneDistance(lane,cut),freewayCenterM:laneDistance(lanes[3602],cut),
      worstSeam:seam.reduce((a,b)=>Math.abs(a.stepM)>Math.abs(b.stepM)?a:b)};
  }
  return {fixtureId:'south-bay-i5-sr905-west-entry-ownership-v1',sourceFixture:fit.fixtureId,
    revision,worldId:fit.worldId,collisionSha256:fit.collisionSha256,navigationSha256:fit.navigationSha256,
    sourceAdjacency:fit.sourceAdjacency,queriedRoadIds:ids,entry,sourceHits,
    wholeOverlap:footprint(fit.retainedWest),entryFan:footprint(entryFaces),
    evidence:'offline road footprints and directed lane centerlines'};
}
if (import.meta.main) console.log(JSON.stringify(entryOwnership(process.argv[2],
  {protectWestLane:process.argv.includes('--protect-west-lane')}),null,2));
