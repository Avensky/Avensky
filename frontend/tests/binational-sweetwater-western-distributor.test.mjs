import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptSouthBayRoads} from '../src/worldBuilder/generation/southBayCorridors.ts';
import {buildSweetwaterReferencePlan} from '../src/worldBuilder/generation/sweetwaterReferencePlan.mjs';
import {buildSweetwaterWesternDistributor} from '../src/worldBuilder/generation/sweetwaterWesternDistributor.mjs';
const native=adaptSouthBayRoads().roads,plan=buildSweetwaterReferencePlan(),original=JSON.stringify(native),ref=JSON.stringify(plan);
const c=buildSweetwaterWesternDistributor(native,plan),w=3.65;
test('held western common carrier accepts a fifth full-width lane downstream of the unchanged I-805 exit, splitting three plus two without changing central reference cuts',()=>{
 assert.equal(c.activation,false);assert.equal(JSON.stringify(native),original);assert.equal(JSON.stringify(plan),ref);
 assert.deepEqual(c.replaces.native,[{id:'ramp-i805-sr54-4',afterRow:27},{id:'sr54-west-6',afterRow:5}]);
 assert.deepEqual(c.replaces.retainedCoreCuts,[{id:'ramp-i5-sr54-4',row:272},{id:'ramp-i5-sr54-3',row:284}]);
 assert.equal(c.replaces.previousHeldTails.length,2);
 assert.ok(c.geometryClear&&c.graphComplete&&c.contactClear);assert.deepEqual(c.missingMovements,[]);
 assert.ok(Object.values(c.actualEdges).every(x=>x<1e-8));
 const [a,b,f,h,n]=c.parts;
 assert.ok(a.rows.every(q=>q[6]>=2*w&&q[7]>=2*w-1e-8));
 assert.ok(b.rows.every(q=>Math.abs(q[6]-10.3)<1e-8&&Math.abs(q[7]-13.95)<1e-8));
 assert.ok(f.rows.every(q=>q[6]>=w/2-1e-8&&q[7]>=w/2-1e-8));
 assert.equal(h.rows[0][7],2*w);assert.equal(n.rows[0][6],w);
 assert.ok(c.parts.every(p=>!p.fillAllowed&&p.pavement.object.solid&&p.pavement.maxPlanError<=.035&&p.pavement.maxSurfaceError<=.01));
 assert.equal(c.receipt.triangles,380);
});
test('raw and actual compacted pavement clear the protected exit loop, upstream retained roads, prior held parts, rail, water and both low trails',()=>{
 for(const result of [c.raw,c.fitted])for(const p of result){
   assert.equal(p.water,0);assert.equal(p.rail.area,0);assert.ok(p.trails.every(t=>t.area===0));
   assert.deepEqual(p.composed,[]);assert.deepEqual(p.mutual,[]);assert.deepEqual(p.northAdapters,[]);
   assert.ok(p.native.every(t=>t.conflictArea===0&&t.minGap>12.6));
   if(p.part.endsWith('-entry'))assert.ok(p.native.some(t=>t.road==='street-22'&&t.area>116));
 }
 assert.equal(c.receipt.rawConflict,0);assert.equal(c.receipt.packedConflict,0);
});
test('all four upstream lanes and retained NB entry can reach the existing exit and both terminal directions; SB feeder joins after exit and reaches both termini',()=>{
 assert.equal(c.routes.length,6);
 for(const r of c.routes){assert.ok(r.north&&r.south);assert.equal(r.exit,!r.start.startsWith('ramp-i805-sr54-4'));}
 assert.deepEqual(c.forkChoices.map(f=>f.south),[true,true,true,false,false]);
 assert.deepEqual(c.forkChoices.map(f=>f.north),[false,false,false,true,true]);
 assert.equal(c.signage.retainedPublicExit.direction,'S');assert.equal(c.signage.retainedPublicExit.exitOnly,false);
 assert.deepEqual(c.signage.retainedPublicExit.lanes.map(l=>l.exit),[false,false,false,true]);
 assert.equal(c.signage.fork.exitOnly,false);
 assert.equal(new Set(c.allGuides.map(g=>g.id)).size,c.allGuides.length);
 assert.ok(c.receipt.nodeSeams.every(x=>x.gap<.001));
 assert.ok(c.guides.every(g=>g.width===w));
 assert.ok(c.guides.filter(g=>g.kind==='lane-change'||g.kind==='taper').every(g=>Math.abs(Math.abs(g.points[0].offset-g.points.at(-1).offset)-w)<1e-8));
});
test('source contact and adjacent transition screens are measured, not a claim of native playability',()=>{
 assert.ok(c.receipt.fits.every(f=>f.minRadius>=45&&f.maxGrade<=.08));
 assert.ok(c.receipt.contacts.every(r=>r.missing===0&&r.maxHeightError<=.01&&r.maxGrade<=.08));
 assert.equal(c.receipt.contacts.reduce((n,r)=>n+r.probes,0),6051);
 const weave=c.receipt.contacts.filter(g=>['swr-west-carrier-44-4-3','swr-west-carrier-77-3-2'].includes(g.id));
 assert.equal(weave.length,2);assert.ok(weave.every(g=>g.minRadius>41&&g.minRadius<45));
 assert.ok(c.receipt.contacts.find(g=>g.id==='swr-west-high-drop').minRadius>50);
 assert.ok(c.exteriorEdges.every(e=>e.points.length===c.parts.find(p=>p.id===e.part).pavement.rows.length));
 assert.ok(c.pending.some(s=>s.includes('native replay')));
});
