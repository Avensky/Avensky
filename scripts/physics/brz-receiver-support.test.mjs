import assert from 'node:assert/strict';
import test from 'node:test';
import {createRequire} from 'node:module';
import {chassisProbe,recoveryOccupancy,substituteCandidate,supported} from './brz-receiver-support.mjs';

test('recovery ignores its own chassis, detects a peer, and releases both query bodies', async () => {
  const R = createRequire(new URL('../../frontend/package.json',import.meta.url))('@dimforge/rapier3d-compat');
  await R.init();
  const world = new R.World({x:0,y:-9.81,z:0});
  try {
    const floor = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(0,-1,0));
    floor.userData = {id:'floor'};
    world.createCollider(R.ColliderDesc.cuboid(20,1,20),floor);
    world.step();
    const result = recoveryOccupancy(world,R,{x:-2,y:0,z:-2},{x:2,y:0,z:2});
    assert.deepEqual(result.clear,{wheels:Array(4).fill('floor'),obstruction:null,recoveryClear:true});
    assert.deepEqual(result.occupied,{...result.clear,obstruction:'peer-brz',recoveryClear:false});
    assert.deepEqual(result.vacated,result.clear);
    assert.deepEqual([world.bodies.len(),world.colliders.len()],[1,1]);
  } finally { world.free(); }
});

test('stock BRZ chassis sweep measures known floor clearance and detects a side obstruction', async () => {
  const R = createRequire(new URL('../../frontend/package.json',import.meta.url))('@dimforge/rapier3d-compat');
  await R.init();
  const world = new R.World({x:0,y:0,z:0});
  function box(id, x, y, hx, hy, hz) {
    const body = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(x,y,0));
    body.userData = {id};
    world.createCollider(R.ColliderDesc.cuboid(hx,hy,hz),body);
  }
  try {
    box('floor',0,-1,5,1,5);
    world.step();
    const probe = chassisProbe(R,0);
    const flat = probe(world,0,0,0);
    assert.equal(flat.owner,'floor');
    assert.ok(Math.abs(flat.clearanceM - .545) < .001);
    assert.equal(probe(world,10,0,0),null);
    box('obstruction',.8,.5,.05,.5,.1);
    world.step();
    const blocked = probe(world,0,0,0);
    assert.equal(blocked.owner,'obstruction');
    assert.equal(blocked.clearanceM,0);
  } finally { world.free(); }
});

test('stationary recovery rays require a nearby upward surface and a nonzero travel distance',()=>{
  const hit={toi:2,y:0,normalY:1};
  assert.equal(supported(hit,0),true);
  for (const bad of [null,{...hit,toi:.01},{...hit,normalY:.7},{...hit,y:.8},{...hit,y:-.8}])
    assert.equal(supported(bad,0),false);
});

test('candidate identity alone cannot authorize a different ramp replacement',()=>{
  const receipt={revision:'f786ff72879b2acc134aae3755ae703cfd0e4f34',
    candidateId:'south-bay-i5-sr905-receiver-fit-v1',replacements:[]};
  assert.throws(()=>substituteCandidate([],receipt),{code:'ERR_ASSERTION'});
});
