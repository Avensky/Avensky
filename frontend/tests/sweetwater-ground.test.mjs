import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {terrainPatch} from '../src/worldBuilder/document/terrainGrid.ts';
import {landSurvey, terrainFaces} from '../src/worldBuilder/generation/landSurvey.ts';
import {compactBayFloor} from '../src/worldBuilder/generation/sweetwaterGround.mjs';

const installed = new URL('../../avenlab-server/src/assets/blocks/binational_practice_colliders.json', import.meta.url);
const {objects} = JSON.parse(readFileSync(process.env.AVENSKY_COLLIDER_MAP ?? installed, 'utf8')).authored_layout;
const ground = landSurvey(objects.filter(o=>o.id.startsWith('south-bay-grade-')));
const paved = objects.filter(o=>o.terrain?.surface==='firm');

test('Both trunk roads and the two separate southern landings are seated above fill',()=>{
  const pavement = landSurvey(paved);
  for (const [road,x,z] of [
    ['I-5 south',292,538],['I-5 north',319,539],
    ['SR-54 east',608,844],['SR-54 west',1193,418],
    ['I-5 to E Street',328,1119],['SR-54 to I-5 south',346,1114],
  ]) {
    const gap = pavement(x,z)-ground(x,z);
    assert.ok(gap>0 && gap<.16, road+' has '+gap+' m of clearance over the fill');
  }
  assert.equal(ground(301,940),undefined,'keep the channel open under the crossings');
  assert.equal(ground(325,947),undefined);
});

test('both directions of the two freeways have a continuous surface across the graded edge',()=>{
  const pavement=landSurvey(paved.filter(o=>o.terrain.traffic));
  const land=landSurvey(objects.filter(o=>['sand','grass','dirt'].includes(o.terrain?.surface)));
  // Sample the surface in 5 cm increments across each exported slab edge,
  // from the last 30 cm of concrete to the first 35 cm of compacted soil.
  for(const [road,x,z,dx,dz] of [
    ['I-5 south',273.177,563.563,-.9904,-.1381], ['I-5 north',322.643,630.918,.9994,.0335],
    ['SR-54 east',599.633,834.307,-.5938,-.8046], ['SR-54 west',1110.273,441.610,.1450,.9894],
    ['E Street',361.332,1167.437,.7674,-.6412], ['return',341.046,1117.626,-.7678,.6407],
  ]) {
    let last;
    for(let i=-6;i<=7;i++) {
      const u=x+i*.05*dx,v=z+i*.05*dz;
      const concrete=pavement(u,v),soil=land(u,v);
      if(i<0)assert.ok(Number.isFinite(concrete),road);
      if(i>0)assert.equal(concrete,undefined,road);
      const top=Math.max(concrete??-Infinity,soil??-Infinity);
      assert.ok(Number.isFinite(top),road+' has an open seam');
      if(i>-6)assert.ok(Math.abs(last-top)<.065,road+' has a step at the edge');
      last=top;
    }
  }
});

test('Both two-lane approaches land on the same south bank before SR-54 widens',()=>{
  const east=landSurvey(paved.filter(o=>/^south-bay-(?:sr54-east-[123]-|ramp-i5-sr54-1-after-e-merge-)/.test(o.id)));
  for(const [x,z] of [[435,942],[436,953],[459,931],[463,940],[490,924],[520,907],[544,891],[605,843]]){
    const gap=east(x,z)-ground(x,z);
    assert.ok(gap>.01 && gap<.13,'unseated approach at '+[x,z]+', clearance '+gap);
  }
  // Traverse the crest from one two-lane slab to the other, including
  // the triangular gap between the approaches just before they meet.
  for(let n=6;n<=24;n+=.25){
    const top=ground(438+.6*n,929+.8*n);
    assert.ok(top>19.70&&top<19.8,'break in the common embankment at '+n);
  }
});

