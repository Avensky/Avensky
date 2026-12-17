import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptSouthBayRoads} from '../src/worldBuilder/generation/southBayCorridors.ts';
import {buildSweetwaterReferencePlan,projectSweetwaterReferencePlan} from '../src/worldBuilder/generation/sweetwaterReferencePlan.mjs';
import {buildSweetwaterDirectEStreetExit} from '../src/worldBuilder/generation/sweetwaterDirectEStreetExit.mjs';
import {ribbonPort} from '../src/worldBuilder/generation/sweetwaterRegionalPorts.mjs';
import {validateTerrain} from '../src/worldBuilder/document/terrainGrid.ts';

const native=adaptSouthBayRoads().roads,plan=buildSweetwaterReferencePlan(),before=JSON.stringify(native),beforePlan=JSON.stringify(plan);
const c=buildSweetwaterDirectEStreetExit(native,plan),w=3.65,h=w/2;
const near=(a,b,e=1e-8)=>assert.ok(Math.abs(a-b)<=e,`${a} != ${b}`);
const close=(a,b,e=1e-8)=>near(Math.hypot(...a.map((v,i)=>v-b[i])),0,e);
const at=(r,d=0)=>[r[0]+d*r[3],r[1],r[2]+d*r[4]];
const road=id=>native.find(r=>r.id===id);

