import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptSouthBayRoads} from '../src/worldBuilder/generation/southBayCorridors.ts';
import {buildSweetwaterReferencePlan,projectSweetwaterReferencePlan} from '../src/worldBuilder/generation/sweetwaterReferencePlan.mjs';
import {buildSweetwaterRegionalWaterway} from '../src/worldBuilder/generation/sweetwaterRegionalWaterway.mjs';
import {buildSweetwaterEasternAdapters} from '../src/worldBuilder/generation/sweetwaterEasternAdapters.mjs';
import {buildSweetwaterEastboundExit} from '../src/worldBuilder/generation/sweetwaterEastboundExit.mjs';
import {applyRoadEarthworkGrid} from '../src/worldBuilder/generation/roadEarthworkProfiles.mjs';
import {validateTerrain} from '../src/worldBuilder/document/terrainGrid.ts';

const roads=adaptSouthBayRoads().roads,plan=buildSweetwaterReferencePlan(),water=buildSweetwaterRegionalWaterway(plan);
const before=JSON.stringify(roads),beforePlan=JSON.stringify(plan),parent=buildSweetwaterEasternAdapters(roads,plan,water);
const c=buildSweetwaterEastboundExit(roads,plan,water,parent),ref=new Map(projectSweetwaterReferencePlan(plan).map(r=>[r.id,r]));
const w=3.65,near=(a,b,e=1e-8)=>assert.ok(Math.abs(a-b)<=e,`${a} != ${b}`);
const close=(a,b,e=1e-8)=>near(Math.hypot(...a.map((v,i)=>v-b[i])),0,e);
const ease=t=>(t=Math.max(0,Math.min(1,t)),t*t*t*(10+t*(-15+6*t)));
const point=(r,d)=>[r[0]+d*r[3],r[1],r[2]+d*r[4]];

test('earlier shared eastbound seam preserves central core, both westbound adapters, and actual retained endpoints',()=>{
 assert.equal(c.activation,false);assert.equal(c.west,parent.pairs[0]);
 assert.equal(JSON.stringify(roads),before);assert.equal(JSON.stringify(plan),beforePlan);
 for(const t of c.incoming){
   const original=ref.get(t.road.id),cut=t.cut,station=original.rows[cut][5];
   assert.deepEqual(t.road.rows.slice(0,cut),original.rows.slice(0,cut));
   close(t.road.rows[cut],original.rows[cut]);assert.ok(station>original.structure.filter(s=>s.kind==='bridge').at(-1).to);
   assert.deepEqual(t.road.structure.filter(s=>s.kind==='bridge'),original.structure.filter(s=>s.kind==='bridge'));
 }
 assert.deepEqual(c.retainedRows,c.native.rows.slice(c.nativeCut));
 const ramp=roads.find(r=>r.id===c.exit.id);
 assert.deepEqual(c.exit.retainedRows,ramp.rows.slice(c.exit.cut));assert.equal(c.exit.to,ramp.to);
 assert.equal(c.exit.retainedGuides[0].to,ramp.id+':lane-0@'+(ramp.rows.length-2));
 assert.ok(Object.values(c.seams).every(n=>n<1e-8));
});

test('four 3.65m through lanes stay full width while an independent fifth exit lane opens',()=>{
 const bound=c.approach.at(-1)[5];
 for(const r of c.approach){
   near(r[6],2*w+3);near(r[7],2*w+3+w*ease((r[5]-bound+c.openingLength)/c.openingLength));
 }
 near(c.approach.at(-1)[6]+c.approach.at(-1)[7],5*w+6);
 for(const r of c.through){
   near(r[6],2*w+3);near(r[7],2*w+3*ease((r[5]-bound)/c.shoulderLength));
 }
 near(c.through.at(-1)[6]+c.through.at(-1)[7],4*w+6);
 near(c.exit.fit.rows[0][6],w/2);near(c.exit.fit.rows[0][7],w/2+3);
 const end=c.exit.fit.rows.at(-1);near(end[6],3.2);near(end[7],3.2);
 assert.ok(c.openingLength>=75&&c.receipt.dispatchStation>c.openingLength);
 assert.ok(c.receipt.incoming.every(r=>r.minRadius>=85&&r.maxGrade<=.08));
 assert.ok(c.receipt.carrier.minRadius>=85&&c.receipt.carrier.maxGrade<=.08);
 assert.ok(c.receipt.exit.minRadius>=45&&c.receipt.exit.maxGrade<=.08);
});