test('The inland slope leads from dry flats all the way back onto SR-54 east',()=>{
  const pavement=landSurvey(paved.filter(o=>o.terrain.traffic));
  const soil=landSurvey(objects.filter(o=>['sand','grass','dirt'].includes(o.terrain?.surface)));
  // Five quarter-metre transects over a 24 m wide recovery area. Include
  // the seam at both the foot and the crest on the exported terrain.
  for(const s of [84,90,96,102,108]){
    let last,joined=false;
    for(let n=200;n>=30;n-=.25){
      const x=410+.8*s+.6*n,z=950-.6*s+.8*n;
      const land=soil(x,z),road=pavement(x,z);
      assert.ok(land>0,'missing dry ground at '+[x,z]);
      if(n===200)assert.ok(land<2,'expected low ground at the start of the climb');
      if(road!==undefined){
        assert.ok(road>19 && Math.abs(road-last)<.06,'step at the paved edge at '+[x,z]);
        joined=true;
        break;
      }
      if(last!==undefined)assert.ok(Math.abs(land-last)<=.25*.16,'slope exceeds 16% at '+[x,z]);
      last=land;
    }
    assert.ok(joined,'no route back onto the freeway at '+s);
  }
});

test('Installed fill stays below pavement and cycle tracks after rounding',()=>{
  let count=0;
  for (const face of terrainFaces(paved)) {
    for (let i=0;i<3;i++) for (const t of [0,.5]) {
      const [x,y,z]=face[i].map((a,k)=>a+t*(face[(i+1)%3][k]-a));
      const h=ground(x,z);
      if (h===undefined) continue;
      count++;
      assert.ok(h<y-.005,'earthwork reaches pavement at '+[x,y,z]);
    }
  }
  assert.ok(count>1000,'expected extensive overlap of the fill with the roads');
});

test('Dredged tile compaction preserves the frame and collision heights across nonplanar bands',()=>{
  const rows=Array.from({length:12},(_,z)=>Array.from({length:18},(_,x)=>
    [x,-3+z*.3+(z<6 ? 0 : (x%2)*.25),z]));
  const tile=terrainPatch('binational-land-12-32','Dredged tile',rows,'#aa8855','terrain-grid','sand');
  const before=landSurvey([tile]), tiles=[tile];
  compactBayFloor(tiles);
  assert.ok(tiles.length>1);
  assert.ok([...terrainFaces(tiles)].length<[...terrainFaces([tile])].length);
  for (const part of tiles) {
    assert.deepEqual(part.position,tile.position);
    assert.deepEqual(part.size,tile.size);
  }
  const after=landSurvey(tiles);
  for (let x=0;x<=17;x+=.5) for (let z=0;z<=11;z+=.5) {
    assert.ok(Math.abs(before(x,z)-after(x,z))<1e-5,'changed seabed at '+[x,z]);
  }
  const installed=structuredClone(tiles);
  compactBayFloor(tiles);
  assert.deepEqual(tiles,installed);
});

test('E Street hill spans the landing and stops before the lower freeway',()=>{
  for(const [x,z] of [[337,1162],[351,1171],[366,1183],[372,1194],[377,1207],[385,1223],[394,1240]]){
    assert.ok(ground(x,z)>16.5,'grade below approach at '+[x,z]);
  }
  assert.ok((ground(341,1187)??0)<1);
});

test('The right fork follows the bank until the inlet and the lower bicycle crossing',()=>{
  const ramps=paved.filter(o=>o.id.startsWith('south-bay-ramp-sr54-e-street-'));
  let samples=0;
  for(const ramp of ramps){
    const p=ramp.terrain.points.map(row=>row.map((v,k)=>ramp.position[k]+v*ramp.size[k]));
    const midpoint=i=>p[i].map((v,k)=>(v+p[i+1][k])/2);
    for(let i=2;i<p.length;i+=2){
      const a=midpoint(i-2),b=midpoint(i);
      for(let z=Math.ceil(a[2]);z<b[2];z++){
        if(z<1031||z>1113)continue;
        const [x,y]=a.map((v,k)=>v+(b[k]-v)*(z-a[2])/(b[2]-a[2]));
        const gap=y-ground(x,z);
        assert.ok(gap>.005&&gap<.35,'Unseated approach at '+[x,z,gap]);
        samples++;
      }
    }
  }
  assert.equal(samples,83);
  for(const [z,a,b] of [[1060,274,334],[1120,280,310],[1141,298,316],[1200,314,362]]){
    for(let x=a;x<=b;x++)assert.ok((ground(x,z)??-1)<0,'Filled inlet at '+[x,z]);
  }
});
