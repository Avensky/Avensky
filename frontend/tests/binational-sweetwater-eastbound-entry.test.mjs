import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptSouthBayRoads} from '../src/worldBuilder/generation/southBayCorridors.ts';
import {buildSweetwaterReferencePlan} from '../src/worldBuilder/generation/sweetwaterReferencePlan.mjs';
import {buildSweetwaterRegionalWaterway} from '../src/worldBuilder/generation/sweetwaterRegionalWaterway.mjs';
import {buildSweetwaterEasternAdapters} from '../src/worldBuilder/generation/sweetwaterEasternAdapters.mjs';
import {buildSweetwaterEastboundExit} from '../src/worldBuilder/generation/sweetwaterEastboundExit.mjs';
import {buildSweetwaterEastboundEntry} from '../src/worldBuilder/generation/sweetwaterEastboundEntry.mjs';
import {validateTerrain} from '../src/worldBuilder/document/terrainGrid.ts';
import {applyRoadEarthworkGrid} from '../src/worldBuilder/generation/roadEarthworkProfiles.mjs';
import {landSurvey} from '../src/worldBuilder/generation/landSurvey.ts';

const roads=adaptSouthBayRoads().roads,plan=buildSweetwaterReferencePlan(),water=buildSweetwaterRegionalWaterway(plan),
 before=JSON.stringify(roads),beforePlan=JSON.stringify(plan),bank=buildSweetwaterEasternAdapters(roads,plan,water),
 parent=buildSweetwaterEastboundExit(roads,plan,water,bank),c=buildSweetwaterEastboundEntry(roads,plan,water,bank,parent);
const near=(a,b,e=1e-8)=>assert.ok(Math.abs(a-b)<=e,`${a} != ${b}`);
const close=(a,b,e=1e-8)=>near(Math.hypot(...a.map((v,i)=>v-b[i])),0,e);
const w=3.65,ease=t=>(t=Math.max(0,Math.min(1,t)),t*t*t*(10+t*(-15+6*t)));
const p=(r,d)=>[r[0]+r[3]*d,r[1],r[2]+r[4]*d];

test('right-loop alternative keeps the real native entry, unchanged reference core and previous exit',()=>{
 const orig=roads.find(r=>r.id===c.entry.id);
 assert.equal(c.activation,false);assert.equal(c.parent,parent);
 assert.equal(c.entry.from,orig.from);assert.equal(c.entry.originalTo,orig.to);
 assert.deepEqual(c.entry.retainedRows,orig.rows.slice(0,c.entry.cut+1));
 assert.equal(JSON.stringify(roads),before);assert.equal(JSON.stringify(plan),beforePlan);
 for(const p of parent.parts.filter(p=>!p.id.includes('swr-east-carriageway-through-')))assert.ok(c.parts.includes(p));
 assert.equal(c.parent.west,bank.pairs[0]);
 assert.ok(Object.values(c.seams).every(v=>v<1e-8));
 assert.ok(c.receipt.loop.every(f=>f.minRadius>=45&&f.maxGrade<=.08&&f.minForward>.05));
 // Explicitly retain the visual/footprint tradeoff, not an accepted fit.
 assert.ok(c.entry.replacementLength>2*c.entry.originalTailLength);
});

test('right auxiliary receives one full lane after the NB exit, maintaining all four lanes and exact native widths',()=>{
 const s=c.receipt.mergeStation;
 assert.ok(s>parent.receipt.dispatchStation&&c.receipt.actualTaperLength>=75);
 for(const r of c.pre){
   const old=parent.through.find(v=>v[5]===r[5]);
   close(r.slice(0,7),old.slice(0,7));near(r[7],Math.min(old[7],2*w+3*ease((s-r[5])/c.shoulderLength)));
 }
 for(const r of c.post){
   const old=parent.through.find(v=>v[5]===r[5]);
   close(r.slice(0,7),old.slice(0,7));near(r[7],2*w+3+w*(1-ease((r[5]-s)/c.taperLength)));
 }
 near(c.pre.at(-1)[7],2*w);near(c.post[0][6]+c.post[0][7],5*w+6);
 near(c.post.at(-1)[6]+c.post.at(-1)[7],4*w+6);
 const tip=c.entry.loop.at(-1).rows.at(-1);near(tip[6],w/2);near(tip[7],w/2+3);
 assert.ok(c.receipt.taper.minRadius>75);
});

