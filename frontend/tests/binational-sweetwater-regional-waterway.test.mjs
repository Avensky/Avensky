import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeSweetwaterBankGeometry} from '../src/worldBuilder/generation/sweetwaterBankGeometry.mjs';
import {buildSweetwaterReferencePlan} from '../src/worldBuilder/generation/sweetwaterReferencePlan.mjs';
import {buildSweetwaterRegionalWaterway,screenSweetwaterWaterwayProtectedRoads} from '../src/worldBuilder/generation/sweetwaterRegionalWaterway.mjs';
import {adaptSouthBayRoads} from '../src/worldBuilder/generation/southBayCorridors.ts';
import {landSurvey} from '../src/worldBuilder/generation/landSurvey.ts';
import {validateTerrain} from '../src/worldBuilder/document/terrainGrid.ts';
import {worldRow} from '../src/worldBuilder/generation/sweetwaterGirders.mjs';

const native=nativeSweetwaterBankGeometry(),plan=buildSweetwaterReferencePlan();
const before=JSON.stringify(native),beforePlan=JSON.stringify(plan);
const fit=buildSweetwaterRegionalWaterway(plan),cut=fit.nativeCut;
const {origin:[ox,oz],east:[ex,ez],south:[sx,sz]}=plan.localFrame;
const local=([x,y,z])=>[(x-ox)*ex+(z-oz)*ez,y,(x-ox)*sx+(z-oz)*sz];
const near=(a,b,epsilon=1e-8)=>assert.ok(Math.abs(a-b)<=epsilon,`${a} != ${b}`);
const close=(a,b,epsilon=1e-8)=>near(Math.hypot(...a.map((v,i)=>v-b[i])),0,epsilon);

test('the native mouth and mid-segment inland cut preserve exact bank vertices and entire retained tail',()=>{
 assert.equal(cut.start,0);assert.equal(cut.end,11);
 assert.deepEqual(fit.retainedAxis,native.axis.slice(cut.end));
 for(const [i,bank] of fit.banks.entries()){
   const source=native.sides[i];
   assert.deepEqual(bank.fit.rows[0],source.rows[0]);
   assert.deepEqual(bank.fit.rows.at(-1),source.rows[cut.end]);
   assert.deepEqual(bank.retainedRows,source.rows.slice(cut.end));
   const a=bank.objects[0],b=bank.objects.at(-1);
   for(let j=0;j<source.rows[0].length;j++){
     close(worldRow(a,a.terrain.points[j]),source.rows[0][j]);
     close(worldRow(b,b.terrain.points.at(j-source.rows[cut.end].length)),source.rows[cut.end][j]);
   }
 }
 const end=fit.samples.at(-1),a=native.axis[cut.end-1],b=native.axis[cut.end+1],d=Math.hypot(b[0]-a[0],b[1]-a[1]);
 close(end.normal,[-(b[1]-a[1])/d,(b[0]-a[0])/d]);
 near(end.curvature,0);
 assert.equal(JSON.stringify(nativeSweetwaterBankGeometry()),before);
 assert.equal(JSON.stringify(plan),beforePlan);
 assert.equal(fit.activation,false);
});

test('unchanged reference core and smooth native ties keep all bank offsets from folding',()=>{
 const core=fit.samples.filter(s=>s.x>=-30&&s.x<=190);
 assert.ok(core.length>200);
 for(const s of core){
   const p=local(s.center);
   near(p[0],s.x);near(p[2],8);near(s.curvature,0);
   near(s.sides[0].sections[2][0],40);near(s.sides[1].sections[2][0],40);
 }
 assert.ok(fit.receipt.maxCurvature<1/75);
 assert.ok(fit.receipt.minOffsetFactor>.20);
 for(let i=1;i<fit.samples.length;i++){
   const a=fit.samples[i-1],b=fit.samples[i];
   assert.ok(b.station>a.station&&b.x>a.x);
   assert.ok(Math.hypot(b.normal[0]-a.normal[0],b.normal[1]-a.normal[1])<.02);
 }
});

