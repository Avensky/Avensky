import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {exitWitnessSha256,measureSharedExit,sweepCorner} from './brz-shared-exit.mjs';

test('fixed three-point turn distinguishes steering room from wheel support', () => {
  const start = {x:0,z:-1}, center = {x:0,z:0}, end = {x:1,z:0};
  const flat = () => ({id:'flat',y:3});
  const limited = sweepCorner(start,center,end,flat);
  assert.equal(limited.poses.length,19);
  assert.equal(limited.supportedPoses,19);
  assert.equal(limited.withinDroopPoses,19);
  assert.equal(limited.fillet.fitsBetweenNeighbors,false);
  assert.ok(Math.abs(limited.fillet.neededTangentM-limited.fillet.fullLockRadiusM) < 1e-12);
  const long = sweepCorner({x:0,z:-4},center,{x:4,z:0},flat);
  assert.equal(long.fillet.fitsBetweenNeighbors,true);
  const gap = sweepCorner(start,center,end,(x,z) => x === 0 && z === 0 ? flat() : null);
  assert.equal(gap.supportedPoses,0);
  assert.equal(gap.withinDroopPoses,0);
  assert.equal(gap.minimum,null);
  const step = sweepCorner(start,center,end,(x,z) => ({id:'step',y:x === 0 && z === 0 ? 3 : 2.9}));
  assert.equal(step.supportedPoses,19);
  assert.equal(step.withinDroopPoses,0);
});

test('stock BRZ nominal support and full-lock turn at the two pinned I-5 exits', async () => {
  assert.ok(process.env.BRZ_EXITS && process.env.BRZ_SOURCE,'set BRZ_EXITS and BRZ_SOURCE per the checkpoint');
  const receipt = JSON.parse(readFileSync(process.env.BRZ_EXITS,'utf8'));
  const measured = await measureSharedExit(receipt,process.env.BRZ_SOURCE);
  const {cases} = measured;
  assert.equal(measured.exitWitnessSha256,
    '64d4971e632c5ad3470da5efa0cf68cfddac0d36deb179594381ae15955018d1');
  const [sharp, comparison] = cases;
  assert.deepEqual(cases.map(c => [c.to,c.vertex,c.poses.length,c.supportedPoses,c.withinDroopPoses]),
    [[3608,1,20,20,20],[3606,3,5,5,5]]);
  assert.ok(cases.every(c => c.poses.every(p => p.contacts.length === 4)));
  assert.ok(Math.abs(sharp.minimum.marginM-.022528852) < 1e-8);
  assert.ok(Math.abs(comparison.minimum.marginM-.023358715) < 1e-8);
  assert.deepEqual(cases.map(c => c.fillet.fitsBetweenNeighbors),[false,true]);
  assert.ok(Math.abs(sharp.fillet.neededTangentM-3.878860422) < 1e-8);
  assert.ok(Math.abs(sharp.fillet.availableTangentM-.876216019) < 1e-8);
  await assert.rejects(measureSharedExit({...receipt,worldId:'different'},process.env.BRZ_SOURCE),
    /road exit receipt changed/);
  const changed = structuredClone(receipt);
  changed.exits.find(row => row.from === 4291 && row.to === 3608).points[1].x += .001;
  assert.notEqual(exitWitnessSha256(changed),measured.exitWitnessSha256);
});
