import test from 'node:test';
import assert from 'node:assert/strict';
import {earthworkSection,clipEarthworkHeight,buildRoadEarthworkProfiles} from '../src/worldBuilder/generation/roadEarthworkProfiles.mjs';
import {buildSweetwaterReferencePlan,buildSweetwaterSupportPass} from '../src/worldBuilder/generation/sweetwaterReferencePlan.mjs';
test('mound crest follows road shoulders and feet meet base gradually',()=>{
 const row=[0,10,0,1,0,0,6.65,6.65],s=earthworkSection(row);
 assert.equal(s[0][1],.75);assert.equal(s.at(-1)[1],.75);
 assert.ok(Math.abs(s[8][0]+7.3)<1e-9);assert.equal(s[8][1],9.88);
 assert.ok(s[1][1]-s[0][1]<s[5][1]-s[4][1]);
 assert.ok(s[8][1]-s[7][1]<s[5][1]-s[4][1]);
});
test('clearance cut follows a curved corridor, preserves path, and feathers toe',()=>{
 const r=[{points:[[0,-10],[0,0],[5,10]],halfWidth:3,feather:6,maxHeight:.82}];
 assert.equal(clipEarthworkHeight(0,0,9,r),.82);
 const a=clipEarthworkHeight(-5,0,9,r),b=clipEarthworkHeight(-7,0,9,r);
 assert.ok(.82<a&&a<b&&b<9);assert.equal(clipEarthworkHeight(-12,0,9,r),9);
});
test('only supported road intervals generate fill and both bridge ends get abutments',()=>{
 const plan=buildSweetwaterReferencePlan(),pass=buildSweetwaterSupportPass(plan);
 assert.equal(pass.abutments.length,2*pass.openSpans.length);
 for(const b of pass.openSpans){
  assert.ok(!pass.strips.some(s=>s.roadId===b.roadId&&s.range.from<b.range.to-1e-6&&s.range.to>b.range.from+1e-6));
  const a=pass.abutments.filter(s=>s.roadId===b.roadId&&[b.range.from,b.range.to].some(x=>Math.abs(s.station-x)<1e-6));
  assert.equal(a.length,2);
  for(const p of a){assert.ok(p.top>p.bottom);assert.ok([1,-1].includes(p.fillDirection));assert.ok(Math.abs(p.top-(p.position[1]-.75))<1e-9)}
 }
 for(const r of pass.reservations)assert.ok(r.points.length>=2);
});
test('shared heightfield preserves low trails and open bridge footprints',async()=>{
 const {applyRoadEarthworkGrid}=await import('../src/worldBuilder/generation/roadEarthworkProfiles.mjs');
 const row=(z,y,s)=>[0,y,z,1,0,s,3,3];
 const roads=[{id:'test',rows:[row(0,7,0),row(10,7,10),row(20,7,20),row(30,7,30),row(40,7,40)],structure:[{kind:'embankment',from:0,to:10},{kind:'bridge',from:10,to:30},{kind:'embankment',from:30,to:40}]}];
 const reservations=[{points:[[-18,5],[18,5]],halfWidth:1,feather:1,maxHeight:.8}];
 const pass=buildRoadEarthworkProfiles(roads,{reservations});
 const x=Array.from({length:41},(_,i)=>i-20),z=Array.from({length:41},(_,i)=>i);
 const base=Array(x.length*z.length).fill(.75),h=applyRoadEarthworkGrid({x,z,base},roads,pass);
 const at=(xx,zz)=>h[zz*x.length+xx+20];
 assert.ok(at(0,2)>6.7&&at(0,38)>6.7);
 assert.ok(at(0,20)<=.75+1e-9);assert.ok(at(0,5)<=.8+1e-9);
 assert.ok(at(20,20)===.75); // untouched base away from footprint
});
test('complete Sweetwater raster leaves both riverbank trails and the river open',async()=>{
 const {applyRoadEarthworkGrid}=await import('../src/worldBuilder/generation/roadEarthworkProfiles.mjs');
 const plan=buildSweetwaterReferencePlan(),pass=buildSweetwaterSupportPass(plan);
 const x=Array.from({length:331},(_,i)=>-110+2*i),z=Array.from({length:444},(_,i)=>-366+2*i);
 const base=z.flatMap(zz=>x.map(xx=>Math.abs(zz-8)<40?-4.5:xx<-82?-.15:.75));
 const grid=applyRoadEarthworkGrid({x,z,base},plan.roads,pass);
 for(let j=0;j<z.length;j++)for(let i=0;i<x.length;i++){
  const h=grid[j*x.length+i];
  assert.ok(Number.isFinite(h));
  if(Math.abs(z[j]-8)<40)assert.ok(h<=-4.5+1e-8);
  if(plan.bike.z.some(b=>Math.abs(z[j]-b)<=2))assert.ok(h<=.82+1e-8);
  if(Math.abs(x[i]-plan.rail.x)<=7)assert.ok(h<=.75+1e-8);
 }
});