test('preserve the real four-lane straight I-5 datum, river bridge boundaries and native E Street signal socket',()=>{
 assert.equal(c.activation,false);
 assert.equal(JSON.stringify(native),before);assert.equal(JSON.stringify(plan),beforePlan);
 const core=projectSweetwaterReferencePlan(plan).find(r=>r.id==='i5-south-core');
 assert.deepEqual(c.core,core);
 assert.deepEqual(c.fork,ribbonPort(core,c.forkIndex));
 assert.deepEqual(c.signal,ribbonPort(road('ramp-e-street-signal'),1));
 assert.deepEqual(c.retainedSignalRows,road('ramp-e-street-signal').rows.slice(1,c.signalEnd+1));
 assert.equal(c.bridgeStart,307);assert.equal(c.bridgeEnd,439);assert.equal(c.forkIndex,310);
 const original=core.rows.slice(0,c.sb.coreCut+1),replacement=[...c.approachRows,...c.throughRows.slice(1)];
 assert.equal(replacement.length,original.length);
 replacement.forEach((r,i)=>assert.deepEqual(r.slice(0,7),original[i].slice(0,7)));
 assert.deepEqual(c.approach[0].rows.at(-1).slice(0,6),core.rows[c.bridgeStart].slice(0,6));
 assert.deepEqual(c.through[0].rows.at(-1).slice(0,6),core.rows[c.bridgeEnd].slice(0,6));
 for(const f of c.receipt.fits)assert.ok(f.minRadius>85&&f.maxGrade<=.08&&f.minForward>.05);
});
test('two independent full-width exit auxiliaries partition one shared fork without duplicate pavement or a scaled mainline',()=>{
 near(c.approachRows[0][7],c.core.rows[0][7]);
 near(c.approachRows.at(-1)[7],4*w+3);
 near(c.throughRows[0][7],2*w);near(c.directRows[0][6],w);near(c.directRows[0][7],w+3);
 close(c.directRows[0].slice(0,3),at(c.throughRows[0],3*w));
 assert.ok(Object.values(c.seams).every(v=>v<1e-8));
 assert.equal(c.full1-c.open1,90);assert.equal(c.full2-c.open2,70);near(c.receipt.weaveLength,30);
 for(const r of c.approachRows.filter(r=>r[5]>=c.full2-1e-8))assert.ok(r[7]>=4*w-1e-8);
 for(const g of c.guides)near(g.width,w);
 // Both ramp shoulders restore their actual widths; the through core
 // is unchanged at the downstream dry cut into the previously fitted SB.
 near(c.directRows.at(-1)[6],c.signal.left);near(c.directRows.at(-1)[7],c.signal.right);
 near(c.throughRows.at(-1)[7],c.sb.start.right);
 for(const e of c.exteriorEdges){
   const p=c.parts.find(p=>p.id===e.part);
   e.points.forEach((q,i)=>close(q,at(p.pavement.rows[i],e.side<0?-p.pavement.rows[i][6]:p.pavement.rows[i][7])));
 }
});
test('each actual northern incoming through lane reaches both E Street signal lanes, all southern through lanes and H Street with directed adjacent transitions',()=>{
 const edges=new Map(),nodes=new Map(),ids=new Set();
 const oldMouth=new Map(c.nodeSeams.map(s=>[s.id,s.maxGap]));
 for(const g of c.allGuides){
   assert.ok(!ids.has(g.id),g.id);ids.add(g.id);
   for(const [n,p] of [[g.from,g.points[0].point],[g.to,g.points.at(-1).point]]){
     if(nodes.has(n))close(nodes.get(n),p,Math.max(1e-8,(oldMouth.get(n)??0)+1e-9));else nodes.set(n,p);
   }
   if(!edges.has(g.from))edges.set(g.from,[]);edges.get(g.from).push(g.to);
 }
 const reach=start=>{const visited=new Set([start]),q=[start];while(q.length)for(const n of edges.get(q.shift())??[])if(!visited.has(n)){visited.add(n);q.push(n);}return visited;};
 const starts=Array.from({length:4},(_,i)=>c.north.south.receipt.nativeRoadId+':'+i);
 for(const start of starts){
   const seen=reach(start);
   for(let j=0;j<2;j++)assert.ok(seen.has('ramp-e-street-signal:lane-'+j+'@'+c.signalEnd),start+' E '+j);
   for(let j=0;j<4;j++)assert.ok(seen.has('i5-south-4:lane-'+j+'@'+c.sb.retainedMainEnd),start+' I-5 '+j);
   assert.ok(seen.has('ramp-h-i5-off-s:lane-0@'+c.sb.hEnd),start+' H');
   assert.ok(![...seen].some(k=>k.startsWith('i5-north-core:')),start+' false opposing link');
 }
 const last=reach(starts.at(-1));
 assert.ok([...last].some(k=>k.startsWith('ramp-i5-sr54-2:lane-')&&k.endsWith('@0')));
 assert.ok([...last].some(k=>k.startsWith('sr54-east-4:lane-')),'older low flyover real row-0 alias reaches eastern through');
 assert.ok([...last].some(k=>k.startsWith('ramp-i805-sr54-6:lane-')),'older low flyover reaches I-805 exit');
 assert.ok(c.nodeSeams.every(s=>s.maxGap<.0001));
 assert.deepEqual(c.exitDecision.branchLanes,[4,5]);assert.deepEqual(c.exitDecision.throughLanes,[0,1,2,3]);assert.equal(c.exitDecision.exitOnly,true);
 for(const g of c.guides.filter(g=>g.kind==='lane-change'||g.kind==='taper'))
   assert.ok(Math.abs(g.points[0].offset-g.points.at(-1).offset)<=w+1e-8,g.id);
});
test('packed owned pavement keeps both travel-edge probes, full width and sampled grade/radius, with the existing slow signal turn explicit',()=>{
 assert.equal(c.receipt.triangles,c.parts.reduce((n,p)=>n+validateTerrain(p.pavement.object.terrain),0));
 assert.ok(c.receipt.triangles<290);
 assert.ok(c.receipt.contacts.reduce((n,r)=>n+r.probes,0)>16000);
 for(const r of c.receipt.contacts){
   assert.equal(r.missing,0,r.id);assert.ok(r.maxHeightError<.01,r.id);assert.ok(r.maxGrade<=.08,r.id);
   if(r.id.startsWith('swr-sb-e-signal-'))assert.ok(r.minRadius>24&&r.minRadius<29,r.id);
   else assert.ok(r.minRadius===null||r.minRadius>70,r.id);
 }
 for(const p of c.parts){
   assert.equal(p.pavement.object.solid,true);assert.equal(p.pavement.object.terrain.traffic,'one-way');
   assert.ok(p.pavement.maxPlanError<=.035&&p.pavement.maxSurfaceError<=.01);
 }
 for(const p of [c.approach[0],c.through[0],c.direct[0]]){
   const pinned=p.rows.filter(r=>r[5]<=p.rows[0][5]+12);
   assert.deepEqual(p.pavement.rows.slice(0,pinned.length),pinned);
 }
});
test('raw and packed direct branch clears the unchanged low/high flyovers, previous opposite sources and protected roads; river and both trails stay open',()=>{
 for(const s of [c.raw,c.fitted]){
   assert.deepEqual(s.protectedHits,[]);assert.deepEqual(s.partHits,[]);assert.deepEqual(s.railHits,[]);
   assert.ok(s.candidateHits.length>=6);
   assert.ok(s.candidateHits.every(x=>x.conflictArea===0&&x.minGap>6.3));
   const lower=s.candidateHits.find(x=>x.part===c.direct[0].id&&x.road==='ramp-i5-sr54-2');
   assert.ok(lower.area>300&&lower.minGap>6.3,'entire paved envelope clears lower flyover');
   for(const x of s.corridors){
     assert.equal(x.fillAllowed,false);
     assert.ok(x.trails.every(t=>t.conflictArea===0));
     if(x.waterArea>1)assert.ok(x.trails.every(t=>t.area>1&&t.minGap>=4-1e-6));
   }
   assert.ok(s.corridors.find(x=>x.part===c.direct[0].id).waterArea>800);
   assert.ok(s.corridors.find(x=>x.part===c.through[0].id).waterArea>1400);
   assert.ok(s.corridors.filter(x=>!x.part.includes('bridge')&&!x.part.includes('direct-river')).every(x=>x.waterArea===0));
   assert.ok(s.pendingHits.reduce((n,r)=>n+r.conflictArea,0)>7000,'old installed braid is not removed');
   assert.ok(s.pendingHits.some(x=>x.road==='ramp-sr54-e-street'&&x.conflictArea>0));
   assert.ok(s.pendingHits.some(x=>x.road==='ramp-sr54-i5-landing'&&x.conflictArea>0));
 }
 assert.ok(c.direct.every(p=>p.structure==='bridge-reservation'&&!p.fillAllowed));
 assert.equal(c.activation,false);assert.ok(c.pending.some(s=>s.includes('high flyover exit and return')));
 assert.deepEqual(c.missingMovements.map(x=>x.roadId),['ramp-i805-sr54-4']);
});