test('both banks and channel bed share exact packed source rows and one physical terrain cap',()=>{
 const north=fit.banks[0].fit,south=fit.banks[1].fit,bed=fit.bed;
 assert.deepEqual(north.indices,south.indices);assert.deepEqual(north.indices,bed.indices);
 assert.ok(bed.rows.length<fit.samples.length/4);
 assert.ok(fit.receipt.bankPlanError<=.20&&fit.receipt.bankHeightError<=.025);
 for(let i=0;i<bed.rows.length;i++){
   assert.deepEqual(bed.rows[i][0],south.rows[i].at(-1));
   assert.deepEqual(bed.rows[i][1],north.rows[i][0]);
 }
 for(const s of fit.samples){
   const [x,,z]=s.center;
   assert.ok(fit.capTerrain(x,z,30)<-2.6,'unopened channel center');
   near(fit.capTerrain(x,z,-9),-9);
 }
 for(const s of fit.samples.filter(s=>s.x>=-30&&s.x<=190))
   near(fit.capTerrain(s.center[0],s.center[2],50),-5.275,1e-6);
 assert.equal(fit.capTerrain(5000,5000,12),12);
 assert.equal(fit.receipt.triangles,fit.objects.reduce((n,o)=>n+validateTerrain(o.terrain),0));
 assert.ok(fit.objects.every(o=>o.solid&&Math.max(...o.size)<512));
 assert.ok(fit.receipt.triangles<2600);
});

test('2 low full-width cycleways have continuous fitted physical contact and dry-side benches',()=>{
 for(const [i,p] of fit.paths.entries()){
   const receipt=fit.receipt.bikeContact[i],ground=landSurvey(p.objects),bank=landSurvey(p.benches);
   assert.ok(p.raw.length>450&&p.packed.length<p.raw.length/4);
   for(const s of p.raw){
     near(Math.hypot(s.row[0][0]-s.row[1][0],s.row[0][2]-s.row[1][2]),plan.bike.width);
     near(s.point[1],plan.bike.elevation);
     near(ground(s.point[0],s.point[2]),1.1);
     if(s.x>=-30){
       assert.ok(bank(s.point[0],s.point[2])<=1.00500001);
     }
     if(s.x>=-30&&s.x<=190)near(local(s.point)[2],plan.bike.z[i]);
   }
   assert.equal(receipt.missing,0);assert.equal(receipt.missingBench,0);
   assert.ok(receipt.samples>2400&&receipt.benchSamples>2300);
   near(receipt.maximumHeightError,0);near(receipt.minimumBenchGap,.095);
   assert.ok(p.objects.every(o=>o.terrain.traffic===undefined),'path must not enter motor graph');
 }
 assert.equal(fit.receipt.bikeJunctionsConnected,false);
});

test('river and bike envelope screening preserves intended openings and reports eastern dry-end conflicts',()=>{
 for(const list of [fit.crossings,fit.fittedCrossings]){
   for(const id of ['i5-south-core','i5-north-core','ramp-i5-sr54-2','ramp-i5-sr54-4']){
     const crossing=list.find(c=>c.road===id&&c.kind==='bridge');
     assert.ok(crossing.waterArea>1000&&crossing.trailAreas.every(a=>a>40));
     assert.equal(crossing.insufficientTrailClearance,0);
   }
   const conflicts=list.filter(c=>c.kind==='embankment');
   assert.deepEqual(conflicts.map(c=>c.road),['ramp-i5-sr54-4','ramp-i5-sr54-3']);
   assert.ok(conflicts.every(c=>c.waterArea>1000),'do not reclassify dry tails as bridges silently');
 }
 assert.equal(fit.receipt.regionInstalled,false);
});

test('retained I-805 geometry is screened before and after the actual river fit, never mutated',()=>{
 const roads=adaptSouthBayRoads().roads,before=JSON.stringify(roads);
 const affected=screenSweetwaterWaterwayProtectedRoads(fit,roads);
 for(const id of ['ramp-i805-sr54-3','ramp-i805-sr54-6']){
   const hit=affected.find(r=>r.roadId===id);
   assert.equal(hit.oldArea,0);assert.ok(hit.newArea>300&&hit.newDeckGap>18);
 }
 const slip=affected.find(r=>r.roadId==='ramp-sweetwater-i805-on-s');
 assert.ok(slip.areaDelta>60&&slip.newDeckGap>6.9);
 assert.ok(affected.find(r=>r.roadId==='i805-south-4'));
 assert.equal(JSON.stringify(roads),before);
});
