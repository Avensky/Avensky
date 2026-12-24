// Test a single tangent turn from the disposable taper to the directed ramp.
// The candidate is a plan footprint on existing support, with no new collider.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { exitTaper } from './i5-sr905-exit-taper.mjs';
import { area, intersection, intersectionArea, triangles } from './i5-sr905-support-footprint.mjs';
import { objectHeight, receiverFit } from './i5-sr905-receiver-fit.mjs';

const dot = (a,b) => a[0]*b[0]+a[1]*b[1];
const cross = (a,b) => a[0]*b[1]-a[1]*b[0];
const minus = (a,b) => [a[0]-b[0],a[1]-b[1]];
const offset = (p,v,s) => [p[0]+s*v[0],p[1]+s*v[1]];
const normal = ([x,z]) => [-z,x];
const plan = p => [p.x,p.z];

function direction(lane) {
  const vector = minus(plan(lane.end),plan(lane.start));
  const length = Math.hypot(...vector);
  assert.ok(length>0);
  return vector.map(v=>v/length);
}

export function receiverTurn(revision, { earlierTruckArc = false } = {}) {
  const taper = exitTaper(revision);
  const read = path => JSON.parse(execFileSync('git',['show',revision+':avenlab-server/src/assets/'+path],
    {maxBuffer:32*1024*1024}));
  const lanes = read('navigation/binational_practice.json').lanes;
  const objects = read('blocks/binational_practice_colliders.json').authored_layout.objects;
  const [from,to] = taper.sourceAdjacency.map(i=>lanes[i]);
  const freeway = objects.find(o=>o.id===from.road);
  const west = objects.find(o=>o.id===taper.sourceSupports[1]);
  const ramp = objects.find(o=>o.id===to.road);
  const u = direction(from), v = direction(to), n = normal(u), m = normal(v);
  const {patch} = taper;
  const mouth = patch.terrain.points.slice(-2).map(([x,,z]) =>
    [patch.position[0]+x*patch.size[0],patch.position[2]+z*patch.size[2]]);
  const center = [taper.mouthCenter[0],taper.mouthCenter[2]];
  // Carry the oblique mouth straight onto the west ribbon until the complete
  // cross section can begin turning together.
  const runInM = Math.max(...mouth.map(p=>dot(minus(p,center),u)));
  const mouthStart = offset(center,u,runInM);
  // A common circle center must lie on the normals of both tangent lines.
  // For start P, end Q and signed radius r, Q = P + r*(n-m).
  const delta = minus(n,m), rampStart = plan(to.start);
  const angle = Math.atan2(cross(u,v),dot(u,v));
  const mouthRadius = cross(minus(rampStart,mouthStart),v)/cross(delta,v);
  // Keep both tangent lines fixed. Moving the turn upstream requires a new
  // taper entrance. Measure only the circular strip for this alternative.
  const signedRadius = earlierTruckArc ? Math.sign(mouthRadius)*15 : mouthRadius;
  const startShiftM = (mouthRadius-signedRadius)*cross(delta,v)/cross(u,v);
  const start = offset(mouthStart,u,startShiftM);
  const radiusM = Math.abs(signedRadius), halfWidth = taper.laneWidthM/2;
  assert.ok(angle*signedRadius>0 && radiusM>halfWidth,'no forward full-width simple arc');
  const join = offset(start,delta,signedRadius);
  const rampStationM = dot(minus(join,rampStart),v);
  const rampLengthM = Math.hypot(...minus(plan(to.end),rampStart));
  assert.ok(rampStationM>0 && rampStationM<rampLengthM,'tangent misses directed ramp segment');
  const circle = offset(start,n,signedRadius);
  const rows = [];
  const segments = 32;
  for (let i=0; i<=segments; i++) {
    const theta = angle*i/segments;
    const axis = [n[0]*Math.cos(theta)-n[1]*Math.sin(theta),n[0]*Math.sin(theta)+n[1]*Math.cos(theta)];
    rows.push([offset(circle,axis,halfWidth-signedRadius),offset(circle,axis,-halfWidth-signedRadius)]);
  }
  const faces = [];
  let prev = earlierTruckArc ? rows[0] : mouth;
  for (const row of earlierTruckArc ? rows.slice(1) : rows) {
    for (const face of [[prev[0],row[0],prev[1]],[prev[1],row[0],row[1]]]) {
      if (area(face)>1e-9) faces.push(face); // same corner at the oblique mouth
    }
    prev = row;
  }
  const areaM2 = faces.reduce((s,f)=>s+area(f),0);
  const overlap = object => triangles(object).reduce((sum,t) =>
    sum+faces.reduce((s,f)=>s+intersectionArea(f,t),0),0);
  const westY = objectHeight(west,join), rampY = objectHeight(ramp,join);
  const fit = receiverFit(revision);
  const fittedRampY = objectHeight(fit.replacements.find(o=>o.id===ramp.id),join);
  const truck = read('staging-test-vehicles.json').find(o=>o.id==='stage-heavy-truck-01');
  // Constant-radius low-speed geometric screen. Place the inner rear wheel
  // center exactly on the inside boundary, giving the outer front wheel the
  // most room possible. Tire width, chassis overhang and steering stops can
  // only add constraints to this concentric wheel-center study.
  const wheelbaseM = truck.frontAxle-truck.rearAxle;
  const rearCenterRadius = radiusM-halfWidth+truck.rearTrack/2;
  const frontOutboard = rearCenterRadius+truck.frontTrack/2;
  const outerFrontRadiusM = Math.hypot(frontOutboard,wheelbaseM);
  const advanceRad = Math.atan2(wheelbaseM,frontOutboard);
  assert.ok(advanceRad<Math.abs(angle),'outer front probe must fall within the authored arc');
  const trackSum = (truck.frontTrack+truck.rearTrack)/2;
  const radialRoom = 2*halfWidth-trackSum;
  assert.ok(radialRoom>0);
  // Solve (R+h)^2 >= (R-h+trackSum)^2 + wheelbase^2 for R.
  const minimumCenterRadiusM = (wheelbaseM**2/radialRoom-trackSum)/2;
  const signedMinimum = Math.sign(signedRadius)*minimumCenterRadiusM;
  const minimumRadiusStartShiftM = (signedRadius-signedMinimum)*cross(delta,v)/cross(u,v);
  const minimumRadiusStart = offset(start,u,minimumRadiusStartShiftM);
  const minimumRadiusJoin = offset(minimumRadiusStart,delta,signedMinimum);
  const wheelScreen = {vehicleId:truck.id, wheelbaseM, rearTrackM:truck.rearTrack,
    frontTrackM:truck.frontTrack, minimumCenterRadiusM, minimumRadiusStartShiftM,
    minimumRadiusStart, minimumRadiusJoinStationM:dot(minus(minimumRadiusJoin,rampStart),v),
    outerFrontRadiusM, availableRadiusM:radiusM+halfWidth,
    overshootM:outerFrontRadiusM-(radiusM+halfWidth)};
  const gpsY = to.start.y+(to.end.y-to.start.y)*rampStationM/rampLengthM;
  let footprint = {};
  if (earlierTruckArc) {
    const westFaces = triangles(west), freewayFaces = triangles(freeway);
    const sharedM2 = faces.reduce((sum,face) => sum + westFaces.reduce((total,w) => {
      const onWest = intersection(face,w);
      return total + freewayFaces.reduce((a,f) => a+intersectionArea(onWest,f),0);
    },0),0);
    const outsideBothM2 = areaM2-overlap(west)-overlap(freeway)+sharedM2;
    assert.ok(outsideBothM2 >= -1e-7);
    footprint = {startShiftM, sharedM2, outsideBothM2:Math.max(0,outsideBothM2)};
  }
  return {fixtureId:earlierTruckArc ? 'south-bay-i5-sr905-early-truck-arc-v1' : 'south-bay-i5-sr905-receiver-turn-v1', revision,
    taperSha256:taper.patchSha256, sourceAdjacency:taper.sourceAdjacency, supportIds:[west.id,ramp.id],
    runInM:earlierTruckArc ? null : runInM, ...footprint, start, join, rampStationM, radiusM, insideRadiusM:radiusM-halfWidth,
    sweepDeg:angle*180/Math.PI, segments, rows, areaM2,
    maxOuterChordErrorM:(radiusM+halfWidth)*(1-Math.cos(angle/(2*segments))),
    outsideWestM2:Math.max(0,areaM2-overlap(west)), freewayOverlapM2:overlap(freeway),
    receiverY:westY, rampY, gpsY, receiverMinusRampM:westY-rampY,
    fittedCollisionSha256:fit.candidateSha256, receiverMinusFittedRampM:westY-fittedRampY, wheelScreen,
    verification:'offline-tessellated-turn-footprint'};
}

if (import.meta.main) {
  const [revision, option, ...extra] = process.argv.slice(2);
  assert.ok(!extra.length && (option === undefined || option === '--early-truck-arc'));
  console.log(JSON.stringify(receiverTurn(revision,{earlierTruckArc:!!option}),null,2));
}
