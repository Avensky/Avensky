import assert from 'node:assert/strict';
import test from 'node:test';
import {roadPointBounds} from '../../scripts/i5-sr905-road-release.mjs';
import {receiverLaneSpacing,returnSurface,surfaceRows} from '../../scripts/i5-sr905-return-surface.mjs';

test('road bounds include intermediate 512 m cells and preserve deck height',()=>{
  assert.deepEqual(roadPointBounds([[-1,8,512],[520,11,513]]), {
    min:[-1,8,512], max:[520,11,513], cells:[[-1,1],[0,1],[1,1]],
  });
  assert.throws(()=>roadPointBounds([[0,NaN,2]]), /finite road geometry/);
});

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
  const {surfaceBounds, edgeSupportReaders} = result.sectorHandoff;
  assert.deepEqual(surfaceBounds.cells, [[2,4]]);
  assert.deepEqual(edgeSupportReaders.map(record => record.placementId), result.supportOwners);
  assert.deepEqual(edgeSupportReaders.map(record => record.sourceIndex), [214,208,192,193]);
  assert.ok(edgeSupportReaders.every(record => record.readerCells.some(([x,z]) => x === 2 && z === 4)));
  const receiver = edgeSupportReaders.find(record => record.placementId === 'bi-i5-1-0');
  assert.deepEqual(receiver.ownerCell, [1,3]);
  assert.deepEqual(receiver.readerCells, [[1,3],[1,4],[2,3],[2,4]]);
  assert.equal(receiver.sourceRecordSha256, '3ff5c731bc8086ba6b656caf6073fcf0179d749e393b29be318ded430f73f463');
  assert.ok(result.worstGrade.gradePct<3);
  assert.ok(result.maxCenterlineDeviationM<1e-6);
  assert.ok(Math.abs(result.receiverNeighborClearanceM-1.825)<1e-9);
  assert.ok(Math.abs(result.oppositeRampCenterClearanceM-3.425)<1e-9);
  assert.equal(result.status,'inactive-pending-independent-swept-width-and-barrier-clearance');
});

test('the same return on main fails the pinned vertical fit before native replay',()=>{
  const result=returnSurface('e5538aceb9724de52be45b7444d93a65ec425bff');
  assert.deepEqual(result.sourceAdjacency,[4291,3608]);
  assert.equal(result.geometrySha256,'890081039bcb6ce0c56379962871c0aafcf9740b68713e357a770c48b6a22f86');
  assert.equal(result.status,'blocked-return-surface-source-fit');
  assert.equal(result.worstGrade.index,65);
  assert.ok(Math.abs(result.worstGrade.gradePct-83.819473)<1e-6);
  const {arcY,edges}=result.centerlineWitness;
  const midpointY=(edges[0].point[1]+edges[1].point[1])/2;
  assert.ok(Math.abs(Math.abs(midpointY-arcY)-result.maxCenterlineDeviationM)<1e-9);
  assert.ok(Math.abs(result.maxCenterlineDeviationM-0.188674)<1e-6);
});