test('each source lane reaches every retained eastbound lane and preserved I-805 exit using only forward adjacent transitions',()=>{
 const nodes=new Map(),edges=new Map(),ids=new Set();
 for(const g of c.allGuides){
   assert.ok(!ids.has(g.id));ids.add(g.id);near(g.width,w);
   for(const [k,pt] of [[g.from,g.points[0].point],[g.to,g.points.at(-1).point]]){
     if(nodes.has(k))close(nodes.get(k),pt);else nodes.set(k,pt);
   }
   if(!edges.has(g.from))edges.set(g.from,[]);edges.get(g.from).push(g.to);
   for(let i=1;i<g.points.length;i++)assert.ok(g.points[i].station>g.points[i-1].station);
   if(g.kind==='lane-change'||g.kind==='exit-taper')near(Math.abs(g.points.at(-1).offset-g.points[0].offset),w);
 }
 const reach=start=>{const seen=new Set([start]),q=[start];while(q.length)for(const n of edges.get(q.shift())??[])if(!seen.has(n)){seen.add(n);q.push(n)}return seen};
 const targets=[...parent.pairs[1].retainedGuides.map(g=>g.to),c.exit.retainedGuides[0].to];
 for(const t of c.incoming)for(const core of t.coreGuides){
   const seen=reach(core.from);for(const target of targets){assert.ok(seen.has(target),core.from+' cannot reach '+target);assert.ok(!reach(target).has(core.from));}
 }
 assert.ok(c.transitions.every(g=>g.length>=27&&g.minRadius>=26&&g.maxGrade<=.08));
 // The guide curvature is measured, not treated as native replay.
 assert.ok(c.transitions.some(g=>g.minRadius<30));
});

test('packed one-way sources support every new drive guide, including all lane changes and shared seams',()=>{
 let triangles=0;
 for(const s of c.parts){
   assert.ok(s.pavement.object.solid);assert.equal(s.pavement.object.terrain.traffic,'one-way');
   triangles+=validateTerrain(s.pavement.object.terrain);
   assert.ok(s.pavement.maxPlanError<=.035&&s.pavement.maxSurfaceError<=.01);
 }
 assert.equal(triangles,c.receipt.triangles);assert.ok(triangles<300);
 assert.ok(c.receipt.contact.probes>7400);assert.equal(c.receipt.contact.missing,0);
 assert.ok(c.receipt.contact.maxHeightError<.006);
 for(const g of c.exteriorEdges){
   const src=c.parts.find(s=>s.id===g.part);
   for(const [i,r] of src.pavement.rows.entries())close(g.points[i],point(r,g.side<0?-r[6]:r[7]));
 }
 assert.ok(!c.exteriorEdges.some(e=>e.side>0&&e.part.includes('through')));
});

test('raw and packed screens clear both trails and the river; only unresolved I-805 NB entry conflicts',()=>{
 for(const result of [c.raw,c.fitted]){
   for(const d of result.dry){assert.equal(d.waterArea,0);assert.deepEqual(d.crestTrailAreas,[0,0]);}
   assert.deepEqual(result.seams,[]);assert.deepEqual(result.coreHits,[]);
   const conflicts=result.protectedHits.filter(h=>h.conflictArea>.001);
   assert.equal(conflicts.length,1);assert.equal(conflicts[0].road,'ramp-i805-sr54-3');
   assert.ok(conflicts[0].conflictArea>240&&conflicts[0].conflictArea<250);
   assert.ok(result.protectedHits.every(h=>h.part.includes('open-reserve')));
   assert.ok(!result.protectedHits.some(h=>h.road===c.exit.id));
 }
 assert.deepEqual(c.missingMovements.map(m=>m.roadId),['ramp-i805-sr54-3','ramp-i805-sr54-4']);
});

test('protected overlap is reserved open, even where adjoining dry fill could otherwise reach it',()=>{
 const r=c.reservation;
 assert.ok(r.from<=r.firstOverlap-12&&r.to>=r.lastOverlap);
 assert.equal(r.continuesAtNative,c.native.id);
 assert.equal(c.fill.openSpans.length,1);assert.deepEqual(c.fill.openSpans[0].rows,r.rows);
 assert.equal(c.fill.abutments.length,0);assert.ok(!c.fill.strips.some(s=>s.id.includes('open-reserve')));
 // The raster uses the same opening rows to restore original base under
 // the still-unresolved structure. Check the entry, mid and downstream
 // centerline within the opening (not actual regional installed terrain).
 for(const row of [r.rows[3],r.rows[Math.floor(r.rows.length/2)],r.rows.at(-4)]){
   const x=[row[0]-1,row[0],row[0]+1],z=[row[2]-1,row[2],row[2]+1],base=Array(9).fill(.75);
   const h=applyRoadEarthworkGrid({x,z,base},c.parts,c.fill);assert.ok(h[4]<=.75+1e-8);
 }
 for(const path of water.paths)for(const s of path.packed)assert.ok(c.clipFillHeight(s.point[0],s.point[2],50)<=.82+1e-8);
});
