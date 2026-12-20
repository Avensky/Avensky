import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptSouthBayRoads} from '../src/worldBuilder/generation/southBayCorridors.ts';
import {buildSweetwaterReferencePlan,projectSweetwaterReferencePlan} from '../src/worldBuilder/generation/sweetwaterReferencePlan.mjs';
import {buildSweetwaterRegionalWaterway} from '../src/worldBuilder/generation/sweetwaterRegionalWaterway.mjs';
import {buildSweetwaterEasternAdapters} from '../src/worldBuilder/generation/sweetwaterEasternAdapters.mjs';
import {validateTerrain} from '../src/worldBuilder/document/terrainGrid.ts';

const roads=adaptSouthBayRoads().roads,plan=buildSweetwaterReferencePlan(),waterway=buildSweetwaterRegionalWaterway(plan);
const before=JSON.stringify(roads),beforePlan=JSON.stringify(plan);
const ref=new Map(projectSweetwaterReferencePlan(plan).map(r=>[r.id,r]));
const candidate=buildSweetwaterEasternAdapters(roads,plan,waterway);
const w=3.65;
const near=(a,b,e=1e-8)=>assert.ok(Math.abs(a-b)<=e,`${a} != ${b}`);
const close=(a,b,e=1e-8)=>near(Math.hypot(...a.map((v,i)=>v-b[i])),0,e);
const offset=(r,d)=>[r[0]+d*r[3],r[1],r[2]+d*r[4]];

test('both pairs reach the actual four-lane source without narrowing lanes or outer shoulders',()=>{
 for(const p of candidate.pairs){
   const west=p.direction==='west',native=roads.find(r=>r.id===p.native.id),row=native.rows[p.cut];
   assert.deepEqual(p.retainedRows,west?native.rows.slice(0,p.cut+1):native.rows.slice(p.cut));
   for(const value of Object.values(p.seam))assert.ok(value<1e-8);
   const [a,b]=p.tails.map(t=>t.fit.rows.at(west?0:-1));
   near(a[6],w+3);near(a[7],w);near(b[6],w);near(b[7],w+3);
   close(offset(a,-a[6]),offset(row,-row[6]));
   close(offset(b,b[7]),offset(row,row[7]));close(offset(a,a[7]),offset(b,-b[6]));
   for(const t of p.tails){
     assert.ok(t.fit.rows.every(r=>r[6]>=w-1e-9&&r[7]>=w-1e-9));
     assert.equal(t.road[west?'from':'to'],native.id+':row-'+p.cut);
     assert.ok(t.receipt.minRadius>=85&&t.receipt.maxGrade<=.08&&t.receipt.minForward>.05);
   }
 }
 assert.equal(JSON.stringify(roads),before);assert.equal(JSON.stringify(plan),beforePlan);
 assert.equal(candidate.activation,false);
});

test('eight source lane paths continue in travel order through exact shared native and core nodes',()=>{
 for(const p of candidate.pairs){
   const west=p.direction==='west',guides=[...p.retainedGuides,...p.tails.flatMap(t=>[...t.guides,...t.coreGuides])];
   const nodes=new Map(),links=new Map(),incoming=new Map();
   for(const g of guides){
     near(g.width,w);assert.ok(!links.has(g.from),'unexpected multiple outgoing source paths');
     links.set(g.from,g.to);incoming.set(g.to,(incoming.get(g.to)||0)+1);
     for(const [key,value] of [[g.from,g.points[0].point],[g.to,g.points.at(-1).point]]){
       if(nodes.has(key))close(nodes.get(key),value);else nodes.set(key,value);
     }
     for(let i=1;i<g.points.length;i++)assert.ok(g.points[i].station>g.points[i-1].station);
   }
   for(const t of p.tails)for(let lane=0;lane<2;lane++){
     const i=(t.side<0?0:2)+lane,native=p.retainedGuides[i],local=t.coreGuides[lane],adapter=t.guides[lane];
     const start=west?native.from:local.from,end=west?local.to:native.to;
     assert.equal(links.get(start),adapter.from);assert.equal(links.get(adapter.from),adapter.to);
     assert.equal(links.get(adapter.to),end);assert.ok(!links.has(end));assert.ok(!incoming.has(start));
     for(const [j,g] of adapter.points.entries()){
       const r=t.fit.rows[j],d=(g.point[0]-r[0])*r[3]+(g.point[2]-r[2])*r[4];
       near(d,(lane-.5)*w);
       assert.ok(d-w/2>=-r[6]-1e-8&&d+w/2<=r[7]+1e-8);
     }
   }
 }
});

