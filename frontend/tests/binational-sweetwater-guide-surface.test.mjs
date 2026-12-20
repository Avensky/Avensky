import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildSweetwaterOwnership,planSweetwaterRoadSwap,inspectSweetwaterBaseline,compileSweetwaterGuideProfiles} from '../src/worldBuilder/generation/sweetwaterOwnership.mjs';
import {planSweetwaterReplayCoverage} from '../src/worldBuilder/generation/sweetwaterReplayCoverage.mjs';
import {QUANTIZED_SEAM_LIMIT,buildSweetwaterSurfaceIndex,conformSweetwaterGuide} from '../src/worldBuilder/generation/sweetwaterGuideSurface.mjs';
import {terrainPatch} from '../src/worldBuilder/document/terrainGrid.ts';
const load=path=>JSON.parse(readFileSync(new URL(path,import.meta.url)));
const candidate=buildSweetwaterOwnership(),layout=load('../../avenlab-server/src/assets/blocks/binational_practice_colliders.json').authored_layout,
 catalog=load('../src/worldBuilder/roads/southBayRoadSections.json'),swap=planSweetwaterRoadSwap(candidate,layout,catalog),
 result=compileSweetwaterGuideProfiles(candidate,swap),guides=new Map(candidate.guides.map(g=>[g.id,g]));
