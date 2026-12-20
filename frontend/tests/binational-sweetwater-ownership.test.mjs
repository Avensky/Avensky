import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {adaptSouthBayRoads} from '../src/worldBuilder/generation/southBayCorridors.ts';
import {buildSweetwaterReferencePlan} from '../src/worldBuilder/generation/sweetwaterReferencePlan.mjs';
import {buildSweetwaterOwnership,planSweetwaterRoadSwap,auditSweetwaterOwnership} from '../src/worldBuilder/generation/sweetwaterOwnership.mjs';
import {southBayExitGuides} from '../src/worldBuilder/scene/southBayExitGuides.ts';

const load=path=>JSON.parse(readFileSync(new URL(path,import.meta.url)));
const native=adaptSouthBayRoads().roads,ref=buildSweetwaterReferencePlan(),original=JSON.stringify(native),originalRef=JSON.stringify(ref),
 layout=load('../../avenlab-server/src/assets/blocks/binational_practice_colliders.json').authored_layout,
 saved=JSON.stringify(layout),catalog=load('../src/worldBuilder/roads/southBayRoadSections.json');
const candidate=buildSweetwaterOwnership(native,ref),swap=planSweetwaterRoadSwap(candidate,layout,catalog),
 receipt=auditSweetwaterOwnership(candidate,swap);
const dispositions=new Map(candidate.dispositions.map(d=>[d.id,d]));

test('one held top-contact composition includes final owners only and partitions all original native roads',()=>{
 assert.equal(candidate.activation,false);assert.equal(swap.activation,false);assert.equal(receipt.activation,false);
 assert.equal(JSON.stringify(native),original);assert.equal(JSON.stringify(ref),originalRef);assert.equal(JSON.stringify(layout),saved);
 assert.equal(candidate.roads.length,60);assert.equal(candidate.objects.length,76);
 assert.equal(new Set(candidate.objects.map(o=>o.id)).size,candidate.objects.length);
 assert.equal(dispositions.size,native.length);
 assert.deepEqual(Object.fromEntries(['preserve','replace','slice'].map(a=>[a,candidate.dispositions.filter(d=>d.action===a).length])),
   {preserve:118,replace:28,slice:12});
 assert.deepEqual(candidate.dispositions.filter(d=>d.action==='slice').map(d=>d.id).sort(),
   ['i5-north-2','i5-north-5','i5-south-1','i5-south-4','ramp-e-street-signal','ramp-h-i5-off-s','ramp-h-i5-on-n',
     'ramp-i805-sr54-3','ramp-i805-sr54-4','ramp-i805-sr54-6','sr54-east-4','sr54-west-6'].sort());
 assert.ok(candidate.roads.every(r=>r.spans.every(s=>!s.fillAllowed)));
 const high=candidate.roads.find(r=>r.id==='swr-e-braid-retained-high-prefix');
 assert.deepEqual(high.spans.map(s=>s.kind),['embankment','bridge']);
 assert.ok(Math.abs(high.spans[0].to-287.01245771728696)<1e-9);
 assert.equal(candidate.roads.filter(r=>r.roadId==='ramp-i5-sr54-1-after-e-merge'&&r.spans.some(s=>s.kind==='bridge')).length,1);
 assert.deepEqual(receipt.candidateSurfaces.rail.openFillAllowed,false);
 assert.equal(receipt.candidateSurfaces.river.trails.length,2);
});

test('road-only transaction never deletes unrelated objects or whole sections within the protected slices',()=>{
 const removed=new Set(swap.removed),retained=new Set(swap.retained.map(o=>o.id));
 for(const [id,s] of Object.entries(catalog.sections)){
   const d=dispositions.get(s.roadId);
   if(!d||d.action==='preserve')assert.ok(retained.has(id)&&!removed.has(id),id);
   if(d?.action==='replace')assert.ok(removed.has(id)&&!retained.has(id),id);
   if(d?.action==='slice'){
     const [,a,b]=id.match(/-(\d+)-(\d+)$/).map(Number);
     if(a>=d.first&&b<=d.last)assert.ok(retained.has(id),id);
     else assert.ok(removed.has(id),id);
   }
 }
 assert.equal(swap.cuts.length,12);assert.ok(swap.mismatches.every(d=>dispositions.get(d.roadId).action==='replace'));
 assert.ok(swap.legacyReview.every(o=>o.action==='review-cut-or-preserve'&&!removed.has(o.id)));
 assert.ok(swap.legacyReview.some(o=>o.group==='rail')&&swap.legacyReview.some(o=>o.group==='bike')&&swap.legacyReview.some(o=>o.group==='waterway'));
 assert.ok(!removed.has('south-bay-river-retired-bridge')&&!swap.legacyReview.some(o=>o.id==='south-bay-river-retired-bridge'));
 assert.equal(receipt.swap.budget.addedRoadObjects,72);assert.equal(receipt.swap.budget.removedRoadObjects,54);
 assert.ok(receipt.swap.budget.roadOnlyShapes<=32790);
 assert.ok(receipt.pending.some(p=>p.includes('shape/byte budget')));
});

