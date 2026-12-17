import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptSouthBayRoads} from '../src/worldBuilder/generation/southBayCorridors.ts';
import {buildSweetwaterReferencePlan,projectSweetwaterReferencePlan} from '../src/worldBuilder/generation/sweetwaterReferencePlan.mjs';
import {ribbonPort,portRibbonOverlap} from '../src/worldBuilder/generation/sweetwaterRegionalPorts.mjs';
import {buildSweetwaterSouthernSouthbound} from '../src/worldBuilder/generation/sweetwaterSouthernSouthbound.mjs';
import {auditSweetwaterDownstreamBraidSockets} from '../src/worldBuilder/generation/sweetwaterDownstreamBraidAudit.mjs';
import {validateTerrain} from '../src/worldBuilder/document/terrainGrid.ts';

const native=adaptSouthBayRoads().roads,plan=buildSweetwaterReferencePlan(),before=JSON.stringify(native),beforePlan=JSON.stringify(plan);
const c=buildSweetwaterSouthernSouthbound(native,plan),w=3.65,h=w/2;
const road=id=>native.find(r=>r.id===id);
const near=(a,b,e=1e-8)=>assert.ok(Math.abs(a-b)<=e,`${a} != ${b}`);
const close=(a,b,e=1e-8)=>near(Math.hypot(...a.map((v,i)=>v-b[i])),0,e);
const at=(r,d=0)=>[r[0]+d*r[3],r[1],r[2]+d*r[4]];
test('SB shares the dry straight-core cut with the previously fitted NB, ends at actual native I-5 and H Street rows, and modifies neither reference nor installed source',()=>{
 assert.equal(c.activation,false);assert.equal(JSON.stringify(native),before);assert.equal(JSON.stringify(plan),beforePlan);
 const core=projectSweetwaterReferencePlan(plan).find(r=>r.id==='i5-south-core');
 assert.deepEqual(c.core,core);assert.deepEqual(c.start,ribbonPort(core,c.coreCut));
 assert.deepEqual(c.target,ribbonPort(road('i5-south-4'),c.mainCut));
 assert.deepEqual(c.hTarget,ribbonPort(road('ramp-h-i5-off-s'),c.hCut));
 assert.deepEqual(c.oldMain,road('i5-south-4').rows.slice(c.mainCut));
 assert.deepEqual(c.oldH,road('ramp-h-i5-off-s').rows.slice(c.hCut));
 // Same local station (Z=140), parallel directions and 24 m center separation.
 const opposite=c.nb.core.rows[c.nb.coreCut],sb=core.rows[c.coreCut];
 close(at(sb,0),at(opposite,-24));near(sb[3],-opposite[3]);near(sb[4],-opposite[4]);
 assert.ok(c.start.station>core.structure.find(x=>x.kind==='bridge').to+60);
 for(const f of c.receipt.fits)assert.ok(f.maxGrade<=.08&&f.minRadius>=45&&f.minForward>.05);
 assert.ok(c.receipt.fits[0].minRadius>300&&c.receipt.fits[1].minRadius>70);
});
test('the auxiliary is a full fifth lane with shoulder, an exact shared fork and a separate through shoulder recovery',()=>{
 assert.ok(Object.values(c.seams).every(r=>r<1e-8));
 near(c.approach.rows.at(-1)[7],3*w+3);
 near(c.through.rows[0][7],2*w);
 close(c.hRamp.rows[0].slice(0,3),at(c.through.rows[0],2.5*w));
 near(c.hRamp.rows[0][6],h);near(c.hRamp.rows[0][7],h+3);
 near(c.through.rows.at(-1)[7],c.target.right);
 near(c.approach.rows[0][7],c.start.right);
 assert.ok(c.openEnd-c.openStart>=90&&c.receipt.weaveLength>60);
 const full=c.approach.rows.filter(r=>r[5]>=c.openEnd);
 assert.ok(full.every(r=>r[7]>=3*w-1e-8));
 for(const g of c.guides)near(g.width,w);
 for(const e of c.exteriorEdges){
   const p=c.parts.find(p=>p.id===e.part);
   e.points.forEach((q,i)=>close(q,at(p.pavement.rows[i],e.side<0?-p.pavement.rows[i][6]:p.pavement.rows[i][7])));
 }
});
test('all four actual straight-core lanes can reach each native SB continuation lane and the actual H signal port via adjacent source transitions',()=>{
 const edges=new Map(),nodes=new Map(),ids=new Set();
 for(const g of c.allGuides){
   assert.ok(!ids.has(g.id),g.id);ids.add(g.id);
   for(const [n,p] of [[g.from,g.points[0].point],[g.to,g.points.at(-1).point]]){
     if(nodes.has(n))close(nodes.get(n),p);else nodes.set(n,p);
   }
   if(!edges.has(g.from))edges.set(g.from,[]);edges.get(g.from).push(g.to);
 }
 const reach=start=>{const visited=new Set([start]),q=[start];while(q.length)for(const n of edges.get(q.shift())??[])if(!visited.has(n)){visited.add(n);q.push(n);}return visited;};
 for(let i=0;i<4;i++){
   const start='i5-south-core:lane-'+i+'@'+c.coreCut, seen=reach(start);
   for(let j=0;j<4;j++)assert.ok(seen.has('i5-south-4:lane-'+j+'@'+c.retainedMainEnd),start+' to '+j);
   assert.ok(seen.has('ramp-h-i5-off-s:lane-0@'+c.hEnd),start);
   assert.ok(![...seen].some(k=>k.startsWith('ramp-e-street-signal:')||k.startsWith('i5-north-core:')),start+' invented a pending movement');
 }
 const d=c.exitDecision;
 assert.deepEqual(d.branchLanes,[4]);assert.deepEqual(d.throughLanes,[0,1,2,3]);assert.equal(d.exitOnly,true);
 assert.deepEqual(edges.get('swr-sb-h-fork:lane-4'),['ramp-h-i5-off-s:lane-0@'+c.hCut]);
 for(const g of c.guides.filter(g=>g.kind==='lane-change'||g.kind==='taper'))
   assert.ok(Math.abs(g.points[0].offset-g.points.at(-1).offset)<=w+1e-8,g.id);
 assert.deepEqual(c.allGuides.slice(0,c.nb.allGuides.length),c.nb.allGuides);
});
test('packed source supports lane envelopes and tapers; pin only the diverging gore heads, retain the native signal-turn geometry separately',()=>{
 assert.equal(c.receipt.triangles,c.parts.reduce((n,p)=>n+validateTerrain(p.pavement.object.terrain),0));
 assert.ok(c.receipt.triangles<180);
 assert.ok(c.receipt.contacts.reduce((n,r)=>n+r.probes,0)>10000);
 for(const r of c.receipt.contacts){
   assert.equal(r.missing,0,r.id);assert.ok(r.maxHeightError<.01,r.id);assert.ok(r.maxGrade<=.08,r.id);
   if(r.id==='swr-h-sb-retained'){
     assert.ok(r.minRadius>24&&r.minRadius<25,'existing signal turn requires native replay');
   }else{
     assert.ok(r.minRadius===null||r.minRadius>=45,r.id);
   }
 }
 for(const p of c.parts){
   assert.equal(p.pavement.object.solid,true);assert.equal(p.pavement.object.terrain.traffic,'one-way');
   assert.ok(p.pavement.maxPlanError<=.035&&p.pavement.maxSurfaceError<=.01);
 }
 for(const p of [c.through,c.hRamp]){
   const pinned=p.rows.filter(r=>r[5]<=p.rows[0][5]+12);
   assert.deepEqual(p.pavement.rows.slice(0,pinned.length),pinned);
 }
});
test('the new paired SB/NB dry source has no ribbon conflict; retained upper E Street and low corridors remain protected, old braid is explicitly pending',()=>{
 for(const s of [c.raw,c.fitted]){
   assert.deepEqual(s.candidateHits,[]);assert.deepEqual(s.partHits,[]);assert.deepEqual(s.railHits,[]);
   assert.deepEqual(s.protectedHits.map(x=>x.road).sort(),['e-street-bridge','e-street-west','ramp-e-street-signal']);
   assert.ok(s.protectedHits.every(x=>x.conflictArea===0&&x.minGap>12.7));
   for(const d of s.dry){assert.equal(d.waterArea,0);assert.deepEqual(d.trailAreas,[0,0]);}
   assert.deepEqual([...new Set(s.pendingHits.filter(x=>x.conflictArea>.01).map(x=>x.road))].sort(),
     ['i5-south-3','i5-south-braid','i5-south-taper','ramp-sr54-i5-landing']);
   assert.ok(s.pendingHits.reduce((n,x)=>n+x.conflictArea,0)>2000);
 }
 for(const a of c.parts)for(const b of c.nb.parts)
   assert.equal(portRibbonOverlap(a.pavement.rows,b.pavement.rows).area,0,a.id+' / '+b.id);
 assert.ok(c.retainedHJunction.some(x=>x.road==='street-0'&&x.conflictArea>0),'retained at-grade junction still needs replay');
 assert.equal(c.activation,false);assert.ok(c.pending.some(s=>s.includes('downstream exit braid')));
 assert.deepEqual(c.missingMovements.map(x=>x.roadId),['ramp-i805-sr54-4']);
});

test('fixed high bridge endpoint and native E Street signal socket expose the real compound braid constraints without accepting false joins',()=>{
 const b=auditSweetwaterDownstreamBraidSockets(native,plan,c);
 const high=projectSweetwaterReferencePlan(plan).find(r=>r.id==='ramp-i5-sr54-4');
 assert.deepEqual(b.highStart,ribbonPort(high,c.highBridgeEnd));
 assert.deepEqual(b.signal,ribbonPort(road('ramp-e-street-signal'),1));
 assert.equal(b.activation,false);
 assert.equal(b.highReturn.length,7);
 assert.ok(b.highReturn.every(x=>!x.accepted&&x.maxGrade>.08));
 assert.ok(b.highReturn.at(-1).maxGrade>.10);
 for(const d of b.directExit){
   assert.equal(d.start.lanes,2);
   assert.ok(d.conflicts.some(x=>x.road==='i5-south-core'&&x.conflictArea>200));
 }
 assert.ok(b.directExit.some(x=>x.accepted),'centerline passes are not full-pavement clearance');
 assert.ok(b.directExit.some(x=>!x.accepted));
});
