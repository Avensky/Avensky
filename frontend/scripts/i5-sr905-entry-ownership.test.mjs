import assert from 'node:assert/strict';
import test from 'node:test';
import {entryOwnership} from './i5-sr905-entry-ownership.mjs';
import {area,intersectionArea} from './i5-sr905-support-footprint.mjs';

const world = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const near = (actual,expected) => assert.ok(Math.abs(actual-expected)<1e-6,actual+' vs '+expected);

test('clipped I-5 footprint protects the full west lane but exposes a vertical step', () => {
  const fit=entryOwnership(world,{protectWestLane:true});
  assert.equal(fit.fixtureId,'south-bay-i5-sr905-lane-protected-cut-v1');
  assert.deepEqual(fit.sourceAdjacency,[3602,4290]);
  near(fit.halfWidthM,1.825);
  const [a,b]=fit.edge, dx=b[0]-a[0], dz=b[1]-a[1];
  for (const polygon of fit.cut) for (const [x,z] of polygon)
    assert.ok((dx*(z-a[1])-dz*(x-a[0]))/Math.hypot(dx,dz)>=-1e-8);
  near(fit.areaM2,36.987981892);
  near(fit.westCenterM,0);
  near(fit.freewayCenterM,3.776626732);
  near(fit.worstSeam.westY,5.193164523);
  near(fit.worstSeam.freewayY,4.595216729);
  near(fit.worstSeam.stepM,0.597947794);
});

test('even the entry vertex fan intersects a retained SR-905 lane', () => {
  const result = entryOwnership(world);
  assert.deepEqual(result.sourceAdjacency,[3602,4290]);
  assert.deepEqual(result.sourceHits.map(hit=>hit.id),['bi-sr905-west-0','bi-i5-0-1']);
  near(result.sourceHits[0].y-result.sourceHits[1].y,0.645855427);
  near(result.wholeOverlap.overlapAreaM2,359.869941709);
  assert.deepEqual(result.wholeOverlap.laneCrossings.map(row=>row.index),
    [3600,3601,3602,3603,3604,4154,4155,4156,4290,4291]);
  const fan = result.entryFan;
  near(fan.overlapAreaM2,46.878986012);
  assert.deepEqual(fan.laneCrossings.map(row=>row.index),[3600,3601,3602,4155]);
  near(fan.laneCrossings.find(row=>row.index===4155).distanceM,2.493737138);
  near(fan.laneCrossings.find(row=>row.index===3602).distanceM,4.292048023);
  // Prove the summed overlap areas have no duplicated interiors.
  for (const footprint of [result.wholeOverlap,fan]) {
    const prior=[];
    for (const polygon of footprint.polygons) {
      for (let i=1;i+1<polygon.length;i++) {
        const tri=[polygon[0],polygon[i],polygon[i+1]];
        if (area(tri)<1e-10) continue;
        for (const other of prior) near(intersectionArea(other,tri),0);
        prior.push(tri);
      }
    }
  }
});
