// Disposable authored geometry in the source world's coordinate system.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { terrainIndices, terrainPatch, validateTerrain } from '../src/worldBuilder/document/terrainGrid.ts';
import { endSeamError, faceGrades, transitionApron } from './i5-sr905-transition-apron.mjs';
import { firstPavementEntry, objectHeight, overlapHeights } from './i5-sr905-receiver-fit.mjs';
import { intersectionArea } from './i5-sr905-support-footprint.mjs';

const fixtureId = 'south-bay-i5-sr905-outer-lane-taper-v1';
const asPoint = ([x, z]) => ({x, z});

function pointSegmentDistance([x,z], [ax,az], [bx,bz]) {
  const dx = bx-ax, dz = bz-az;
  const t = Math.max(0, Math.min(1, ((x-ax)*dx + (z-az)*dz)/(dx*dx + dz*dz)));
  return Math.hypot(x-ax-t*dx, z-az-t*dz);
}

function barrierClearance(patch, objects) {
  const barriers = objects.filter(o => o.solid && o.piece === 'downtown-plastic-barrier');
  assert.ok(barriers.length);
  const vertices = patch.terrain.points.map(([x,,z]) =>
    [patch.position[0]+x*patch.size[0], patch.position[2]+z*patch.size[2]]);
  const indices = terrainIndices(patch.terrain);
  let nearest = null;
  for (const object of barriers) {
    // These registered fixtures use a single axis-aligned local box at the root footprint.
    assert.deepEqual(object.parts, [{shape:'box', position:[0,0.5,0], size:[1,1,1]}]);
    const yaw = object.yaw*Math.PI/180;
    const box = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j]) => {
      const x = i*object.size[0]/2, z = j*object.size[2]/2;
      return [object.position[0]+x*Math.cos(yaw)+z*Math.sin(yaw),
        object.position[2]-x*Math.sin(yaw)+z*Math.cos(yaw)];
    });
    for (let i=0; i<indices.length; i+=3) {
      const face = indices.slice(i,i+3).map(index => vertices[index]);
      let distanceM = 0;
      if (intersectionArea(box,face) === 0) {
        const distances = (a,b) => a.flatMap(p => b.map((q,k) =>
          pointSegmentDistance(p,q,b[(k+1)%b.length])));
        distanceM = Math.min(...distances(box,face), ...distances(face,box));
      }
      if (!nearest || distanceM < nearest.distanceM) nearest = {id:object.id,distanceM};
    }
  }
  // The named solid parapets are all farther away even using enclosing plan
  // boxes for both meshes. Fail closed if that exclusion stops being valid.
  const parapets = objects.filter(o => o.solid && o.id.includes('parapet'));
  const boundsGap = (a,b,axis) => Math.max(0,
    Math.abs(a.position[axis]-b.position[axis])-(a.size[axis]+b.size[axis])/2);
  assert.ok(parapets.length);
  const parapetLowerBoundM = Math.min(...parapets.map(o => {
    assert.ok(o.yaw === 0 && o.terrain && !o.parts.length &&
      o.terrain.points.every(([x,,z]) => Math.abs(x)<=0.5 && Math.abs(z)<=0.5));
    return Math.hypot(boundsGap(o,patch,0),boundsGap(o,patch,2));
  }));
  assert.ok(parapetLowerBoundM > nearest.distanceM, 'measure nearer parapet faces explicitly');
  return {plasticBoxes:barriers.length, parapets:parapets.length, parapetLowerBoundM, nearest};
}

