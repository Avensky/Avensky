import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptSouthBayRoads} from '../src/worldBuilder/generation/southBayCorridors.ts';
import {buildSweetwaterReferencePlan,projectSweetwaterReferencePlan} from '../src/worldBuilder/generation/sweetwaterReferencePlan.mjs';
import {buildSweetwaterHighReturn} from '../src/worldBuilder/generation/sweetwaterHighReturn.mjs';
import {ribbonPort} from '../src/worldBuilder/generation/sweetwaterRegionalPorts.mjs';
import {validateTerrain} from '../src/worldBuilder/document/terrainGrid.ts';

const native=adaptSouthBayRoads().roads,plan=buildSweetwaterReferencePlan(),before=JSON.stringify(native),beforePlan=JSON.stringify(plan);
const c=buildSweetwaterHighReturn(native,plan),w=3.65,h=w/2,sb=c.direct.sb;
const near=(a,b,e=1e-8)=>assert.ok(Math.abs(a-b)<=e,`${a} != ${b}`);
const close=(a,b,e=1e-8)=>near(Math.hypot(...a.map((v,i)=>v-b[i])),0,e);
const at=(r,d=0)=>[r[0]+d*r[3],r[1],r[2]+d*r[4]];
const road=id=>native.find(r=>r.id===id);

test('high return starts after both low trails on the original high span and keeps all four SB plan lane centers and real regional ports',()=>{
 assert.equal(c.activation,false);
 assert.equal(JSON.stringify(native),before);assert.equal(JSON.stringify(plan),beforePlan);
 const high=projectSweetwaterReferencePlan(plan).find(r=>r.id==='ramp-i5-sr54-4');
 assert.deepEqual(c.high,high);
 assert.equal(c.highCut,563);
 assert.ok(c.highCut<sb.highBridgeEnd&&c.west.localCut<c.highCut);
 assert.deepEqual(c.prefix.rows,high.rows.slice(c.west.localCut,c.highCut+1));
 assert.deepEqual(c.source,ribbonPort(high,c.highCut));
 assert.equal(c.prefix.spans.at(-1).kind,'bridge');near(c.prefix.spans.at(-1).to,c.source.station);
 assert.deepEqual(c.upper.rows[0].slice(0,3),high.rows[c.highCut].slice(0,3));
 assert.deepEqual(c.approach.rows[0].slice(0,3),sb.start.point);
 assert.deepEqual(c.recovery.rows.at(-1).slice(0,3),ribbonPort(road('i5-south-4'),sb.mainCut).point);
 assert.deepEqual(c.hRamp.rows.at(-1).slice(0,3),ribbonPort(road('ramp-h-i5-off-s'),sb.hCut).point);
 const old=[...sb.approach.rows,...sb.through.rows.slice(1)];
 for(const r of c.datum.rows){
   const o=old.find(q=>Math.abs(q[5]-r[5])<1e-8);
   assert.ok(o);assert.deepEqual([r[0],...r.slice(2,6)],[o[0],...o.slice(2,6)]);
 }
 assert.ok(Object.values(c.seams).every(v=>v<1e-8));
 for(const f of c.receipt.fits)assert.ok(f.maxGrade<=.08&&f.minRadius>45&&f.minForward>.05);
 assert.ok(c.receipt.fits.slice(0,2).every(f=>f.minRadius>85));
});

test('one full-width six-lane carrier joins both two-lane return guides, then peels one H lane and eases the other into the native four-lane datum',()=>{
 const a=c.approach.rows.at(-1),b=c.carrier.rows[0],r=c.returnRamp.rows.at(-1);
 near(a[7],2*w);near(r[6],w);near(r[7],w+3);near(b[7],4*w+3);
 close(r.slice(0,3),at(b,3*w));
 assert.ok(c.carrier.rows.every(r=>Math.abs(r[7]-(4*w+3))<1e-8));
 near(c.recovery.rows[0][7],3*w);near(c.hRamp.rows[0][6],h);near(c.hRamp.rows[0][7],h+3);
 near(c.recovery.rows.at(-1)[7],sb.target.right);
 close(c.hRamp.rows[0].slice(0,3),at(c.carrier.rows.at(-1),3.5*w));
 assert.ok(c.receipt.weaveLength>=65&&c.receipt.recoveryLength>=65);
 for(const g of c.guides){
   near(g.width,w);
   if(g.kind==='lane-change'||g.kind==='taper')assert.ok(Math.abs(g.points[0].offset-g.points.at(-1).offset)<=w+1e-8,g.id);
 }
 assert.deepEqual(c.exitDecision.branchLanes,[5]);assert.deepEqual(c.exitDecision.throughLanes,[0,1,2,3,4]);
 assert.equal(c.exitDecision.exitOnly,true);
 assert.equal(c.guides.find(g=>g.id==='swr-return-recovery-taper').kind,'taper');
 for(const e of c.exteriorEdges){const p=c.parts.find(p=>p.id===e.part);e.points.forEach((q,i)=>close(q,at(p.pavement.rows[i],e.side<0?-p.pavement.rows[i][6]:p.pavement.rows[i][7])));}
});

