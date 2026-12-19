import assert from 'node:assert/strict';
import test from 'node:test';
import {area, intersectionArea} from './i5-sr905-support-footprint.mjs';
import {protectedCutBlend} from './i5-sr905-protected-cut-blend.mjs';
import {downstreamOwnership} from './i5-sr905-downstream-ownership.mjs';

const world='f786ff72879b2acc134aae3755ae703cfd0e4f34';
const plan=face=>face.map(([x,,z])=>[x,z]);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} vs ${b}`);

test('downstream strip replaces exactly its parent footprint and exposes the remaining seam',()=>{
  const result=downstreamOwnership(world), parent=protectedCutBlend(world);
  assert.equal(result.stripSha256,'ff889729ee89e9fb3970c460f95b70fbfc5f19bc28008021f5f4d2cff5802ce6');
  assert.equal(result.parentSha256,'f2bd62724421874d5b9054370eaaa9135f27a3ecea3ed922b46fceed5476dd9c');
  assert.equal(result.retained.length,5);
  const owned=[...result.retained.map(row=>row.triangle),...result.stripFaces];
  for(const [i,face] of owned.entries()) {
    assert.ok(area(plan(face))>1e-10);
    for(const other of owned.slice(i+1)) near(intersectionArea(plan(face),plan(other)),0);
  }
  for(const {triangle,parentIndex} of result.retained) {
    const original=parent.triangles[parentIndex];
    near(intersectionArea(plan(triangle),plan(original)),area(plan(triangle)));
    // A child stays on its original parent's plane, including new cut vertices.
    const [a,b,c]=original, ab=b.map((v,i)=>v-a[i]), ac=c.map((v,i)=>v-a[i]);
    const normal=[ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0]];
    for(const p of triangle) near(p.reduce((sum,v,i)=>sum+(v-a[i])*normal[i],0)/Math.hypot(...normal),0);
  }
  near(result.removedAreaM2,6.0426036732);
  near(result.residualOverlapM2,0);
  near(result.maxSeam.gapM,0.3606457750);
  near(result.maxSeam.stripY,4.9603084632);
  near(result.maxSeam.parentY,4.5996626881);
  assert.equal(result.freewayAtSeam.id,'bi-i5-0-1');
  near(result.freewayAtSeam.y,result.maxSeam.parentY);
  near(result.sideConstraint.minimumPeakGradePct,14.586373230);
  near(result.sideConstraint.runM,3.776628938);
  near(result.sideConstraint.requiredRunM,5.508731925);
  assert.ok(result.sideConstraint.minimumPeakGradePct>result.sideConstraint.limitPct);
  assert.deepEqual(result.sourceAdjacency,[3602,4290]);
  assert.equal(result.status,'inactive-source-study');
});