test('wrong world or missing retained source interval fails closed; source-only candidate stays held',()=>{
 assert.equal(result.activation,false);assert.equal(result.nativeReplayReady,false);
 assert.equal(result.baseline.compatibleForHeldRoadSwap,true);
 assert.equal(inspectSweetwaterBaseline(candidate,{...layout,map_id:'alternate'},catalog).compatibleForHeldRoadSwap,false);
 const sections={...catalog.sections},id=Object.keys(sections).find(id=>sections[id].roadId==='i5-north-2');
 delete sections[id];
 assert.equal(inspectSweetwaterBaseline(candidate,layout,{...catalog,sections}).compatibleForHeldRoadSwap,false);
 assert.throws(()=>planSweetwaterRoadSwap(candidate,layout,{...catalog,sections}),/Incompatible Sweetwater baseline/);
});
test('all 614 lane guides keep directed node poses, full width and original horizontal chords; all owned face intervals are retained',()=>{
 assert.equal(result.profiles.length,614);
 for(const p of result.profiles){
   const g=guides.get(p.id),n=p.navigation,c=p.contact;
   assert.equal(p.width,g.width);assert.equal(p.from,g.from);assert.equal(p.to,g.to);
   assert.deepEqual(n.points[0].point,g.points[0].point);assert.deepEqual(n.points.at(-1).point,g.points.at(-1).point);
   assert.equal(c.receipt.issues.length,0,p.id);assert.equal(n.receipt.issues.length,0,p.id);
   assert.ok(n.receipt.maxResidual<=.010000001,p.id);
   assert.ok(n.receipt.maxGrade<=n.receipt.minimumRequiredGrade+1e-7,p.id);
   assert.equal(n.runs.length,n.points.length-1,p.id);
   for(const [i,r] of n.runs.entries()){
     assert.equal(r.first,i);assert.equal(r.last,i+1);
     const a=g.points[r.sourceSegment].point,b=g.points[r.sourceSegment+1].point,dx=b[0]-a[0],dz=b[2]-a[2],l=dx*dx+dz*dz;
     for(const {point:v} of [n.points[r.first],n.points[r.last]]){
       const t=((v[0]-a[0])*dx+(v[2]-a[2])*dz)/l;
       assert.ok(t>=-1e-6&&t<=1+1e-6&&Math.abs((v[0]-a[0])*dz-(v[2]-a[2])*dx)/Math.sqrt(l)<1e-6,p.id);
     }
     assert.equal(r.contactFirst,i?n.runs[i-1].contactLast+1:0);
   }
   assert.equal(n.runs.at(-1).contactLast,c.segments.length-1);
   for(const s of c.segments)if(s.owner)assert.ok(c.allowedOwners.includes(s.owner)&&Number.isInteger(s.triangle));else assert.ok(s.kind==='quantized-seam'&&s.length<=QUANTIZED_SEAM_LIMIT);
 }
});
test('linear face residual and edge screen are distinct from raw midpoint failures and physical road grade',()=>{
 assert.equal(result.profiles.filter(p=>p.rawMidpoints.offLevel||p.rawMidpoints.missing).length,7);
 assert.deepEqual(result.blockers.physicalContact,[]);assert.deepEqual(result.blockers.navigation,[]);
 assert.ok(result.blockers.numericalSeams.length>0);assert.ok(result.blockers.navAboveEightPercent.length>0);assert.ok(result.blockers.physicalAboveEightPercent.length>0);
 assert.ok(result.profiles.every(p=>p.tracks.maxCenterResidual<=.010000001&&p.tracks.edgeOpenGaps===0&&p.tracks.missing===0&&p.tracks.offLevel===0));
 assert.ok(result.profiles.some(p=>p.tracks.maxSideDelta>.01)); // side heights are not flattened to the centre
});
test('manifest covers every edge, consecutive directed pair and reachable boundary movement without claiming native driving',()=>{
 const r=result.replay,edges=new Set(),pairs=new Set(),moves=new Set(),out=new Map();
 for(const g of guides.values()){if(!out.has(g.from))out.set(g.from,[]);out.get(g.from).push(g);}
 assert.equal(r.executed,false);assert.deepEqual(r.missing,[]);assert.deepEqual(r.unreachable,[]);
 for(const course of r.routes){
   assert.equal(course.executed,false);assert.ok(r.roots.includes(course.root)&&r.sinks.includes(course.sink));
   let node=course.root,prev;
   for(const id of course.guideIds){const g=guides.get(id);assert.equal(g.from,node);node=g.to;edges.add(id);if(prev)pairs.add(JSON.stringify([prev,id]));prev=id;}
   assert.equal(node,course.sink);moves.add(JSON.stringify([course.root,course.sink]));
 }
 assert.equal(edges.size,guides.size);
 for(const g of guides.values())for(const next of out.get(g.to)??[])assert.ok(pairs.has(JSON.stringify([g.id,next.id])));
 for(const root of r.roots){const visited=new Set([root]),queue=[root];for(const n of queue)for(const g of out.get(n)??[])if(!visited.has(g.to)){visited.add(g.to);queue.push(g.to);}
   for(const sink of r.sinks)if(visited.has(sink))assert.ok(moves.has(JSON.stringify([root,sink])));
 }
 assert.deepEqual(r.counts,{edges:614,transitions:1203,movements:147});
});
test('a disconnected directed cycle cannot be dropped from the replay obligation',()=>{
 const g=(id,from,to)=>({id,from,to,points:[{point:[0,0,0]},{point:[1,0,0]}]});
 const r=planSweetwaterReplayCoverage([g('a','a','b'),g('b','c','d'),g('c','d','c')]);
 assert.deepEqual(r.counts,{edges:3,transitions:2,movements:1});assert.equal(r.missing.length,4);assert.equal(r.unreachable.length,4);
});

test('stacked crossing never fills a true lower-deck hole with a different deck',()=>{
 const patch=(id,a,b,y)=>terrainPatch(id,id,[[[-2,y,a],[2,y,a]],[[-2,y,b],[2,y,b]]],'#777777','terrain-grid','asphalt');
 const index=buildSweetwaterSurfaceIndex([patch('lower-a',0,4,0),patch('lower-b',6,10,0),patch('higher',0,10,7)]);
 const guide={id:'lower-guide',from:'a',to:'b',width:3.65,points:[{point:[0,0,1],normal:[1,0],station:0,offset:0},{point:[0,0,9],normal:[1,0],station:8,offset:0}]};
 assert.equal(index.point([0,0,2]).id,'lower-a');assert.equal(index.point([0,7,2]).id,'higher');
 const r=conformSweetwaterGuide(guide,{observedOwners:['lower-a','lower-b']},index);
 assert.ok(r.receipt.issues.some(i=>i.kind==='missing-triangle'&&i.length>1.99));
 assert.ok(r.receipt.missingLength>1.99);assert.ok(r.segments.every(s=>s.owner!=='higher'));
});