test('central plan, elevations, shoulders, and original open bridge intervals survive the dry cuts exactly',()=>{
 for(const p of candidate.pairs)for(const t of p.tails){
   const west=p.direction==='west',source=ref.get(t.road.id),station=source.rows[t.localCut][5];
   const original=west?source.rows.slice(t.localCut):source.rows.slice(0,t.localCut+1);
   const joined=west?t.road.rows.slice(t.fit.rows.length-1):t.road.rows.slice(0,t.localCut+1);
   assert.equal(joined.length,original.length);
   const delta=west?t.fit.length-station:0;
   for(let i=0;i<original.length;i++){
     close(joined[i].slice(0,5),original[i].slice(0,5));close(joined[i].slice(6),original[i].slice(6));
     near(joined[i][5],original[i][5]+delta);
   }
   const bridges=source.structure.filter(s=>s.kind==='bridge'),kept=t.road.structure.filter(s=>s.kind==='bridge');
   assert.equal(kept.length,bridges.length);
   for(let i=0;i<bridges.length;i++){
     near(kept[i].from,bridges[i].from+delta);near(kept[i].to,bridges[i].to+delta);
     assert.ok(west?station<bridges[i].from:station>bridges[i].to);
   }
 }
});

test('packed one-way solid pavement supports every sampled two-lane footprint and outer barrier source',()=>{
 let count=0,triangles=0;
 for(const t of candidate.tails){
   const r=t.receipt;
   assert.equal(r.triangles,validateTerrain(t.pavement.object.terrain));assert.equal(t.pavement.object.solid,true);
   assert.equal(t.pavement.object.terrain.traffic,'one-way');
   assert.ok(r.fittedRows<r.rawRows/2&&r.maxPlanError<=.035&&r.maxSurfaceError<=.01);
   assert.equal(r.missingContact,0);assert.ok(r.maxContactError<.005);
   count+=r.contactSamples;triangles+=r.triangles;
   for(const [i,row] of t.pavement.rows.entries())close(t.outerBarrier[i],offset(row,t.side<0?-row[6]:row[7]));
 }
 assert.ok(count>5900);assert.ok(triangles<400);
});

test('four dry adapters keep water and low trails clear, with no core conflicts or hidden I-805 movements',()=>{
 for(const screen of [candidate.raw,candidate.fitted]){
   for(const d of screen.dry){assert.equal(d.waterArea,0);assert.deepEqual(d.crestTrailAreas,[0,0]);}
   assert.deepEqual(screen.referenceHits,[]);
   assert.ok(screen.overlaps.every(h=>h.area<.001&&h.conflictArea<.001));
   const conflicts=screen.protectedHits.filter(h=>h.conflictArea>.001);
   assert.equal(conflicts.length,4);
   assert.deepEqual([...new Set(conflicts.map(h=>h.retainedRoad))].sort(),['ramp-i805-sr54-3','ramp-i805-sr54-6']);
 }
 assert.deepEqual(candidate.missingMovements.map(m=>m.roadId),['ramp-i805-sr54-3','ramp-i805-sr54-4','ramp-i805-sr54-6']);
 for(const m of candidate.missingMovements){
   const r=roads.find(r=>r.id===m.roadId);assert.equal(m.from,r.from);assert.equal(m.to,r.to);
   assert.ok(!candidate.supersededRoads.includes(m.roadId));
 }
 for(const id of ['ramp-i805-sr54-5','ramp-i805-sr54-8'])assert.ok(!candidate.supersededRoads.includes(id));
});

test('only dry adapter fill profiles are emitted and water/trail terrain caps remain authoritative',()=>{
 assert.equal(candidate.fill.strips.length,4);assert.deepEqual(candidate.fill.openSpans,[]);assert.deepEqual(candidate.fill.abutments,[]);
 for(const t of candidate.tails){
   const strip=candidate.fill.strips.find(s=>s.roadId===t.road.id);
   assert.equal(strip.range.from,0);near(strip.range.to,t.fit.length);
 }
 for(const s of waterway.samples.filter(s=>s.x>=-30&&s.x<=190))
   near(candidate.clipFillHeight(s.center[0],s.center[2],50),-5.275,1e-6);
 for(const path of waterway.paths)for(const sample of path.packed)
   assert.ok(candidate.clipFillHeight(sample.point[0],sample.point[2],50)<=.82+1e-8);
 assert.equal(candidate.clipFillHeight(5000,5000,12),12);
});
