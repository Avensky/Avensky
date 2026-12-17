import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptSouthBayRoads} from '../src/worldBuilder/generation/southBayCorridors.ts';
import {buildSweetwaterReferencePlan,projectSweetwaterReferencePlan} from '../src/worldBuilder/generation/sweetwaterReferencePlan.mjs';
import {buildSweetwaterHighEStreetBraid} from '../src/worldBuilder/generation/sweetwaterHighEStreetBraid.mjs';
import {validateTerrain} from '../src/worldBuilder/document/terrainGrid.ts';

const native=adaptSouthBayRoads().roads,plan=buildSweetwaterReferencePlan(),before=JSON.stringify(native),beforePlan=JSON.stringify(plan);
const c=buildSweetwaterHighEStreetBraid(native,plan),w=3.65,h=w/2,sb=c.high.direct.sb;
const near=(a,b,e=1e-8)=>assert.ok(Math.abs(a-b)<=e,`${a} != ${b}`);
const close=(a,b,e=1e-8)=>near(Math.hypot(...a.map((v,i)=>v-b[i])),0,e);
const at=(r,d=0)=>[r[0]+d*r[3],r[1],r[2]+d*r[4]];
const signal=native.find(r=>r.id==='ramp-e-street-signal');

test('retain the high central source rows and actual regional signal port; widen only the outer auxiliary after the central crossing',()=>{
 assert.equal(c.activation,false);assert.equal(JSON.stringify(native),before);assert.equal(JSON.stringify(plan),beforePlan);
 const high=projectSweetwaterReferencePlan(plan).find(r=>r.id==='ramp-i5-sr54-4');
 assert.equal(c.openIndex,503);assert.equal(c.fi,608);assert.equal(c.di,404);assert.equal(c.signalCut,8);
 assert.deepEqual(c.prior.rows,high.rows.slice(c.high.west.localCut,c.openIndex+1));
 assert.deepEqual(c.highRows.slice(0,c.high.highCut+1),high.rows.slice(0,c.high.highCut+1));
 assert.equal(c.prior.spans.at(-1).kind,'bridge');near(c.prior.spans.at(-1).to,c.open);
 for(const r of c.highRows.slice(c.openIndex,c.fi+1)){
   const a=c.highApproachRows.find(p=>Math.abs(p[5]-r[5])<1e-9);assert.ok(a);
   assert.deepEqual(a.slice(0,7),r.slice(0,7));
 }
 c.highThroughRows.forEach((r,i)=>assert.deepEqual(r.slice(0,7),c.highRows[c.fi+i].slice(0,7)));
 const last=c.receiver.rows.at(-1);
 assert.deepEqual(last.slice(0,5),signal.rows[c.signalCut].slice(0,5));
 assert.deepEqual(last.slice(6),signal.rows[c.signalCut].slice(6));
 assert.deepEqual(c.retainedSignalRows,signal.rows.slice(c.signalCut,c.direct.signalEnd+1));
 for(const r of c.directApproach.rows.concat(c.receiver.rows)){
   const d=c.directRows.find(p=>Math.abs(p[5]-r[5])<1e-9);assert.ok(d);
   assert.deepEqual(r.slice(0,7),d.slice(0,7));
 }
 assert.ok(Object.values(c.seams).every(v=>v<1e-8));
 assert.ok(c.receipt.fits.every(f=>f.minRadius>50&&f.maxGrade<=.08&&f.minForward>.05));
});

test('the one-lane high fork and three-to-two signal merge share exact edges without scaling the through travel lanes',()=>{
 const ar=c.highApproach.rows.at(-1),tr=c.highThrough.rows[0],e=c.outer.rows[0];
 near(ar[7],2*w+3);near(tr[7],w);near(e[6],h);near(e[7],h+3);
 close(e.slice(0,3),at(ar,1.5*w));
 const d=c.directApproach.rows.at(-1),r=c.receiver.rows[0],cross=c.crossing.rows.at(-1);
 near(d[7],w);near(r[7],2*w+3);near(cross[6],h);near(cross[7],h+3);
 close(cross.slice(0,3),at(r,1.5*w));
 assert.ok(c.receipt.openingLength>=65&&c.receipt.weaveLength>=25&&c.receipt.taperLength>=32);
 assert.ok(c.highApproach.rows.filter(r=>r[5]>=c.full-1e-8).every(r=>r[7]>=2*w+3-1e-8));
 for(const g of c.guides){
   near(g.width,w);
   if(g.kind==='lane-change'||g.kind==='taper')assert.ok(Math.abs(g.points[0].offset-g.points.at(-1).offset)<=w+1e-8,g.id);
 }
 assert.deepEqual(c.exitDecision.branchLanes,[2]);assert.deepEqual(c.exitDecision.throughLanes,[0,1]);assert.equal(c.exitDecision.exitOnly,true);
 assert.equal(c.guides.find(g=>g.id==='swr-e-braid-taper').kind,'taper');
 for(const edge of c.exteriorEdges){const p=c.parts.find(p=>p.id===edge.part);edge.points.forEach((q,i)=>close(q,at(p.pavement.rows[i],edge.side<0?-p.pavement.rows[i][6]:p.pavement.rows[i][7])));}
});

