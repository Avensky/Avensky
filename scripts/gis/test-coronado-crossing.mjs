// Run privately with #638 compiled world, #694 bridge plan and #695 sectors.
import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {fit} from './fit-coronado-crossing.mjs';
const [world,bridge,coast]=process.argv.slice(2).map(p=>JSON.parse(readFileSync(p)));
const before=JSON.stringify(world);
const candidate=fit(world,bridge,coast);
test('input unchanged, every original ID retained, unrelated objects identical',()=>{
 assert.equal(JSON.stringify(world),before);
 const ids=new Map(candidate.authored_layout.objects.map(o=>[o.id,o]));
 for(const o of world.authored_layout.objects){
  assert(ids.has(o.id));
  if(!candidate.changed.includes(o.id))assert.deepEqual(ids.get(o.id),o);
 }
 assert(candidate.checks.shapes<=30720);
 assert.equal(candidate.activation,'inactive');
});
test('full-width common edges, landing turn and guide continuity',()=>{
 const {west,deck,cap,barrio}=candidate.paths;
 assert.deepEqual(west.at(-1),deck[0]);
 assert.deepEqual(deck.at(-1),cap[0]);
 assert.deepEqual(barrio.at(-1),[cap[1][0],cap[0][0]]);
 assert.equal(candidate.routes.filter(r=>r.direction==='NB').length,3);
 assert.equal(candidate.routes.filter(r=>r.direction==='SB').length,2);
 for(const r of candidate.routes){
  assert(r.points.flat().every(Number.isFinite));
  for(let i=1;i<r.points.length;i++)assert(Math.hypot(...r.points[i].map((v,k)=>v-r.points[i-1][k]))<6);
 }
});
test('locked assets cannot be refitted',()=>{
 const w=structuredClone(world);
 w.authored_layout.objects.find(o=>o.id==='bay-bridge-1').locked=true;
 assert.throws(()=>fit(w,bridge,coast),/locked/);
});
test('reject an inverted deck or a changed geographic frame',()=>{
 const p=structuredClone(bridge);p.deckRowsXZ[26].reverse();
 assert.throws(()=>fit(world,p,coast));
 assert.throws(()=>fit(world,bridge,{...coast,frame:{...coast.frame,horizontalScale:.2}}));
});
test('reject a coastal plan with no bay crossing',()=>{
 const tiles=coast.tiles.map(t=>({...t,uniformSurface:'land'}));
 assert.throws(()=>fit(world,bridge,{...coast,tiles}),/shoreline mismatch/);
});
