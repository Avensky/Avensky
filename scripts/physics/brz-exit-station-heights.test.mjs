import assert from 'node:assert/strict';
import test from 'node:test';
import {sampleStation} from './brz-exit-station-heights.mjs';

const lane = {road:'test-road',start:{x:0,y:0,z:-1},end:{x:0,y:0,z:1}};
const pavement = {id:lane.road,piece:'terrain-grid',solid:true,yaw:0,position:[0,0,0],size:[1,1,1],
  terrain:{columns:2,points:[[-4,-1,-4],[4,-1,-4],[-4,1,4],[4,1,4]]}};

test('measures both stock axles on their named pavement at the GPS midpoint',()=>{
  const overpass = {...pavement,id:'other-deck',position:[0,5,0]};
  const station = sampleStation(lane,0,[overpass,pavement]);
  assert.equal(station.centerHit.y,0);
  for (const [i,wheel] of station.wheels.entries()) {
    assert.ok(Math.abs(wheel.hit.y-(i<2 ? 1.38 : -1.22)/4)<1e-9);
    assert.equal(wheel.hit.id,pavement.id);
  }
});

test('rejects ambiguous owners and incomplete support under a wheel',()=>{
  assert.throws(()=>sampleStation(lane,0,[pavement,pavement]),assert.AssertionError);
  assert.throws(()=>sampleStation(lane,0,[{...pavement,size:[.21,1,1]}]),/missing pavement/);
});
