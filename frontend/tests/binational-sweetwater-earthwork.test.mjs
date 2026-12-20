import test from 'node:test';
import assert from 'node:assert/strict';
import {terrainPatch,validateTerrain} from '../src/worldBuilder/document/terrainGrid.ts';
import {terrainFaces} from '../src/worldBuilder/generation/landSurvey.ts';
import {auditSweetwaterEarthwork,partitionLegacyCells} from '../src/worldBuilder/generation/sweetwaterEarthworkReview.mjs';
const mesh=(id,rows)=>terrainPatch(id,id,rows,'#888888','terrain-grid','grass');
const road=(id,object,spans=[{kind:'bridge',from:0,to:10}])=>({id,object,packed:[[0,0,0,0,0,0],[0,0,0,0,0,10]],spans});
const box=(id,x0,x1,z0,z1,y)=>mesh(id,[[[x0,y,z0],[x1,y,z0]],[[x0,y,z1],[x1,y,z1]]]);
const near=(a,b,t=1e-6)=>assert.ok(Math.abs(a-b)<t,`${a} != ${b}`);
test('full-width physical face overlap detects obstruction strictly between centre and shoulder probes',()=>{
 const deck=road('deck',box('deck',-5,5,0,10,1));
 const bump=box('south-bay-grade-ridge',1,2,2,4,1.5);
 const {result}=auditSweetwaterEarthwork([deck],[bump]);
 near(result.summary.bridgeObstructionArea,2);
 near(result.summary.bleedArea,2);
 near(result.summary.maxGroundAboveDeck,.5);
 assert.equal(result.cells.length,1);assert.equal(result.cells[0].eligible,true);
 assert.equal(result.trial.trianglesAfter,0);assert.equal(result.activation,false);
});
test('affine height and source station clip dry and bridge reservation polygons within a triangle',()=>{
 const deck=road('deck',box('deck',0,2,0,10,1),[{kind:'dry-reservation',from:0,to:4},{kind:'bridge',from:4,to:10}]);
 const slope=mesh('south-bay-grade-ramp',[[[0,0,0],[2,0,0]],[[0,2,10],[2,2,10]]]);
 const {result}=auditSweetwaterEarthwork([deck],[slope]);
 near(result.summary.overlapArea,20);
 near(result.summary.bleedArea,9.8);
 near(result.summary.bridgeObstructionArea,12);
 near(result.summary.groundProximityArea,.5);
 assert.equal(result.cells[0].eligible,false);assert.deepEqual(result.cells[0].protectors,['deck']);
});
test('cell partition retains original triangle vertices, diagonal, surface and transform',()=>{
 const ground=mesh('south-bay-grade-x',Array.from({length:3},(_,i)=>Array.from({length:4},(_,j)=>[j,i*j,i])));
 ground.yaw=17;const original=[...terrainFaces([ground])];
 const pieces=partitionLegacyCells(ground,new Set([1,4]));
 const retained=[...terrainFaces(pieces)];
 assert.deepEqual(retained.map(JSON.stringify).sort(),original.filter((_,i)=>![1,4].includes(Math.floor(i/2))).map(JSON.stringify).sort());
 assert.equal(pieces.length,2); // same surviving columns compact across both rows
 assert.equal(pieces.reduce((s,p)=>s+validateTerrain(p.terrain),0),8);
 assert.ok(pieces.every(p=>p.terrain.surface===ground.terrain.surface&&p.position===ground.position&&p.yaw===17));
 assert.throws(()=>partitionLegacyCells(ground,new Set([6])));
});
test('whole-cell guard preserves other road and trail footprints outside obstruction and never drops regional ground',()=>{
 const deck=road('deck',box('deck',0,2,0,10,2)),grade=box('south-bay-grade-a',0,10,0,10,1.5);
 const other=box('trail',8,9,2,4,1.6),land=box('binational-land-x',0,10,0,10,1.6);
 const {result,partition}=auditSweetwaterEarthwork([deck],[grade,land],[other]);
 assert.equal(result.cells.length,2);assert.ok(result.cells.every(c=>!c.eligible));
 assert.deepEqual(result.cells.find(c=>c.owner===grade.id).protectors,['trail']);
 assert.deepEqual(partition,[grade,land]);
 const allowed=auditSweetwaterEarthwork([deck],[grade,land]);
 assert.deepEqual(allowed.result.trial.removedCells,[{owner:grade.id,cells:[0]}]);
 assert.deepEqual(allowed.partition,[land]);
});
test('a planar terrain face exactly at the provisional soffit screen does not count as obstruction',()=>{
 const deck=road('deck',box('deck',0,2,0,10,1));
 const land=box('south-bay-grade-clear',0,2,0,10,.25);
 const {result}=auditSweetwaterEarthwork([deck],[land]);
 near(result.summary.overlapArea,20);near(result.summary.bridgeObstructionArea,0);
 assert.deepEqual(result.cells,[]);
});
