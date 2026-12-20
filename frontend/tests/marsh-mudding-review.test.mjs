import test from 'node:test';
import assert from 'node:assert/strict';
import {terrainPatch,terrainIndices,validateTerrain} from '../src/worldBuilder/document/terrainGrid.ts';
import {reviewMarshMudding,scanMarshPlan} from '../src/worldBuilder/generation/marshMuddingReview.mjs';

const hash='ab'.repeat(32),sourceSha256={frame:hash,coast:hash,bays:hash,wetlands:hash};
const ring=(l,t,r,b)=>[[l,t],[r,t],[r,b],[l,b],[l,t]];
const plan=()=>({kind:'coastal-plan-source',activation:'inactive',version:1,sourceSha256,metrics:{unresolvedBands:0},
  domain:[0,0,100,100],bands:[{z0:0,z1:100,spans:[[0,10,0,10,'water'],[10,100,10,100,'land']]}],
  wetlands:[{sourceId:'test',polygonIndex:0,code:'E2USN',bounds:[15,15,85,85],class:'Estuarine and Marine Wetland',noBuildingPlacement:true,
    rings:[ring(15,15,85,85)]}]});
const review={ids:['marsh-flat'],sourceSha256,elevationHash:hash,highTideY:.2,dryMargin:.15,wetlandId:'test',polygonIndex:0};
const flat=(y=1)=>terrainPatch('marsh-flat','Game-only marsh test',
  [[[22,y,22],[25,y,22],[28,y,22]],[[22,y,30],[25,y,30],[28,y,30]]],'#998866','terrain-grid','grass');

test('mud grid and 3-point mud trail use the existing physical triangle geometry, not street lanes',()=>{
  const o=flat(),g={...o.terrain,surface:'mud',trail:true};
  assert.equal(validateTerrain(g),4);assert.deepEqual(terrainIndices(g),terrainIndices(o.terrain));
  assert.throws(()=>validateTerrain({...g,traffic:'two-way',columns:2}),/street ribbon/);
  assert.throws(()=>validateTerrain({...g,columns:2}),/trail/);
});
test('dry contiguous synthetic marsh candidate becomes only an inactive material retag',()=>{
  const original=flat(),before=structuredClone(original);
  const out=reviewMarshMudding([original],plan(),review);
  assert.equal(out.activation,'inactive');assert.deepEqual(out.holds,[]);
  assert.equal(out.candidates.length,1);assert.equal(out.candidates[0].shapeCount,4);
  const next=out.candidates[0].object;
  assert.equal(next.terrain.surface,'mud');assert.deepEqual(original,before);
  assert.deepEqual({...next,color:original.color,terrain:{...next.terrain,surface:'grass'}},original);
  assert.equal(out.remainingGates.length,3);
});
test('tide, source hash, locked geometry and missing IDs fail closed',()=>{
  assert.match(reviewMarshMudding([flat(.3)],plan(),review).holds[0].reasons[0],/tide/);
  assert.throws(()=>reviewMarshMudding([flat()],plan(),{...review,elevationHash:''}),/elevation/);
  assert.throws(()=>reviewMarshMudding([flat()],plan(),{...review,sourceSha256:{}}),/source identity/);
  assert.equal(reviewMarshMudding([{...flat(),locked:true}],plan(),review).candidates.length,0);
  assert.equal(reviewMarshMudding([],plan(),review).candidates.length,0);
});
test('wetland hole entirely inside triangle is held even when all grid vertices are inside marsh',()=>{
  const p=plan();p.wetlands[0].rings.push(ring(22.1,22.1,22.3,22.3));
  assert.match(reviewMarshMudding([flat()],p,review).holds[0].reasons[0],/hole/);
});
test('a water channel across the middle of a triangle cannot pass on endpoint samples',()=>{
  const p=plan();
  p.bands=[{z0:0,z1:24,spans:[[0,10,0,10,'water'],[10,100,10,100,'land']]},
    {z0:24,z1:26,spans:[[0,100,0,100,'water']]},
    {z0:26,z1:100,spans:[[0,10,0,10,'water'],[10,100,10,100,'land']]}];
  assert.match(reviewMarshMudding([flat()],p,review).holds[0].reasons[0],/shoreline/);
});
test('source wetland classification cannot turn deepwater, roads or occupied land into mud',()=>{
  const p=plan();p.wetlands[0].class='Estuarine and Marine Deepwater';
  assert.throws(()=>reviewMarshMudding([flat()],p,review),/deepwater/);
  const road={...flat(),id:'road',terrain:{...flat().terrain,surface:'firm'}};
  assert.match(reviewMarshMudding([flat(),road],plan(),review).holds[0].reasons[0],/overlap/);
  assert.equal(reviewMarshMudding([{...road,id:'marsh-flat'}],plan(),review).candidates.length,0);
});

test('plan-only scan finds one connected entirely interior patch, not an elevation or route',()=>{
  const r=scanMarshPlan(plan(),[20,20,40,40],5);
  assert.equal(r.acceptedCells,16);assert.equal(r.largestComponentCells,16);
  assert.match(r.verticalStatus,/unresolved/);assert.equal(r.activation,'inactive');
  assert.deepEqual(r.largestComponent.firstCell,[20,20]);
});

test('horizontal shoreline contacts and overlapping selected supports remain on hold',()=>{
  const p=plan();p.horizontalEdges=[[21,29,25]];
  assert.match(reviewMarshMudding([flat()],p,review).holds[0].reasons[0],/shoreline/);
  const other={...flat(),id:'other'};
  const out=reviewMarshMudding([flat(),other],plan(),{...review,ids:['marsh-flat','other']});
  assert.equal(out.candidates.length,0);assert.equal(out.holds.length,2);
});
