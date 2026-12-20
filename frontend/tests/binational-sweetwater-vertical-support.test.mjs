import test from 'node:test';
import assert from 'node:assert/strict';
import {terrainPatch} from '../src/worldBuilder/document/terrainGrid.ts';
import {buildSweetwaterSurfaceIndex} from '../src/worldBuilder/generation/sweetwaterGuideSurface.mjs';
import {sweetwaterGroundOwners,physicalRibbonRows,longitudinalProfile,auditVerticalRoad,auditRoadJoint,fitVerticalTransition,auditRampPiers} from '../src/worldBuilder/generation/sweetwaterVerticalSupport.mjs';
const mesh=(id,rows,surface='grass')=>terrainPatch(id,id,rows,'#777777','terrain-grid',surface);
const ribbon=(id,depths,{half=2,surface='firm'}={})=>mesh(id,depths.map(([z,y])=>[[-half,y,z],[half,y,z]]),surface);
const near=(a,b,t=1e-7)=>assert.ok(Math.abs(a-b)<=t,`${a} != ${b}`);
test('upper terrain envelope resolves competing planar heights and inner-chord bleed, not nearest ground',()=>{
 const a=ribbon('binational-land-a',[[0,0],[10,1]],{half:5,surface:'grass'}),
   b=ribbon('binational-land-b',[[0,1],[10,0]],{half:5,surface:'grass'}),g=buildSweetwaterSurfaceIndex([a,b]);
 const hits=g.traceTop([0,.6,0],[0,.6,10]);
 const split=hits.find(v=>v.face?.id===a.id).lo;near(split,.5);
 assert.equal(hits[0].face.id,b.id);
 const road=ribbon('road',[[0,.95],[10,.95]]);
 const report=auditVerticalRoad(road,g,{includeIntervals:true});
 assert.ok(report.measuredLengths['terrain-bleed']>.5);
 assert.ok(report.measuredLengths['terrain-bleed']<1);
 assert.ok(report.contactLength>0&&report.contactShare<1);
 const ridge=ribbon('binational-land-ridge',[[0,0],[4,0],[5,1],[6,0],[10,0]],{half:5,surface:'grass'}),
   hidden=auditVerticalRoad(ribbon('flat',[[0,.12],[10,.12]]),buildSweetwaterSurfaceIndex([ridge]));
 assert.ok(hidden.measuredLengths['terrain-bleed']>1.6); // endpoints both grounded
});
test('three-track ground proximity is separate from physical crossing and an explicit bridge reservation never earns ground support',()=>{
 const road=ribbon('road',[[0,.12],[10,.12]]);
 const dirt=ribbon('south-bay-grade-road',[[0,0],[10,0]],{half:5,surface:'dirt'});
 const excluded=ribbon('rail-bed',[[0,.1],[10,.1]],{half:5,surface:'firm'});
 excluded.terrain.traffic='one-way';
 assert.deepEqual(sweetwaterGroundOwners({objects:[dirt,excluded]}).map(x=>x.id),[dirt.id]);
 const g=buildSweetwaterSurfaceIndex([dirt]),atGrade=auditVerticalRoad(road,g);
 near(atGrade.contactShare,1);near(atGrade.measuredLengths['fill-contact'],10);assert.equal(atGrade.structurallyVerified,false);
 const bridge=auditVerticalRoad(road,g,{spans:[{kind:'bridge-reservation',from:0,to:10}]});
 near(bridge.contactLength,0);near(bridge.bridgeObstruction,10);assert.deepEqual(bridge.obstructionOwners,[dirt.id]);
 const partial=mesh('binational-land-partial',[[[-1,0,0],[1,0,0]],[[-1,0,10],[1,0,10]]]),
   noSupport=auditVerticalRoad(road,buildSweetwaterSurfaceIndex([partial]));
 near(noSupport.contactShare,0);assert.ok(noSupport.trackExtrema.left.missingTerrainLength>9.99);
});
test('adjacent grade change is measured at the true sag even when both slopes satisfy the old maximum; vertical-only trial preserves boundaries and pins external grades',()=>{
 const old=ribbon('kink',[[0,0],[30,0],[50,0],[80,2.4],[110,4.8]]);
 const rows=physicalRibbonRows(old),raw=longitudinalProfile(rows);
 near(raw.center.maxStep,.08,1e-5);assert.ok(raw.center.flagged>0);
 const fit=fitVerticalTransition(rows,30,70);
 assert.equal(fit.activation,false);near(fit.analytic.maxAbsGrade,.08,1e-5);near(fit.analytic.maxRate,.002,1e-5);
 assert.ok(fit.analytic.acceptedCenter);assert.ok(fit.profiles.center.maxStep<.005);
 for(const a of rows){const b=fit.rows.find(r=>Math.abs(r.station-a.station)<1e-8);for(const side of ['left','right']){near(b[side][0],a[side][0]);near(b[side][2],a[side][2]);}near(a.width,b.width);}
 near(fit.rows[0].center[1],rows[0].center[1]);near(fit.rows.at(-1).center[1],rows.at(-1).center[1]);
});
test('physical seam audit distinguishes a supported equal-level cap overlap from a genuine hole',()=>{
 const a=ribbon('a',[[0,1],[10,1]]),overlap=ribbon('b',[[9.7,1],[20,1]]),hole=ribbon('c',[[10.3,1],[20,1]]);
 const o=auditRoadJoint(a,overlap),h=auditRoadJoint(a,hole);
 assert.ok(o.tracks.every(r=>r.signedAlong<-.29&&r.overlap>.29&&r.uncovered<1e-6));assert.equal(o.flagged,false);
 assert.ok(h.tracks.every(r=>r.signedAlong>.29&&r.uncovered>.29));assert.equal(h.flagged,true);
});
test('pier footprint screening reports possible dangling foundation and deck contact without claiming structural load path',()=>{
 const road=ribbon('road',[[0,3],[10,3]]),ground=ribbon('binational-land-ground',[[0,0],[10,0]],{half:5,surface:'grass'});
 const pier={id:'south-bay-pier-ramp-i5-sr54-1-test',piece:'bridge-support',solid:true,position:[0,.4,5],size:[1,1.9,1],yaw:0,parts:[{shape:'box',position:[0,.5,0],size:[1,1,1],solid:true}]};
 const p=auditRampPiers({objects:[road,ground,pier]},[road],[ground])[0];
 assert.equal(p.possibleDanglingBase,true);assert.equal(p.deckLoadPathUnverified,true);assert.equal(p.structurallyVerified,false);near(p.foundationGap,.4);
});