test('source paths preserve all prior directed routes and the right-lane entry; no backward path to upstream exit',()=>{
 const nodes=new Map(),edges=new Map(),ids=new Set();
 for(const g of c.allGuides){
   assert.ok(!ids.has(g.id));ids.add(g.id);near(g.width,w);
   for(const [k,v] of [[g.from,g.points[0].point],[g.to,g.points.at(-1).point]]){
     if(nodes.has(k))close(nodes.get(k),v);else nodes.set(k,v);
   }
   if(!edges.has(g.from))edges.set(g.from,[]);edges.get(g.from).push(g.to);
   for(let i=1;i<g.points.length;i++)assert.ok(g.points[i].station>g.points[i-1].station);
 }
 const reach=start=>{const seen=new Set([start]),q=[start];while(q.length)for(const n of edges.get(q.shift())??[])if(!seen.has(n)){seen.add(n);q.push(n)}return seen};
 const through=bank.pairs[1].retainedGuides.map(g=>g.to),exit=parent.exit.retainedGuides[0].to;
 for(const t of parent.incoming)for(const g of t.coreGuides){
   const seen=reach(g.from);for(const v of [...through,exit])assert.ok(seen.has(v));
 }
 const start=c.entry.retainedGuide.from,seen=reach(start);
 assert.ok(seen.has(through[3]));assert.ok(!seen.has(exit));
 assert.ok(!reach(through[3]).has(start));
 assert.equal(c.taper.kind,'entry-taper');near(c.taper.points[0].offset-c.taper.points.at(-1).offset,w);
});

test('owned packed road levels support loop and merge guides; elevated crossing gaps and tiny receiving sliver stay visible',()=>{
 assert.equal(c.receipt.contact.missing,0);assert.ok(c.receipt.contact.probes>4800);
 assert.ok(c.receipt.contact.maxHeightError<.01);
 assert.equal(c.receipt.triangles,c.parts.reduce((n,p)=>n+validateTerrain(p.pavement.object.terrain),0));
 for(const s of c.parts){
   assert.equal(s.pavement.object.solid,true);assert.equal(s.pavement.object.terrain.traffic,'one-way');
   assert.ok(s.pavement.maxPlanError<=.035&&s.pavement.maxSurfaceError<=.01);
 }
 for(const screen of [c.raw,c.fitted]){
   for(const d of screen.dry){assert.equal(d.waterArea,0);assert.deepEqual(d.crestTrailAreas,[0,0]);}
   assert.deepEqual(screen.coreHits,[]);
   assert.ok(screen.protectedHits.every(x=>x.conflictArea<.001&&x.minGap>=5.95));
   const residual=screen.seams.filter(h=>h.conflictArea>0);
   assert.equal(residual.length,1);assert.ok(residual[0].conflictArea<.001);
   assert.ok(screen.seams.some(h=>h.minGap>=6&&h.minGap<6.1));
   assert.ok(screen.seams.filter(h=>h.conflictArea===0).every(h=>h.minGap>=5.95));
 }
 assert.deepEqual(c.missingMovements.map(m=>m.roadId),['ramp-i805-sr54-4']);
 for(const g of c.exteriorEdges){
   const s=c.parts.find(p=>p.id===g.part);
   for(const [i,r] of s.pavement.rows.entries())close(g.points[i],p(r,g.side<0?-r[6]:r[7]));
 }
});

test('loop no-fill reservation is deferred to layered terrain ownership; do not erase lower supported road',()=>{
 assert.equal(c.deferredOpenSpans.length,4);
 assert.ok(!c.fill.strips.some(s=>s.roadId.includes('right-loop')));
 assert.ok(!c.fill.openSpans.some(s=>s.roadId===c.entry.id));assert.equal(c.fill.abutments.length,0);
 const lower=c.parts.find(p=>p.id==='swr-east-carriageway-aux-approach'),upper=landSurvey(c.entry.loop.map(p=>p.pavement.object));
 const row=lower.rows.find(r=>(upper(r[0],r[2])??-Infinity)-r[1]>6);
 assert.ok(row,'expected stacked crossing over supported auxiliary approach');
 const x=[row[0]-1,row[0],row[0]+1],z=[row[2]-1,row[2],row[2]+1],base=Array(9).fill(.75);
 const h=applyRoadEarthworkGrid({x,z,base},c.parts,c.fill);
 assert.ok(h[4]>.75+1&&h[4]<=row[1]-.1,'upper open reservation must not restore lower supported road to base');
});
