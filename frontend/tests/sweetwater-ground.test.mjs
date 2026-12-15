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
