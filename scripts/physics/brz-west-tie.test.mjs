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
