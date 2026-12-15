import assert from 'node:assert/strict';
import test from 'node:test';
import {verifyExteriorFixture, addExteriorCollider, verifyTaperWitness, probeArcChord,probeEarlyArc} from './brz-receiver-support.mjs';
import {createRequire} from 'node:module';
import {apronApproach,chassisProbe,droopMarginM,feederApproach,incomingRampChord,recoveryOccupancy,stripMidline,substituteCandidate,supported,withExitTaper,withTransitionApron} from './brz-receiver-support.mjs';

test('oblique shoulder ends retain their individual world-space axle-path midpoints',()=>{
  const strip={yaw:0,position:[10,4,50],size:[4,2,20],terrain:{columns:2,
    points:[[-.5,0,-.5],[.5,0,-.5],[-.5,.5,.3],[.5,.75,.5]]}};
  assert.deepEqual(stripMidline(strip),[{x:10,y:4,z:40},{x:10,y:5.25,z:58}]);
  assert.throws(()=>stripMidline({...strip,yaw:90}),{code:'ERR_ASSERTION'});
});

test('a taper keeps intermediate offsets in its path, and rejects an incomplete row',()=>{
  const strip={yaw:0,position:[0,0,0],size:[10,2,20],terrain:{columns:2,
    points:[[-.5,0,-.5],[.1,0,-.5],[-.3,.25,0],[.3,.75,0],[-.1,1,.5],[.5,1,.5]]}};
  assert.deepEqual(stripMidline(strip),[{x:-2,y:0,z:-10},{x:0,y:1,z:0},{x:2,y:2,z:10}]);
  strip.terrain.points.pop();
  assert.throws(()=>stripMidline(strip),{code:'ERR_ASSERTION'});
});

test('the exit taper identity and lane adjacency cannot substitute for its geometry digest',()=>{
  assert.throws(()=>withExitTaper([],{revision:'f786ff72879b2acc134aae3755ae703cfd0e4f34',
    fixtureId:'south-bay-i5-sr905-outer-lane-taper-v1',sourceAdjacency:[3602,4290],
    patch:{id:'south-bay-i5-sr905-outer-lane-taper-v1'}}),/unexpected exit taper/);
});

test('full BRZ approach crosses the finite upstream edge before the wheel sweep',()=>{
  const apron={position:[0,0,10],size:[4,1,10],terrain:{points:[[-.5,0,0],[.5,0,0]]}};
  const lane={start:{x:0,y:2,z:20},end:{x:0,y:0,z:0}};
  assert.ok(Math.abs(apronApproach(lane,apron).z - 14.24)<1e-9);
  assert.throws(()=>apronApproach({start:{...lane.start,x:3},end:{...lane.end,x:3}},apron),/width/);
});

test('matching release labels do not admit a changed apron to the vehicle fixture',()=>{
  const fitted=[{id:'original'}];
  const report={revision:'f786ff72879b2acc134aae3755ae703cfd0e4f34',
    collisionOverlaySha256:'09c56630774320a0aaeaee809fdc0ecb1e0ecf05619e0a7b4fc32d20e071c7aa',
    navigationOverlaySha256:'bfdf291f13e739fc34660d3c0f8d4f81560fac94b408ee4b7bb1d32c4ca167e0',
    apron:{id:'south-bay-i5-sr905-transition-apron-v1'}};
  assert.throws(()=>withTransitionApron(fitted,report),/unexpected transition apron/);
  assert.deepEqual(fitted,[{id:'original'}]);
});

test('feeder poses start a chassis length before the earliest overlap and follow the directed lane',()=>{
  const lane={road:'feeder',start:{x:0,y:0,z:20},end:{x:0,y:2,z:0}};
  const grade={revision:'f786ff72879b2acc134aae3755ae703cfd0e4f34',movement:[3600,4290],freeway:{id:'feeder'},
    collisionOverlaySha256:'09c56630774320a0aaeaee809fdc0ecb1e0ecf05619e0a7b4fc32d20e071c7aa',
    navigationOverlaySha256:'bfdf291f13e739fc34660d3c0f8d4f81560fac94b408ee4b7bb1d32c4ca167e0',
    approachEntries:[{fraction:.8,plan:[0,4]},{fraction:.5,plan:[0,10]}]};
  const path=feederApproach(lane,grade);
  assert.ok(Math.abs(path.control[0].z-14.24)<1e-8);
  assert.ok(Math.abs(path.control[0].y-.576)<1e-8);
  assert.deepEqual(path.control[1],lane.end);
  assert.deepEqual(path.control,path.candidate);
  grade.approachEntries[1].plan=[0,12];
  assert.throws(()=>feederApproach(lane,grade),/outside feeder/);
});

