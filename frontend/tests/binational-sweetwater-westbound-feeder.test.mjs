import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptSouthBayRoads} from '../src/worldBuilder/generation/southBayCorridors.ts';
import {buildSweetwaterReferencePlan} from '../src/worldBuilder/generation/sweetwaterReferencePlan.mjs';
import {buildSweetwaterWestboundFeeder} from '../src/worldBuilder/generation/sweetwaterWestboundFeeder.mjs';
const native=adaptSouthBayRoads().roads,plan=buildSweetwaterReferencePlan(),original=JSON.stringify(native),ref=JSON.stringify(plan);
const c=buildSweetwaterWestboundFeeder(native,plan);
test('derive the actual SOUTHBOUND I-805 entry and neighboring SOUTHBOUND exit from stable native nodes; never activate an unresolved trial',()=>{
 assert.equal(c.activation,false);assert.equal(c.accepted,false);
 assert.equal(JSON.stringify(native),original);assert.equal(JSON.stringify(plan),ref);
 assert.equal(c.direction.entryDirection,'S');assert.equal(c.direction.exitDirection,'S');
 assert.equal(c.direction.entryFrom,native.find(r=>r.id==='i805-south-2').to);
 assert.equal(c.direction.entryFrom,native.find(r=>r.id==='i805-south-3').from);
 assert.ok(c.direction.retainedNorthEntry.startsWith('i805:reverse:'));
 assert.deepEqual(c.missingMovements.map(x=>x.roadId),['ramp-i805-sr54-4']);
 assert.ok(c.allGuides.every(g=>!g.id.startsWith('swr-west-feeder-trial')&&!g.to.startsWith('trial:')));
 assert.equal(c.signage.exit.preserveExisting,true);
});
test('exact packed feeder trial reserves open space; guide widths, grade, curvature and seam contacts remain physical',()=>{
 assert.equal(c.parts.length,2);assert.ok(c.parts.every(p=>!p.fillAllowed&&p.structure==='bridge-reservation'&&p.pavement.object.solid));
 assert.ok(Object.values(c.seams).every(x=>x<1e-8));
 assert.ok(c.parts.every(p=>p.pavement.maxPlanError<=.035&&p.pavement.maxSurfaceError<=.01&&p.rows.every(r=>r[6]>=1.825-1e-8&&r[7]>=1.825)));
 assert.ok(c.trialGuides.every(g=>g.width===3.65));
 assert.equal(c.receipt.triangles,248);
 assert.equal(c.receipt.contact.reduce((n,x)=>n+x.probes,0),858);
 assert.ok(c.receipt.contact.every(x=>x.missing===0&&x.maxHeightError<.01&&x.minRadius>53&&x.maxGrade<.08));
 assert.ok(c.receipt.fits.every(x=>x.minRadius>53&&x.maxGrade<.08&&x.minForward>.7));
});
test('the arch clears actual retained and composed road surfaces but the early receiving section and late alternative both conflict with the real exit',()=>{
 for(const s of [c.raw,c.fitted]){
   assert.equal(s.archSeam.area,0);
   for(const f of s.feeder){
     assert.deepEqual(f.composed,[]);assert.deepEqual(f.tails,[]);assert.deepEqual(f.northAdapters,[]);assert.deepEqual(f.receiving,[]);
     assert.equal(f.rail.area,0);assert.equal(f.waterArea,0);assert.ok(f.trails.every(x=>x.area===0));
     assert.ok(f.native.every(x=>x.conflictArea===0&&x.minGap>6.2));
   }
   assert.ok(s.feeder[1].native.some(x=>x.road==='ramp-i805-sr54-8'&&x.area>55&&x.minGap>6.2));
   assert.ok(s.receiverExitOverlap[1].conflictArea>199);
   assert.ok(s.receiverExitOverlap[1].conflictArea>s.existingExitOverlap.conflictArea+18,'new widened receiver adds real overlap beyond existing mouth');
   assert.ok(s.lateExitOverlap[1].conflictArea>29);
 }
 assert.ok(c.receipt.mergeToExitDistance<17&&c.receipt.mergeToForkDistance<83);
});