test('both real western high lanes and all northern I-5 lanes can reach both E signal lanes, H exit and all southern through ports in the composed directed graph',()=>{
 const edges=new Map(),nodes=new Map(),ids=new Set(),oldMouth=new Map(c.direct.nodeSeams.map(s=>[s.id,s.maxGap]));
 for(const g of c.allGuides){
   assert.ok(!ids.has(g.id),g.id);ids.add(g.id);
   for(const [n,p] of [[g.from,g.points[0].point],[g.to,g.points.at(-1).point]]){
     if(nodes.has(n))close(nodes.get(n),p,Math.max(1e-8,(oldMouth.get(n)??0)+1e-9));else nodes.set(n,p);
   }
   if(!edges.has(g.from))edges.set(g.from,[]);edges.get(g.from).push(g.to);
 }
 const reach=start=>{const seen=new Set([start]),q=[start];while(q.length)for(const n of edges.get(q.shift())??[])if(!seen.has(n)){seen.add(n);q.push(n);}return seen;};
 const north=Array.from({length:4},(_,i)=>c.direct.north.south.receipt.nativeRoadId+':'+i),west=c.high.west.guides.map(g=>g.from);
 for(const start of [...north,...west]){
   const seen=reach(start);
   for(let j=0;j<4;j++)assert.ok(seen.has('i5-south-4:lane-'+j+'@'+sb.retainedMainEnd),start+' I-5 '+j);
   assert.ok(seen.has('ramp-h-i5-off-s:lane-0@'+sb.hEnd),start+' H');
   for(let j=0;j<2;j++)assert.ok(seen.has('ramp-e-street-signal:lane-'+j+'@'+c.direct.signalEnd),start+' E '+j);
   assert.ok(![...seen].some(n=>n.startsWith('i5-north-core:')),start+' false opposing link');
 }
 assert.equal(c.allGuides.filter(g=>g.to==='swr-e-braid-merge:lane-2').length,1);
 assert.ok(c.retainedParts.every(p=>p!==c.high.upper&&p!==c.direct.direct[1]));
});

test('raw and compacted full paved envelopes preserve the high-over-return braid, dry crossings and both low trails without fill',()=>{
 for(const s of [c.raw,c.fitted]){
   assert.deepEqual(s.protectedHits,[]);assert.deepEqual(s.railHits,[]);
   assert.ok(s.candidateHits.every(r=>r.conflictArea===0&&r.minGap>6.6));
   assert.ok(s.partHits.every(r=>r.conflictArea===0&&r.minGap>6.4));
   const cross=s.candidateHits.find(r=>r.part===c.crossing.id&&r.road===c.high.returnRamp.id);
   assert.ok(cross.area>350&&cross.minGap>6.6);
   const second=s.partHits.find(r=>r.part===c.highThrough.id&&r.road===c.crossing.id);
   assert.ok(second.area>5&&second.minGap>6.4);
   assert.ok(s.corridors.every(r=>!r.fillAllowed&&r.trails.every(t=>t.conflictArea===0)));
   assert.ok(s.corridors.find(r=>r.part===c.highApproach.id).waterArea>400);
   assert.ok(s.corridors.filter(r=>r.part!==c.highApproach.id).every(r=>r.waterArea===0));
   assert.ok(s.legacyHits.reduce((n,r)=>n+r.conflictArea,0)>2500,'installed legacy braid has not been removed');
 }
 assert.ok(c.parts.every(p=>p.structure==='bridge-reservation'&&!p.fillAllowed));assert.equal(c.activation,false);
 assert.deepEqual(c.missingMovements.map(x=>x.roadId),['ramp-i805-sr54-4']);
});

test('packed owned pavement supports full-width guide probes and adjacent transitions; retained slow signal turn is not an elevated freeway curve',()=>{
 const r=c.receipt;
 assert.equal(r.triangles,c.parts.reduce((n,p)=>n+validateTerrain(p.pavement.object.terrain),0));assert.ok(r.triangles<575);
 assert.ok(r.contacts.reduce((n,x)=>n+x.probes,0)>9500);
 for(const x of r.contacts){
   assert.equal(x.missing,0,x.id);assert.ok(x.maxHeightError<.01,x.id);assert.ok(x.maxGrade<=.08,x.id);
   if(x.id.startsWith('swr-e-braid-signal-'))assert.ok(x.minRadius>24&&x.minRadius<29,x.id);
   else assert.ok(x.minRadius===null||x.minRadius>45,x.id);
 }
 for(const p of c.parts){assert.equal(p.pavement.object.solid,true);assert.equal(p.pavement.object.terrain.traffic,'one-way');assert.ok(p.pavement.maxPlanError<=.035&&p.pavement.maxSurfaceError<=.01);}
});
