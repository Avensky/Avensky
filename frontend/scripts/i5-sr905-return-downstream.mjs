// Source-only space for a longer landing on the same directed I-5 lane.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {faces, supportSampler} from './i5-sr905-receiver-fit.mjs';
import {quarterLaneFootprint, returnRampTie, solveRampTie} from './i5-sr905-return-ramp-tie.mjs';
import {laneRectangle, returnGradeFit} from './i5-sr905-return-refit.mjs';
import {receiverLaneSpacing} from './i5-sr905-return-surface.mjs';
import {terrainOffsets} from './i5-sr905-return-terrain.mjs';
import {outwardSection} from './i5-sr905-return-taper.mjs';
import {area, intersection, intersectionArea} from './i5-sr905-support-footprint.mjs';
import {headingChangeDeg} from './i5-sr905-shared-landing.mjs';

function downstreamContext() {
  const fit = returnRampTie(-1);
  const read = (path, sha) => {
    const bytes = execFileSync('git', ['show', fit.worldRevision +
      ':avenlab-server/src/assets/' + path], {maxBuffer: 64e6});
    assert.equal(createHash('sha256').update(bytes).digest('hex'), sha);
    return JSON.parse(bytes);
  };
  const {lanes} = read('navigation/binational_practice.json', fit.navigationSha256);
  const [from,to] = fit.sourceAdjacency;
  const lane = lanes[to], neighbor = lanes[to - 1];
  assert.ok(lanes[from].next.includes(to) && lanes[from].to === lane.from);
  const {objects} = read('blocks/binational_practice_colliders.json', fit.collisionSha256).authored_layout;
  const receiver = objects[193];
  assert.equal(receiver.id, lane.road);
  const receiverY = supportSampler(receiver);
  const dx = lane.end.x - lane.start.x, dz = lane.end.z - lane.start.z;
  const laneLength = Math.hypot(dx,dz);
  const along = p => ((p[0]-lane.start.x)*dx + (p[1]-lane.start.z)*dz) / laneLength;

  // Round the measured missing run up to the next whole game metre, then
  // account for the receiver's own descent at the proposed downstream seam.
  const witness = fit.outerEdgeWitness;
  const extensionM = Math.ceil(witness.shortfallM);
  const [outer,inner] = fit.triangles[83].slice(1).map(([x,,z]) => [x,z]);
  assert.deepEqual(outer, [witness.exit[0], witness.exit[2]]);
  const advance = ([x,z]) => [x + extensionM*dx/laneLength, z + extensionM*dz/laneLength];
  const farOuter = advance(outer), farInner = advance(inner);
  for (const p of [inner, outer, farInner, farOuter]) assert.ok(along(p) >= 0 && along(p) <= laneLength);

  const strip = [[inner,outer,farInner], [outer,farInner,farOuter]];
  const coverage = tiles => strip.reduce((sum, face) => sum +
    tiles.reduce((covered, tile) => covered + intersectionArea(face, tile), 0), 0);
  const halfWidth = receiverLaneSpacing(neighbor, lane)/2;
  const receiverFaces = faces(receiver).map(f => f.plan);
  const farOuterY = receiverY(farOuter), farInnerY = receiverY(farInner);
  assert.ok(Number.isFinite(farOuterY) && Number.isFinite(farInnerY));
  const landing = {fixtureId: 'south-bay-i5-return-downstream-landing-v1', worldRevision: fit.worldRevision,
    worldId: fit.worldId, sourceAdjacency: fit.sourceAdjacency, collisionSha256: fit.collisionSha256,
    navigationSha256: fit.navigationSha256, parentMesh: fit.triangleFloat64LeSha256,
    owner: receiver.id, sourceIndex: 193, extensionM, farOuter, farInner, farOuterY, farInnerY,
    areaM2: strip.reduce((sum, face) => sum + area(face), 0), receiverAreaM2: coverage(receiverFaces),
    laneAreaM2: coverage(laneRectangle(lane, halfWidth)),
    neighborAreaM2: coverage(laneRectangle(neighbor, halfWidth)),
    descentMarginM: farOuterY + (witness.runM + extensionM)*fit.gradeLimitPct/100 - witness.sourceY,
    status: 'inactive-plan-footprint-only'};
  return {landing, receiver, crossing: objects[208], lanes};
}

export function downstreamLanding() {
  return downstreamContext().landing;
}

// Measure the union along each directed GPS centreline. A shared mesh edge
// can occur in both faces; count its length once.
function coveredLaneLength(lane, faces) {
    const start = [lane.start.x, lane.start.z], end = [lane.end.x, lane.end.z];
    const dx = end[0]-start[0], dz = end[1]-start[1], length = Math.hypot(dx,dz);
    assert.ok(length > 0);
    const station = ([x,z]) => ((x-start[0])*dx + (z-start[1])*dz)/length;
    const intervals = [];
    for (const face of faces) {
      const stations = intersection([start,end], face).map(station);
      if (stations.length) intervals.push([Math.min(...stations), Math.max(...stations)]);
    }
    let coveredM = 0, last = 0;
    for (const [lo,hi] of intervals.sort((a,b) => a[0]-b[0])) {
      coveredM += Math.max(0, hi-Math.max(last,lo));
      last = Math.max(last,hi);
    }
    return coveredM;
}