export function exitTaper(revision, {useShoulderStation = false} = {}) {
  const control = transitionApron(revision,{outerShoulder:true});
  const read = path => JSON.parse(execFileSync('git',['show',revision+':avenlab-server/src/assets/'+path],
    {maxBuffer:32*1024*1024}));
  const lanes = read('navigation/binational_practice.json').lanes;
  const objects = read('blocks/binational_practice_colliders.json').authored_layout.objects;
  const [freeway, west] = control.sourceSupports.map(id => objects.find(o => o.id === id));
  const {outerLane, laneWidthM} = control.shoulder;
  const lane = lanes[outerLane];
  const successor = control.referenceMovement[1];
  assert.ok(lane.road === freeway.id && lane.next.includes(successor));
  const dx = lane.end.x-lane.start.x, dz = lane.end.z-lane.start.z, length = Math.hypot(dx,dz);
  const forward = [dx/length,dz/length], normal = [-forward[1],forward[0]];
  const plan = (s,offset) => [lane.start.x+s*forward[0]+offset*normal[0],
    lane.start.z+s*forward[1]+offset*normal[1]];
  // Begin a lane width inside the source segment. Leave the last section for
  // the diagonal receiver tie. Twelve intervals discretize this design curve.
  const start = laneWidthM;
  const setbackM = useShoulderStation ? 0 : laneWidthM;
  const finish = length-control.startBeforeLaneEndM-setbackM;
  assert.ok(start < finish);
  const rows = [];
  for (let i=0; i<=12; i++) {
    const t = i/12, station = start+t*(finish-start);
    const center = laneWidthM*t*t*(3-2*t);
    const outer = plan(station,center+laneWidthM/2), inner = plan(station,center-laneWidthM/2);
    const innerY = objectHeight(freeway,inner);
    const edge = firstPavementEntry(freeway,{start:asPoint(outer),end:asPoint(inner)});
    assert.ok(edge && edge.fraction < 1);
    // Continue the measured crossfall to the new edge wherever the footprint widens.
    const outerY = innerY + (edge.surfaceY-innerY)/(1-edge.fraction);
    rows.push([[outer[0],outerY,outer[1]],[inner[0],innerY,inner[1]]]);
  }
  const mouth = rows.at(-1).map(([x,,z], side) => {
    const target = plan(length,(1.5-side)*laneWidthM);
    const hit = firstPavementEntry(west,{start:{x,z},end:asPoint(target)});
    assert.ok(hit && hit.fraction>0,'each side must meet the receiver downstream');
    return [hit.plan[0],hit.surfaceY,hit.plan[1]];
  });
  rows.push(mouth);
  const patch = terrainPatch(fixtureId,'I-5 outer-lane exit taper study',rows,freeway.color,'terrain-grid','firm');
  patch.terrain.points = rows.flat().map(p => p.map((v,i) => (v-patch.position[i])/patch.size[i]));
  validateTerrain(patch.terrain);
  const faces = faceGrades(patch,forward), areaM2 = faces.reduce((a,f) => a+f.areaM2,0);
  const freewayOverlap = overlapHeights(patch,freeway);
  const mouthCenter = mouth[0].map((v,i) => (v+mouth[1][i])/2);
  const ramp = lanes[successor], rampStart = [ramp.start.x,ramp.start.z], rampEnd = [ramp.end.x,ramp.end.z];
  const rampDx = ramp.end.x-ramp.start.x, rampDz = ramp.end.z-ramp.start.z;
  const headingChangeDeg = Math.atan2(Math.abs(forward[0]*rampDz-forward[1]*rampDx),
    forward[0]*rampDx+forward[1]*rampDz)*180/Math.PI;
  return {fixtureId, revision, sourceSupports:control.sourceSupports, sourceAdjacency:[outerLane,successor],
    sourceShoulderSha256:control.apronSha256, laneWidthM, taperRunM:finish-start, setbackM, patch,
    patchSha256:createHash('sha256').update(JSON.stringify(patch)).digest('hex'),
    areaM2, outsideFreewayM2:areaM2-freewayOverlap.overlapM2,
    westInteriorOverlapM2:overlapHeights(patch,west).overlapM2,
    relativeToFreewayM:{min:freewayOverlap.lowest.deltaM,max:freewayOverlap.highest.deltaM},
    startSeamErrorM:endSeamError(freeway,rows[0]), receiverSeamErrorM:endSeamError(west,mouth),
    mouthCenter, mouthToRampStartPlanM:Math.hypot(mouthCenter[0]-rampStart[0],mouthCenter[2]-rampStart[1]),
    mouthToRampSegmentPlanM:pointSegmentDistance([mouthCenter[0],mouthCenter[2]],rampStart,rampEnd), headingChangeDeg,
    maxAbsGradePct:Math.max(...faces.map(f=>Math.abs(f.gradePct))),
    maxAbsCrossSlopePct:Math.max(...faces.map(f=>Math.abs(f.crossSlopePct))),
    authoredBarriers:barrierClearance(patch,objects), verification:'offline-disposable-geometry'};
}

if (import.meta.main) {
  const [revision,option,...extra] = process.argv.slice(2);
  assert.ok(!extra.length && (option === undefined || option === '--shoulder-station'));
  console.log(JSON.stringify(exitTaper(revision,{useShoulderStation:!!option}),null,2));
}
