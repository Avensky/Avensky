import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {sampleWestTie} from './brz-west-tie.mjs';

test('rejects an unpinned receiver before constructing the physics world', async () => {
  await assert.rejects(sampleWestTie({receiverId:'bi-sr905-west-0'}), /unexpected west tie/);
});

const input = process.env.AVENSKY_WEST_TIE_INPUT;
test('pinned BRZ section distinguishes central clearance from the retained receiver contact', {
  skip: input ? false : 'requires generated road fixture in AVENSKY_WEST_TIE_INPUT',
}, async () => {
  const fixture = JSON.parse(readFileSync(input, 'utf8'));
  const {centered, inset035} = await sampleWestTie(fixture);
  for (const wheel of Object.values(centered.wheels)) assert.equal(wheel.hit.id, fixture.fixtureId);
  assert.ok(Math.abs(centered.chassis.clearanceM - .366) < .002);
  assert.ok(centered.wheels.rearMinusX.droopMarginM < 0);
  assert.ok(centered.wheels.rearPlusX.droopMarginM < 0);
  assert.equal(inset035.chassis.owner, fixture.receiverId);
  assert.equal(inset035.chassis.clearanceM, 0);
  assert.equal(inset035.wheels.frontMinusX.hit.id, fixture.fixtureId);
  assert.equal(inset035.wheels.frontPlusX.hit.id, fixture.receiverId);
  assert.equal(inset035.wheels.rearMinusX.hit.id, fixture.fixtureId);
  assert.equal(inset035.wheels.rearPlusX.hit, null);
});

const protectedInput = process.env.AVENSKY_PROTECTED_WEST_INPUT;
const sourceRoot = process.env.AVENSKY_WEST_SOURCE;
test('surrounding terrain limits rear suspension reach on both west tie fixtures', {
  skip: input && protectedInput && sourceRoot ? false : 'requires both west fixtures and pinned source',
}, async () => {
  const load = path => JSON.parse(readFileSync(path, 'utf8'));
  const prior = await sampleWestTie(load(input),sourceRoot);
  const candidate = await sampleWestTie(load(protectedInput),sourceRoot);
  // The installed baseline must stay identical before and after changing the fixture.
  for (const pose of ['centered','inset035']) {
    assert.deepEqual(candidate.installed[pose],prior.installed[pose]);
    assert.equal(candidate.replacement[pose].x,prior.replacement[pose].x);
    assert.equal(candidate.replacement[pose].z,prior.replacement[pose].z);
  }
  const before = prior.replacement.inset035, after = candidate.replacement.inset035;
  assert.equal(before.chassis.clearanceM,0);
  assert.ok(Math.abs(after.chassis.clearanceM-.30136)<.002);
  for (const pose of [before,after]) {
    assert.equal(pose.chassis.owner,'bi-sr905-west-0');
    assert.equal(pose.wheels.rearPlusX.hit.id,'binational-land-16-38');
    assert.ok(pose.wheels.rearPlusX.droopMarginM < -2.3);
  }
  assert.ok(Math.abs(after.wheels.rearPlusX.droopMarginM+2.428)<.002);
  const {entry,entryBackward,entryForward} = candidate.replacement;
  assert.equal(entry.center.id,'binational-land-16-38');
  assert.equal(entryForward.center.id,'bi-sr905-west-0');
  assert.equal(entryBackward.center.id,'bi-i5-0-1');
  assert.equal(entryBackward.chassis.owner,'bi-sr905-west-0');
  assert.equal(entryBackward.chassis.clearanceM,0);
});
