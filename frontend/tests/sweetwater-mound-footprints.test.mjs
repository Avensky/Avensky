import assert from 'node:assert/strict';
import test from 'node:test';
import {plannedMoundRows,reshapeNorthMound,clearance} from '../src/worldBuilder/generation/sweetwaterGround.mjs';
import {terrainPatch,validateTerrain} from '../src/worldBuilder/document/terrainGrid.ts';
import {landSurvey} from '../src/worldBuilder/generation/landSurvey.ts';

const distance=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const world=o=>o.terrain.points.map(p=>p.map((v,i)=>o.position[i]+v*o.size[i]));
const near=(a,b)=>assert.ok(Math.hypot(...a.map((v,i)=>v-b[i]))<.0001);

test('plan fitting rounds only the mound toes; crest and terminal seam stay fixed',()=>{
  const rows=[0,20,40,60,80].map((z,i)=>[[-20-(i===2?5:0),0,z],[-6,10,z],[6,10,z],[20+4*(i===2),0,z]]);
  const result=plannedMoundRows(rows,()=>true,()=>0);
  assert.equal(result[0].length,8);
  for(let i=0;i<rows.length;i++){
    near(rows[i][1],result[i][3]);near(rows[i][2],result[i][4]);
    if(i===0||i===rows.length-1){near(rows[i][0],result[i][0]);near(rows[i][3],result[i][7])}
    assert.ok(distance(rows[i][0],result[i][0])<=4.00001);
    assert.ok(distance(rows[i][3],result[i][7])<=4.00001);
  }
  assert.ok(result[2][0][0]>rows[2][0][0]);
  assert.ok(result[2][7][0]<rows[2][3][0]);
  assert.ok(result[2][1][1]<3.33,'outer shoulder needs easing');
  assert.deepEqual(plannedMoundRows(rows,()=>false,()=>0),rows);
  validateTerrain(terrainPatch('mound','Mound',result,'#979466','terrain-grid','grass').terrain);
});

test('north terminal flares inland but cannot enter a lower bicycle ribbon',()=>{
  const rows=[0,20,40,60,80].map(z=>[-20,-15,-10,-6,6,10,15,20].map((x,i)=>[x,[0,2,7,10,10,7,2,0][i],z]));
  const bank=terrainPatch('south-bay-sweetwater-north-bank','North mound',rows,'#7e8b54','terrain-grid','grass');
  const trail=terrainPatch('bike','Low trail',[[[25,1,0],[26,1,0]],[[25,1,80],[26,1,80]]],'#bbb9ac','terrain-grid','firm');
  const open=[bank];
  assert.equal(reshapeNorthMound(open,()=>true,()=>0),12);
  const fresh=world(open[0]);
  for(let i=0;i<rows.length;i++)for(let j=0;j<5;j++)near(rows[i][j],fresh[8*i+j]);
  assert.ok(fresh[2*8+7][0]>31.9);
  const repeated=structuredClone(open);
  reshapeNorthMound(repeated,()=>true,()=>0);
  for(const [i,p] of world(repeated[0]).entries())near(p,fresh[i]);
  const guarded=[bank,trail];
  reshapeNorthMound(guarded,clearance(guarded),()=>0);
  const land=landSurvey([guarded[0]]);
  for(let z=0;z<=80;z+=2)assert.ok((land(25.5,z)??-1)<.99);
  validateTerrain(guarded[0].terrain);
});