test('upright BRZ can pass a recovery ray while the tire cannot reach at full droop',()=>{
  assert.equal(droopMarginM(0,0),.065);
  assert.equal(droopMarginM(-.065,0),0);
  assert.ok(supported({toi:3,normalY:1,y:4.9},5));
  assert.ok(Math.abs(droopMarginM(4.9,5) + .035) < 1e-12);
});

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

test('a profiled handoff requires the pinned road overlay contents',()=>{
  const profile={revision:'f786ff72879b2acc134aae3755ae703cfd0e4f34',
    candidateId:'south-bay-i5-sr905-profiled-navigation-v2',
    collisionReplacementsSha256:'09c56630774320a0aaeaee809fdc0ecb1e0ecf05619e0a7b4fc32d20e071c7aa',
    navigationOverlaySha256:'bfdf291f13e739fc34660d3c0f8d4f81560fac94b408ee4b7bb1d32c4ca167e0',
    overlay:{replaceLanes:[]}};
  assert.throws(()=>incomingRampChord({lanes:[]},profile),{code:'ERR_ASSERTION'});
});
test('a different turn footprint cannot be replayed under the earlier arc identity',async()=>{
  await assert.rejects(probeEarlyArc('.',{},{
    fixtureId:'south-bay-i5-sr905-early-truck-arc-v1',sourceAdjacency:[3602,4290],rows:[],
  }),/unexpected early truck arc/);
});

test('matched arc pose attributes a low front wheel while the center and three wheels retain support', async () => {
  const R = createRequire(new URL('../../frontend/package.json',import.meta.url))('@dimforge/rapier3d-compat');
  await R.init();
  const world = new R.World({x:0,y:0,z:0});
  function deck(id,x,top,z,hx,hz) {
    const body = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(x,top-.1,z));
    body.userData = {id};
    world.createCollider(R.ColliderDesc.cuboid(hx,.1,hz),body);
  }
  try {
    deck('low landing',0,-.2,0,5,5);
    deck('right and center',.8,0,0,1,4);
    deck('left rear',-.9,0,-1,.25,.8);
    const centers = [{x:0,y:0,z:0},{x:0,y:0,z:.5}];
    world.step();
    const before = probeArcChord(world,R,centers,0,2);
    assert.equal(before.posesBeyondDroop,before.poses);
    assert.deepEqual(Object.values(before.witness.wheels).map(w=>w.hit.id),
      ['low landing','right and center','left rear','right and center']);
    assert.ok(Math.abs(before.witness.wheels.frontMinusX.droopMarginM + .135) < .001);
    deck('taper',-.84,0,1.6,.2,.6);
    world.step();
    const after = probeArcChord(world,R,centers,0,2);
    assert.equal(after.posesBeyondDroop,0);
    assert.equal(after.witness.z,before.witness.z);
    assert.equal(after.witness.wheels.frontMinusX.hit.id,'taper');
    assert.ok(Math.abs(after.witness.chassis.clearanceM-.545)<.001);
  } finally { world.free(); }
});

test('a fitted taper witness rejects substituted IDs and unverified geometry', () => {
  const linear = 'south-bay-i5-sr905-early-taper-arc-v1';
  const fitted = 'south-bay-i5-sr905-support-fit-v1';
  assert.throws(() => verifyTaperWitness({fixtureId:linear,patch:{id:linear}},true), /fixture ID/);
  assert.throws(() => verifyTaperWitness({fixtureId:fitted,patch:{id:linear}},true), /placement ID/);
  assert.throws(() => verifyTaperWitness({fixtureId:fitted,patch:{id:fitted}},true), /geometry/);
});

test('exterior collider appears only inside its translated triangle', async () => {
  const R = createRequire(new URL('../../frontend/package.json',import.meta.url))('@dimforge/rapier3d-compat');
  await R.init();
  const world = new R.World({x:0,y:0,z:0});
  try {
    addExteriorCollider(world, R, {fixtureId:'exterior', exterior:[
      [[1000,3,2000],[1000,3,2004],[1004,3,2000]],
    ]});
    const cast = (x,z) => world.castRay(new R.Ray({x,y:5,z},{x:0,y:-1,z:0}),6,true);
    const hit = cast(1001,2001);
    assert.equal(hit.collider.parent().userData.id, 'exterior');
    assert.ok(Math.abs(hit.toi - 2) < 1e-5);
    assert.equal(cast(1003,2003), null);
  } finally { world.free(); }
});

