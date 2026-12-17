import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptSouthBayRoads} from '../src/worldBuilder/generation/southBayCorridors.ts';
import {buildSweetwaterReferencePlan,projectSweetwaterReferencePlan} from '../src/worldBuilder/generation/sweetwaterReferencePlan.mjs';
import {ribbonPort} from '../src/worldBuilder/generation/sweetwaterRegionalPorts.mjs';
import {buildSweetwaterSouthernNorthbound} from '../src/worldBuilder/generation/sweetwaterSouthernNorthbound.mjs';
import {validateTerrain} from '../src/worldBuilder/document/terrainGrid.ts';

const native=adaptSouthBayRoads().roads,plan=buildSweetwaterReferencePlan(),before=JSON.stringify(native),beforePlan=JSON.stringify(plan);
const c=buildSweetwaterSouthernNorthbound(native,plan),w=3.65,h=w/2;
const road=id=>native.find(r=>r.id===id);
const near=(a,b,e=1e-8)=>assert.ok(Math.abs(a-b)<=e,`${a} != ${b}`);
const close=(a,b,e=1e-8)=>near(Math.hypot(...a.map((v,i)=>v-b[i])),0,e);
const at=(r,d=0)=>[r[0]+d*r[3],r[1],r[2]+d*r[4]];
test('native NB and H Street cuts retain real source rows and the earlier E Street outer socket, then reach the exact straight core',()=>{
 assert.equal(c.activation,false);
 assert.equal(JSON.stringify(native),before);assert.equal(JSON.stringify(plan),beforePlan);
 assert.deepEqual(c.start,ribbonPort(road('i5-north-2'),c.mainCut));
 assert.deepEqual(c.hStart,ribbonPort(road('ramp-h-i5-on-n'),c.hCut));
 assert.deepEqual(c.oldMain,road('i5-north-2').rows.slice(0,c.mainCut+1));
 assert.deepEqual(c.oldH,road('ramp-h-i5-on-n').rows.slice(0,c.hCut+1));
 assert.deepEqual(c.fork,c.pre.mainPort);
 const core=projectSweetwaterReferencePlan(plan).find(r=>r.id==='i5-north-core');
 assert.deepEqual(c.core,core);assert.deepEqual(c.target,ribbonPort(core,c.coreCut));
 close(c.out.rows.at(-1).slice(0,3),core.rows[c.coreCut].slice(0,3));
 near(c.target.station,380);assert.equal(core.structure[0].kind,'embankment');
 assert.ok(c.target.station<core.structure[0].to,'cut must precede the river bridge');
 for(const f of c.receipt.fits)assert.ok(f.minRadius>=45&&f.maxGrade<=.08&&f.minForward>.05);
 assert.ok(c.receipt.fits[0].minRadius>500&&c.receipt.fits[2].minRadius>100);
});
test('five-lane approach, H Street sixth lane and recovery use shared exact edges and uncompressed lane widths',()=>{
 assert.ok(Object.values(c.seams).every(r=>r<1e-8));
 near(c.approach.rows.at(-1)[7],3*w);
 close(c.hRamp.rows.at(-1).slice(0,3),at(c.carrier.rows[0],3.5*w));
 for(const r of c.carrier.rows)near(r[7],4*w+3);
 near(c.hRamp.rows.at(-1)[6],h);near(c.hRamp.rows.at(-1)[7],h+3);
 near(c.out.rows[0][7],3*w);near(c.out.rows.at(-1)[7],c.target.right);
 assert.ok(c.receipt.weaveLength>60&&c.drop>65);
 for(const g of c.guides)near(g.width,w);
 for(const e of c.exteriorEdges){
   const p=c.parts.find(p=>p.id===e.part);
   e.points.forEach((q,i)=>close(q,at(p.pavement.rows[i],e.side<0?-p.pavement.rows[i][6]:p.pavement.rows[i][7])));
 }
});
test('each actual incoming I-5 lane and H Street branch reaches the core cut and SR-54; directed nodes and drop permissions are coincident',()=>{
 const nodes=new Map(),edges=new Map(),ids=new Set();
 for(const g of c.allGuides){
   assert.ok(!ids.has(g.id),g.id);ids.add(g.id);
   for(const [n,p] of [[g.from,g.points[0].point],[g.to,g.points.at(-1).point]]){
     if(nodes.has(n))close(nodes.get(n),p);else nodes.set(n,p);
   }
   if(!edges.has(g.from))edges.set(g.from,[]);edges.get(g.from).push(g.to);
 }
 const reach=start=>{const visited=new Set([start]),q=[start];while(q.length)for(const n of edges.get(q.shift())??[])if(!visited.has(n)){visited.add(n);q.push(n);}return visited;};
 const starts=[...Array.from({length:4},(_,i)=>'i5-north-2:lane-'+i+'@'+c.retainedStart),'ramp-h-i5-on-n:lane-0@1'];
 for(const start of starts){
   const seen=reach(start);
   assert.ok(seen.has(c.pre.pendingNode),start);
   assert.ok([...seen].some(k=>k.startsWith('i5-north-core:lane-')&&k.endsWith('@'+c.coreCut)),start);
   assert.ok([...seen].some(k=>k.startsWith('sr54-east-4:lane-')),start);
   assert.ok([...seen].some(k=>k.startsWith('ramp-i805-sr54-6:lane-')),start);
   assert.ok(!seen.has(c.pre.retainedNB.to),'no false E Street tail connection');
 }
 assert.deepEqual(c.allGuides.slice(0,c.pre.allGuides.length),c.pre.allGuides);
 const decision=c.exitDecision;
 assert.deepEqual(decision.branchLanes,[5]);assert.deepEqual(decision.throughLanes,[0,1,2,3,4]);assert.equal(decision.exitOnly,true);
 assert.deepEqual(edges.get(c.pre.pendingNode),[c.pre.localGuides[4].to]);
 for(const g of c.guides.filter(g=>g.kind==='lane-change'||g.kind==='taper')){
   // The sample guide offsets are relative to the same cross-section.
   assert.ok(Math.abs(g.points[0].offset-g.points.at(-1).offset)<=w+1e-8,g.id);
 }
});
test('the fitted source supports its complete taper and weave envelopes and pins only the converging gore tails',()=>{
 assert.equal(c.receipt.triangles,c.parts.reduce((n,p)=>n+validateTerrain(p.pavement.object.terrain),0));
 assert.ok(c.receipt.contacts.reduce((n,r)=>n+r.probes,0)>9500);
 for(const r of c.receipt.contacts){
   assert.equal(r.missing,0,r.id);assert.ok(r.maxHeightError<.01,r.id);
   assert.ok(r.minRadius===null||r.minRadius>=45,r.id);assert.ok(r.maxGrade<=.08,r.id);
 }
 for(const p of c.parts){
   assert.equal(p.pavement.object.solid,true);assert.equal(p.pavement.object.terrain.traffic,'one-way');
   assert.ok(p.pavement.maxPlanError<=.035&&p.pavement.maxSurfaceError<=.01);
 }
 for(const p of [c.approach,c.hRamp]){
   const pinned=p.rows.filter(r=>r[5]>=p.rows.at(-1)[5]-12);
   assert.deepEqual(p.pavement.rows.slice(-pinned.length),pinned);
 }
 assert.ok(c.receipt.triangles<250,'pinning only the gore avoids a full-ribbon tight fit');
});
test('retained E Street bridge and rail/trails are protected; the opposite legacy road conflict is explicit and prevents activation',()=>{
 for(const s of [c.raw,c.fitted]){
   assert.equal(s.protectedHits.length,3);
   assert.ok(s.protectedHits.every(x=>x.road==='e-street-bridge'&&x.minGap>10.3&&x.conflictArea===0));
   assert.deepEqual(s.candidateHits,[]);assert.deepEqual(s.railHits,[]);
   assert.ok(s.partHits.length===1&&s.partHits[0].conflictArea<.001);
   for(const d of s.dry){assert.equal(d.waterArea,0);assert.deepEqual(d.trailAreas,[0,0]);}
   assert.deepEqual(s.pendingHits.map(x=>x.road).sort(),['i5-south-3','i5-south-braid']);
   assert.ok(s.pendingHits.reduce((n,x)=>n+x.conflictArea,0)>700);
 }
 assert.equal(c.activation,false);
 assert.ok(c.pending.some(s=>s.includes('opposite I-5 south')));
 assert.deepEqual(c.missingMovements.map(x=>x.roadId),['ramp-i805-sr54-4']);
});
