import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {adaptSouthBayRoads} from '../src/worldBuilder/generation/southBayCorridors.ts';
import {buildSweetwaterReferencePlan} from '../src/worldBuilder/generation/sweetwaterReferencePlan.mjs';
import {sweetwaterRails,sweetwaterRailApproachPort} from '../src/worldBuilder/generation/sweetwaterRails.mjs';
import {riverRailReservation} from '../src/worldBuilder/generation/southBayRiverCrossings.mjs';
import {buildSweetwaterRegionalRail,SWEETWATER_RAIL as R} from '../src/worldBuilder/generation/sweetwaterRegionalRail.mjs';
import {portRibbonClearance,portRibbonOverlap} from '../src/worldBuilder/generation/sweetwaterRegionalPorts.mjs';
import {validateTerrain} from '../src/worldBuilder/document/terrainGrid.ts';

const native=adaptSouthBayRoads().roads,plan=buildSweetwaterReferencePlan(),
 before=JSON.stringify(native),beforePlan=JSON.stringify(plan),beforeRail=JSON.stringify(riverRailReservation);
const c=buildSweetwaterRegionalRail(native,plan),{source,packed}=c;
const near=(a,b,e=1e-8)=>assert.ok(Math.abs(a-b)<=e,`${a} != ${b}`);
const close=(a,b,e=1e-8)=>near(Math.hypot(...a.map((v,i)=>v-b[i])),0,e);
const at=(r,d=0,h=0)=>[r[0]+r[3]*d,r[1]+h,r[2]+r[4]*d];

test('rail joins an exact installed north scenery row and the real southern reservation, without touching either',()=>{
 assert.equal(c.activation,false);
 assert.equal(JSON.stringify(native),before);assert.equal(JSON.stringify(plan),beforePlan);
 assert.equal(JSON.stringify(riverRailReservation),beforeRail);
 assert.deepEqual(source.south.retainedRows,riverRailReservation.slice(0,source.south.index+1));
 const n=sweetwaterRailApproachPort('north',source.north.cut);
 for(const [r,p] of [[source.rows[0],n],[source.rows.at(-1),source.south.port]]){
   close(r.slice(0,3),p.point);close([r[4],-r[3]],p.tangent);
 }
 assert.deepEqual(source.south.port.point,riverRailReservation[source.south.index]);
 assert.ok(Math.hypot(...source.south.port.point.map((v,i)=>v-source.south.oldSceneryPort.point[i]))>4.9);
 const scene=sweetwaterRails(),vertices=scene.filter(p=>p.group==='tracks-north'&&p.part==='deck').flatMap(p=>p.points);
 // Compare the actual old triangles, not merely the shared station formula.
 for(const d of [-R.deckWidth/2,R.deckWidth/2])assert.ok(vertices.some(v=>Math.hypot(...v.map((x,i)=>x-at(source.rows[0],d,-R.deckOffset)[i]))<1e-8));
 // The diagnostic export is not an alteration of the installed scenery.
 assert.equal(createHash('sha256').update(JSON.stringify(scene)).digest('hex'),'3d7d78780c67db977b9c0bfed2239849d8453fea0692a6b2c110c01cd000d32e');
 for(const p of [source.north,source.south]){
   assert.ok(p.fit.accepted&&p.fit.maxGrade<=.06&&p.fit.maxCurvature<=.01&&p.fit.minForward>.05);
 }
});

test('rail is straight on the reference axis across all central crossings; grade, reservation and track gauge are not stretched',()=>{
 const {origin:[ox,oz],east:[ex,ez],south:[sx,sz]}=plan.localFrame;
 for(const r of source.coreRows){
   near((r[0]-ox)*ex+(r[2]-oz)*ez,plan.rail.x);
   close([r[4],-r[3]],[sx,sz]);
 }
 for(const r of source.rows){near(r[6]+r[7],10);near(Math.hypot(r[3],r[4]),1);}
 for(let i=1;i<source.rows.length;i++)assert.ok(source.rows[i][5]>source.rows[i-1][5]);
 assert.ok(c.receipt.maxGrade<=.06);
 for(const i of source.pins)assert.ok(packed.indices.includes(i));
 assert.ok(packed.maxPlanError<=.035&&packed.maxSurfaceError<=.01);
 for(let i=0;i<packed.rows.length;i++){
   const rails=c.detail.rails.map(g=>g.points[i]);
   for(const [a,b] of [[0,1],[2,3]])near(Math.hypot(...rails[a].map((v,k)=>v-rails[b][k])),R.gauge);
   near(Math.hypot(...rails[0].map((v,k)=>v-rails[2][k])),R.trackSeparation);
 }
});

