import test from 'node:test';
import assert from 'node:assert/strict';
import {terrainPatch,validateTerrain} from '../src/worldBuilder/document/terrainGrid.ts';
import {landSurvey,terrainFaces} from '../src/worldBuilder/generation/landSurvey.ts';
import {compactSubmergedGrids} from '../src/worldBuilder/generation/submergedGrids.mjs';

const triangles=tiles=>tiles.reduce((n,o)=>n+validateTerrain(o.terrain),0);
const patch=(id,rows)=>terrainPatch(id,'Seabed',rows,'#a8b191','terrain-grid','sand');

function checkSurface(before,after){
  const original=landSurvey(before),reduced=landSurvey(after);
  // Sample both triangulations, including boundaries, original breakpoints,
  // and interior points on and off each collider diagonal.
  for(const [a,b,c] of terrainFaces([...before,...after])){
    for(let i=0;i<=4;i++)for(let j=0;j+i<=4;j++){
      const [x,,z]=a.map((n,k)=>n+(b[k]-n)*i/4+(c[k]-n)*j/4);
      const y=original(x,z),h=reduced(x,z);
      assert.ok(Number.isFinite(y)&&Number.isFinite(h),'Gap in the bed at '+[x,z]);
      assert.ok(Math.abs(y-h)<.000011,'Changed depth at '+[x,z]);
      assert.equal(y>=0,h>=0,'Moved waterline at '+[x,z]);
    }
  }
}

test('submerged strips retain the wet edge, a deeper cut and both terrain axes',()=>{
  const rows=Array.from({length:16},(_,z)=>Array.from({length:20},(_,x)=>{
    const shore=x<4?1.3-.6*x:-2.5;
    const bed=shore-z*.05-(z>=8&&x>=5?((x+z)%4)*.15:0);
    const trench=x===10||x===11?4:0;
    return [x*2,bed-trench,z*3];
  }));
  for(const points of [rows,rows[0].map((_,k)=>rows.map(row=>{
    const [x,y,z]=row[k];return [z,y,x];
  }))]){
    const before=[patch('binational-land-12-30-band-6',points)],after=structuredClone(before);
    const result=compactSubmergedGrids(after,8);
    assert.ok(result.saved>50&&result.added>0);
    assert.equal(result.saved,triangles(before)-triangles(after));
    assert.equal(result.added,after.length-1);
    assert.equal(after[0].id,before[0].id);
    assert.equal(new Set(after.map(t=>t.id)).size,after.length);
    for(const part of after){
      assert.deepEqual(part.position,before[0].position);
      assert.deepEqual(part.size,before[0].size);
      assert.ok(part.terrain.points.every(p=>before[0].terrain.points.some(q=>p.every((v,i)=>v===q[i]))));
    }
    checkSurface(before,after);
    const clone=structuredClone(before);
    compactSubmergedGrids(clone,8);
    assert.deepEqual(clone,after);
    assert.deepEqual(compactSubmergedGrids(clone,8),{added:0,saved:0});
    assert.deepEqual(clone,after);
  }
});

test('a flat bed reduces to two triangles without simplifying dry or unrelated owners',()=>{
  const flat=Array.from({length:8},(_,z)=>Array.from({length:9},(_,x)=>[x,-3,z]));
  const tiles=[patch('binational-land-8-32',flat),
    patch('binational-land-9-32',flat.map(row=>row.map(([x,,z])=>[x,.04,z]))),
    patch('binational-land-10-32',flat.map(row=>row.map(([x,,z])=>[x,-.01,z]))),
    patch('south-bay-coast-marsh-0',flat)];
  const before=structuredClone(tiles);
  assert.deepEqual(compactSubmergedGrids(tiles,8),{added:0,saved:110});
  assert.equal(validateTerrain(tiles[0].terrain),2);
  assert.deepEqual(tiles.slice(1),before.slice(1));
  checkSurface(before.slice(0,1),tiles.slice(0,1));
  assert.deepEqual(compactSubmergedGrids(tiles,8),{added:0,saved:0});
});