test('all final per-lane guides carry source normals and bind at source knots to actual appropriate-level deck triangles',()=>{
 assert.equal(receipt.contact.guides,614);assert.equal(receipt.contact.samples,100224);
 assert.ok(candidate.guides.every(g=>g.width===3.65&&g.points.every(p=>Math.abs(Math.hypot(...p.normal)-1)<1e-6)));
 assert.equal(receipt.contact.missing,0);assert.equal(receipt.contact.offLevel,0);assert.ok(receipt.contact.maxError<=.01);
 const owners=new Set(swap.roadObjects.map(o=>o.id));
 for(const [i,g] of receipt.contact.owners.entries()){
   assert.ok(g.spans.every(s=>owners.has(s.owner)));
   assert.equal(g.spans[0].first,0);assert.equal(g.spans.at(-1).last,candidate.guides[i].points.length-1);
   assert.ok(g.spans.every((s,j)=>j===0||s.first===g.spans[j-1].last+1));
 }
 // Mid-segment interpolation is a distinct gate: do not mask the currently
 // unresolved native loop deviations by reporting only successful knots.
 assert.equal(receipt.contact.midpoints.samples,98382);
 assert.equal(receipt.contact.midpoints.missing,0);
 assert.ok(receipt.contact.midpoints.offLevel<=65&&receipt.contact.midpoints.maxError<=.102);
 assert.ok(receipt.contact.midpointFailures.length<=7);
 assert.ok(receipt.contact.belowRadius.length<=39);
});

test('whole-composition screen keeps open rail/trail corridors and exposes actual signal and small seam overlaps',()=>{
 for(const result of [receipt.geometry.raw,receipt.geometry.packed]){
   assert.ok(result.conflicts.every(h=>h.a==='swr-e-street-shared-approach'||h.conflictArea<.001));
   assert.ok(result.conflicts.some(h=>h.a==='swr-e-street-shared-approach'&&h.b.includes('e-street-bridge')));
 }
 for(const result of Object.values(receipt.geometry.environment))for(const p of result){
   assert.ok(p.rail.conflictArea<1e-8&&p.trails.every(t=>t.conflictArea<1e-8),p.id);
   if(p.water>1e-8)assert.ok(candidate.roads.find(r=>r.id===p.id).spans.every(s=>!s.fillAllowed));
 }
 assert.ok(receipt.geometry.existingSignal.raw.length>0);
});

test('the final west graph supersedes the old terminal fork; missing public signs remain in the real planner inventory',()=>{
 assert.deepEqual(receipt.graph.missingMovements,[]);
 assert.ok(!('parent' in receipt.graph)); // No stale pre-distributor 2+2 fork.
 assert.deepEqual(receipt.graph.west.fork.lanes.map(l=>l.north),[false,false,false,true,true]);
 assert.deepEqual(receipt.graph.west.retainedPublicExit.lanes.map(l=>l.exit),[false,false,false,true]);
 assert.equal(receipt.graph.west.retainedPublicExit.exitOnly,false);
 assert.equal(receipt.graph.eStreetNorthMerge.separateExit,false);
 const exit=receipt.graph.west.retainedPublicExit.roadId;
 assert.ok(southBayExitGuides.otherRegionalForks.some(f=>f.edge==='sr54-west-5'&&f.targets.includes(exit))||
   southBayExitGuides.movements.some(m=>m.from==='sr54-west-5'&&m.to===exit));
 assert.ok(receipt.pending.some(p=>p.includes('signed navigation/exit-guide')));
 assert.ok(receipt.pending.some(p=>p.includes('native replay')));
});