test('real western SR-54 approach and northern I-5 incoming lanes link through the return/merge, H and southern native windows without opposing links',()=>{
 const edges=new Map(),nodes=new Map(),ids=new Set();
 const oldMouth=new Map(c.direct.nodeSeams.map(s=>[s.id,s.maxGap]));
 for(const g of c.allGuides){
   assert.ok(!ids.has(g.id),g.id);ids.add(g.id);
   for(const [n,p] of [[g.from,g.points[0].point],[g.to,g.points.at(-1).point]]){
     if(nodes.has(n))close(nodes.get(n),p,Math.max(1e-8,(oldMouth.get(n)??0)+1e-9));else nodes.set(n,p);
   }
   if(!edges.has(g.from))edges.set(g.from,[]);edges.get(g.from).push(g.to);
 }
 const reach=start=>{const seen=new Set([start]),q=[start];while(q.length)for(const n of edges.get(q.shift())??[])if(!seen.has(n)){seen.add(n);q.push(n);}return seen;};
 const north=Array.from({length:4},(_,i)=>c.direct.north.south.receipt.nativeRoadId+':'+i),west=c.west.guides.map(g=>g.from);
 for(const start of [...north,...west]){
   const seen=reach(start);
   for(let j=0;j<4;j++)assert.ok(seen.has('i5-south-4:lane-'+j+'@'+sb.retainedMainEnd),start+' I-5 '+j);
   assert.ok(seen.has('ramp-h-i5-off-s:lane-0@'+sb.hEnd),start+' H');
   assert.ok(![...seen].some(n=>n.startsWith('i5-north-core:')),start+' false opposing link');
   if(north.includes(start))for(let j=0;j<2;j++)assert.ok(seen.has('ramp-e-street-signal:lane-'+j+'@'+c.direct.signalEnd),start+' E '+j);
   else assert.ok(![...seen].some(n=>n.startsWith('ramp-e-street-signal:')),'do not manufacture pending high E exit');
 }
});

test('raw and compacted full-width envelopes have no insufficient clearance, same-grade overlap, or water, trail or rail conflict; high tail stays open',()=>{
 for(const s of [c.raw,c.fitted]){
   assert.ok(s.protectedHits.length>=4&&s.protectedHits.every(x=>x.conflictArea===0&&x.minGap>8.9));
   assert.ok(s.candidateHits.length>=2&&s.candidateHits.every(x=>x.conflictArea===0&&x.minGap>8.5));
   assert.deepEqual(s.partHits,[]);assert.deepEqual(s.railHits,[]);
   assert.ok(s.corridors.every(x=>!x.fillAllowed&&x.waterArea===0&&x.trails.every(t=>t.conflictArea===0)));
   assert.ok(s.pendingHits.some(x=>x.road==='ramp-sr54-e-street'&&x.conflictArea>0));
   assert.ok(s.pendingHits.reduce((n,x)=>n+x.conflictArea,0)>2000,'installed downstream braid is not removed');
 }
 assert.ok([c.upper,c.returnRamp].every(p=>p.structure==='bridge-reservation'&&!p.fillAllowed));
 assert.equal(c.activation,false);assert.ok(c.pending.some(s=>s.includes('High flyover E Street exit')));
 assert.deepEqual(c.missingMovements.map(x=>x.roadId),['ramp-i805-sr54-4']);
});

test('packed candidate pavement supports full-width guide contact, including both converging shoulders and all adjacent transitions',()=>{
 const r=c.receipt;
 assert.equal(r.triangles,c.parts.reduce((n,p)=>n+validateTerrain(p.pavement.object.terrain),0));
 assert.ok(r.triangles<450);
 assert.ok(r.contacts.reduce((n,x)=>n+x.probes,0)>15000);
 for(const x of r.contacts){
   assert.equal(x.missing,0,x.id);assert.ok(x.maxHeightError<.01,x.id);
   assert.ok(x.maxGrade<=.08,x.id);assert.ok(x.minRadius===null||x.minRadius>45,x.id);
 }
 for(const p of c.parts){
   assert.equal(p.pavement.object.solid,true);assert.equal(p.pavement.object.terrain.traffic,'one-way');
   assert.ok(p.pavement.maxPlanError<=.035&&p.pavement.maxSurfaceError<=.01);
 }
});