function crossingLanes(triangles, lanes, crossingId, rampIndex) {
  const faces = triangles.map(face => face.map(([x,,z]) => [x,z]));
  return lanes.flatMap((lane, laneIndex) => {
    if (lane.road !== crossingId) return [];
    return [{laneIndex, from:lane.from, to:lane.to, coveredM:coveredLaneLength(lane,faces),
      feedsRamp:lane.next.includes(rampIndex)}];
  });
}

export function downstreamMesh() {
  const {landing, receiver, crossing, lanes} = downstreamContext();
  const parent = quarterLaneFootprint(returnGradeFit(), -1);
  assert.equal(landing.extensionM, 4);
  const vertex = ([x,z], y) => [x,y,z];
  const inner = vertex(landing.farInner, landing.farInnerY);
  const outer = vertex(landing.farOuter, landing.farOuterY);
  const {boundaryPoint} = outwardSection(receiver, outer, inner);
  assert.ok(boundaryPoint.every(Number.isFinite));
  const [nearOuter, nearInner] = parent.triangles[83].slice(1);
  const nearBoundary = parent.triangles.at(-1)[1];
  // Keep the original entry, move both strip exit corners and the final
  // wing seam to the same downstream cross-section. Share all joint vertices.
  const triangles = [
    ...parent.triangles.slice(0, 84),
    [nearInner, nearOuter, inner], [nearOuter, outer, inner],
    ...parent.triangles.slice(84),
    [nearOuter, nearBoundary, boundaryPoint], [nearOuter, boundaryPoint, outer],
  ];
  const fit = solveRampTie({...parent, triangles,
    geometrySha256: createHash('sha256').update(JSON.stringify(triangles)).digest('hex')});
  assert.equal(crossing.id, 'bi-sr905-west-0');
  const [offset] = terrainOffsets(fit.triangles, [crossing]);
  assert.ok(offset, 'expected the pinned SR-905 west crossing');
  return {...fit, crossing: {id: crossing.id, sourceIndex: 208, minimumM: offset.lowest.deltaM,
    maximum: offset.highest,
    lanes: crossingLanes(fit.triangles, lanes, crossing.id, fit.sourceAdjacency[0])}, status: 'inactive-pending-SR905-level-and-clearance'};
}

// Test the upstream GPS alignment itself before attempting another exit-wing fit.
export function returnApproachScreen() {
  const {landing, lanes, crossing, receiver} = downstreamContext();
  const rampIndex = landing.sourceAdjacency[0], ramp = lanes[rampIndex];
  const feeders = lanes.flatMap((lane, index) => {
    if (!lane.next.includes(rampIndex)) return [];
    assert.equal(lane.to, ramp.from);
    return [{index, road:lane.road, headingChangeDeg:headingChangeDeg(lane,ramp),
      endpointGapM:Math.hypot(lane.end.x-ramp.start.x,lane.end.z-ramp.start.z)}];
  });
  const halfWidthM = receiverLaneSpacing(lanes[4156], lanes[4157])/2;
  const protectedLanes = [4156,4157].map(index => {
    const faces = laneRectangle(lanes[index],halfWidthM);
    return {index, rampCenterlineInsideM:coveredLaneLength(ramp,faces)};
  });
  // Translate a one-lane design strip toward the outside of 4157. Its
  // nearest corner must reach the far edge of that through lane.
  const inner = lanes[4156].start, outer = lanes[4157].start;
  const nx = (outer.x-inner.x)/(2*halfWidthM), nz = (outer.z-inner.z)/(2*halfWidthM);
  const lateral = ([x,z]) => (x-outer.x)*nx + (z-outer.z)*nz;
  const strip = laneRectangle(ramp,halfWidthM);
  const shiftM = Math.max(0,halfWidthM-Math.min(...strip.flat().map(lateral)));
  const moved = strip.map(face=>face.map(([x,z])=>[x+shiftM*nx,z+shiftM*nz]));
  const protectedFaces = [4156,4157].flatMap(index=>laneRectangle(lanes[index],halfWidthM));
  const overlap = faces => faces.reduce((total,face)=>total+protectedFaces.reduce(
    (sum,part)=>sum+intersectionArea(face,part),0),0);
  const pavementCoverage = [crossing,receiver].map(object=>({
    road:object.id,coveredM2:faces(object).reduce((sum,tile)=>sum+moved.reduce(
      (covered,face)=>covered+intersectionArea(face,tile.plan),0),0)}));
  return {fixtureId:'south-bay-i5-return-approach-screen-v1',worldRevision:landing.worldRevision,
    navigationSha256:landing.navigationSha256,rampIndex,node:ramp.from,feeders,halfWidthM,
    rampPlanLengthM:Math.hypot(ramp.end.x-ramp.start.x,ramp.end.z-ramp.start.z),protectedLanes,
    outerStripStudy:{halfWidthM,shiftM,facesXZ:moved,originalOverlapM2:overlap(strip),
      shiftedOverlapM2:overlap(moved),pavementCoverage,status:'inactive-plan-only'}};
}

if (import.meta.main) console.log(JSON.stringify(
  process.argv.includes('--approach') ? returnApproachScreen() :
    process.argv.includes('--mesh') ? downstreamMesh() : downstreamLanding(), null, 2));
