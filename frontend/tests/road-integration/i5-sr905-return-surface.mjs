import assert from 'node:assert/strict';
import test from 'node:test';
import {receiverLaneSpacing,returnSurface,surfaceRows} from '../../scripts/i5-sr905-return-surface.mjs';

test('receiver spacing rejects longitudinally staggered or diverging lanes',()=>{
  const lane={road:'road',from:1,to:2,start:{x:0,z:0},end:{x:0,z:10}};
  assert.equal(receiverLaneSpacing(lane,{...lane,start:{x:3.65,z:0},end:{x:3.65,z:10}}),3.65);
  assert.throws(()=>receiverLaneSpacing(lane,{...lane,start:{x:3.65,z:1},end:{x:3.65,z:11}}),/cross-section/);
  assert.throws(()=>receiverLaneSpacing(lane,{...lane,end:{x:1,z:10}}),/parallel/);
});

test('surface rows use directed endpoint tangents and reject an unsupported edge',()=>{
  const from={start:{x:-10,z:0},end:{x:0,z:0}}, to={start:{x:0,z:0},end:{x:0,z:10}};
  const points=[{x:-2,y:0,z:0},{x:-1,y:0,z:0.3},{x:0,y:0,z:2}];
  const flat={id:'flat',sample:([x,z])=>Math.abs(x)<=4&&z>=-3&&z<=4?0:undefined};
  const rows=surfaceRows(points,from,to,1,[flat]);
  assert.deepEqual(rows[0].map(row=>row.point),[[-2,0,-1],[-2,0,1]]);
  assert.deepEqual(rows.at(-1).map(row=>row.point),[[1,0,2],[-1,0,2]]);
  assert.throws(()=>surfaceRows(points,from,to,5,[flat]),/left named pavement/);
});

test('shared-world return arc has a source-width supported pavement surface',()=>{
  const result=returnSurface('8936913b77ce71f693213561c2d261402719a2d1');
  assert.equal(result.worldId,'binational_practice');
  assert.equal(result.collisionSha256,'ec81d17908accd9ccf56df6a720e99a3bac859c644fee07b1b5e6701b4ef03a8');
  assert.equal(result.navigationSha256,'50ec75570777a55dc2c741e97ef5d7fb1c8eaf2021fc26f313ef36e433b0fd32');
  assert.deepEqual(result.sourceAdjacency,[4291,3608]);
  assert.ok(Math.abs(result.sourceLaneSpacingM-3.65)<1e-9);
  assert.ok(Math.abs(result.halfWidthM-1.825)<1e-9);
  assert.equal(result.rowCount,42);
  assert.equal(result.triangleCount,82);
  assert.ok(Math.abs(result.areaM2-78.20516649136968)<1e-9);
  assert.equal(result.geometrySha256,'8a56bd242a752c4e47b23edeba8fa4028e5e348f7a463d9081d1d6f75a8a0556');
  assert.ok(result.minSupportCount>=1);
  assert.deepEqual(result.supportOwners,
    ['bi-i5-905-ramp-0','bi-sr905-west-0','bi-i5-0-1','bi-i5-1-0']);
  assert.ok(result.worstGrade.gradePct<3);
  assert.ok(result.maxCenterlineDeviationM<1e-6);
  assert.ok(Math.abs(result.receiverNeighborClearanceM-1.825)<1e-9);
  assert.ok(Math.abs(result.oppositeRampCenterClearanceM-3.425)<1e-9);
  assert.equal(result.status,'inactive-pending-independent-swept-width-and-barrier-clearance');
});