test('the graded exterior requires its own pinned triangle bytes', () => {
  const fixture = {fixtureId:'south-bay-i5-sr905-graded-edge-v1', exterior:[],
    exteriorSha256:'98aa7221e87f204b7ba711bae6eb3d9bc2bf9a4e7f6ae0c37eab3f8296420f60'};
  assert.throws(() => verifyExteriorFixture(fixture), /exterior revision/);
  fixture.exteriorSha256='5e9082f6d8277e9558a68c5892934f3da1e7d36d37427f56a81e4cf3b798146b';
  assert.throws(() => verifyExteriorFixture(fixture), /exterior geometry/);
});

test('stock BRZ on the pinned terminal partition and its graded control', {
  skip: process.env.AVENSKY_TERMINAL_INPUTS ? false : 'requires three generated road fixtures',
}, async () => {
  const {readFileSync} = await import('node:fs');
  const {join} = await import('node:path');
  const {partitionWitnesses} = await import('./brz-receiver-support.mjs');
  const inputs = ['early-arc.json','graded-edge.json','terminal-partition.json'].map(name =>
    JSON.parse(readFileSync(join(process.env.AVENSKY_TERMINAL_INPUTS,name))));
  const result = await partitionWitnesses(...inputs);
  for (const [i, before] of result.control.entries()) {
    const after = result.candidate[i];
    assert.deepEqual([after.chord,after.i,after.x,after.z],[before.chord,before.i,before.x,before.z]);
    for (const pose of [before,after]) assert.ok(Object.values(pose.wheels).every(w => w.hit));
  }
  const [clearance, extension] = result.candidate;
  assert.ok(result.control[0].chassis.clearanceM > .44);
  assert.deepEqual(clearance.chassis,{clearanceM:0,owner:'widening'});
  assert.ok(Object.values(clearance.wheels).every(w => w.droopMarginM > 0));
  assert.ok(result.control[1].wheels.rearMinusX.droopMarginM > 0);
  assert.ok(Math.abs(extension.wheels.rearMinusX.droopMarginM + .572606) < .001);
  assert.ok(Math.abs(extension.wheels.rearPlusX.droopMarginM + .470718) < .001);
  assert.deepEqual(Object.values(extension.wheels).map(w => w.hit.id),
    ['bi-sr905-west-0','bi-sr905-west-0','widening','widening']);
  const altered = structuredClone(inputs[2]);
  altered.faces[0].owner = 'different-owner';
  await assert.rejects(partitionWitnesses(inputs[0],inputs[1],altered),/faces or owners/);
});

test('fitted approach clears the chassis but exceeds rear wheel reach at both upright poses', {
  skip: process.env.AVENSKY_APPROACH_INPUTS ? false : 'requires four generated approach fixtures',
}, async () => {
  const {readFileSync} = await import('node:fs');
  const {join} = await import('node:path');
  const {partitionWitnesses} = await import('./brz-receiver-support.mjs');
  const inputs=['early-arc','graded-edge','terminal-partition','approach'].map(name=>
    JSON.parse(readFileSync(join(process.env.AVENSKY_APPROACH_INPUTS,name+'.json'))));
  const {control,candidate}=await partitionWitnesses(...inputs);
  const near=(a,b)=>assert.ok(Math.abs(a-b)<.001,`${a} versus ${b} metres`);
  assert.equal(control[0].chassis.clearanceM,0);
  near(control[1].wheels.rearPlusX.droopMarginM,-.470718);
  for (const [i,pose] of candidate.entries()) {
    assert.deepEqual([pose.chord,pose.i,pose.x,pose.z],
      [control[i].chord,control[i].i,control[i].x,control[i].z]);
    const frontOwner=i===0?'widening':'bi-sr905-west-0';
    assert.deepEqual(Object.values(pose.wheels).map(w=>w.hit.id),[frontOwner,frontOwner,'widening','widening']);
    near(pose.chassis.clearanceM,[.396463,.386399][i]);
    near(pose.wheels.rearPlusX.droopMarginM,[-.029941,-.037507][i]);
    assert.ok([pose.wheels.frontMinusX,pose.wheels.frontPlusX,pose.wheels.rearMinusX]
      .every(w=>w.droopMarginM>0));
  }
  const altered=structuredClone(inputs[3]);
  altered.faces[0].vertices[0][1]+=.1;
  await assert.rejects(partitionWitnesses(...inputs.slice(0,3),altered),/unexpected fitted faces/);
});