test('the actual packed deck source covers railhead guides at both tracks and the reserved shoulders',()=>{
 assert.equal(c.receipt.probes,source.rows.length*7);assert.equal(c.receipt.missing,0);
 assert.ok(c.receipt.maxHeightError<.01);
 assert.equal(c.receipt.deckTriangles,c.deck.reduce((n,o)=>n+validateTerrain(o.terrain),0));
 assert.equal(c.receipt.deckTriangles,2*(packed.rows.length-1));
 assert.equal(c.detail.triangles.filter(p=>p.part==='rail').length,8*(packed.rows.length-1));
 for(const o of c.deck){
   assert.equal(o.solid,true);assert.equal(o.terrain.traffic,undefined);
   const pts=o.terrain.points.map(p=>p.map((v,i)=>v*o.size[i]+o.position[i]));
   for(let i=1;i<pts.length;i+=2)near(Math.hypot(...pts[i].map((v,k)=>v-pts[i-1][k])),8.9);
 }
 for(let i=1;i<c.deck.length;i++){
   const a=c.deck[i-1],b=c.deck[i];
   for(let j=0;j<2;j++)close(a.terrain.points.at(-2+j).map((v,k)=>v*a.size[k]+a.position[k]),
     b.terrain.points[j].map((v,k)=>v*b.size[k]+b.position[k]));
 }
});

test('raw/packed road and rail envelopes clear both short inner bridge spans, both flyovers and the unchanged E Street deck',()=>{
 const core=['ramp-i5-sr54-2','ramp-i5-sr54-4','ramp-i5-sr54-3','ramp-i5-sr54-1-after-e-merge'];
 for(const screen of [c.raw,c.fitted]){
   assert.deepEqual(screen.reference.map(x=>x.id),core);
   assert.ok(screen.reference.every(x=>x.conflictArea===0&&x.minSigned>=6.8));
   assert.deepEqual(screen.coreStructures.map(x=>[x.roadId,x.kind]),core.map(id=>[id,'bridge']));
   assert.deepEqual(screen.transitions,[]);
   assert.deepEqual(screen.retained.map(x=>x.id),['e-street-east']);
   assert.ok(screen.retained.every(x=>x.conflictArea===0&&x.minSigned>13));
 }
 assert.deepEqual(c.roadWallHits,[]);
 assert.deepEqual(c.missingMovements.map(m=>m.roadId),['ramp-i805-sr54-4']);
});

test('rail river span has neither trail fill nor terminal wall in the trails; rail and road fill ownership stay separate',()=>{
 assert.equal(c.openSpan.fillAllowed,false);
 near(c.openSpan.waterArea,c.fitted.waterArea,1e-5);
 for(const [i,h] of c.fitted.trails.entries()){
   near(h.area,c.openSpan.trailAreas[i],1e-5);near(h.minSigned-R.soffitOffset,2.887);
   assert.equal(h.conflictArea,0);
 }
 for(const w of c.openSpan.railWallSites){assert.equal(w.waterArea,0);assert.deepEqual(w.trailAreas,[0,0]);}
 const r=source.coreRows[155];near(c.capRoadFill(r[0],r[2],12),.75);
 const p=at(r,20);near(c.capRoadFill(p[0],p[2],12),12);
});

test('directional clearance distinguishes road above rail, rail above road and intersecting levels',()=>{
 const r=(y0,y1=y0)=>[[0,y0,0,1,0,0,4,4],[0,y1,20,1,0,20,4,4]];
 const min={aOverB:6.8,bOverA:5.713};
 assert.equal(portRibbonClearance(r(6),r(0),min).conflictArea,160);
 assert.equal(portRibbonClearance(r(0),r(6),min).conflictArea,0);
 assert.equal(portRibbonClearance(r(7),r(0),min).conflictArea,0);
 const overlap=portRibbonClearance(r(-8,8),r(0),min);
 assert.ok(overlap.conflictArea>0);near(overlap.minGap,0);
 near(overlap.minSigned,-8);near(overlap.maxSigned,8);
 // Existing road/road API keeps its former symmetric contract.
 assert.deepEqual(portRibbonOverlap(r(6),r(0)),{area:160,conflictArea:0,minGap:6});
});
