import test from 'node:test';
import assert from 'node:assert/strict';
import { Windshield, automaticPeriod } from '../src/effects/windshield.ts';

test('automatic wipers speed up in a storm, clear only the passed arc and park under cover', () => {
  assert.equal(automaticPeriod(0), 0);
  assert.ok(automaticPeriod(1) < automaticPeriod(.58));
  const glass = new Windshield();
  glass.step(0, 1, null, false, false);
  glass.step(.2, 1, null, false, false);
  assert.ok(Math.abs(glass.sweep - .5) < .001);
  assert.equal(glass.levels[28], 0);
  assert.ok(glass.levels[100] > 120);
  glass.step(.5, 1, null, false, false);
  assert.equal(glass.levels.at(-1), 0, 'crossing the reversal still clears the tip');
  assert.ok(glass.levels[28] > 0, 'fresh drops accumulate behind the blade');
  glass.step(.6, 0, null, false, false);
  assert.ok(glass.sweep > 0, 'entering a tunnel finishes the current stroke');
  for (let t = 1; t < 5; t += .5) glass.step(t, 0, null, false, false);
  assert.equal(glass.sweep, 0);
  assert.equal(glass.water, 0);
});

test('manual OFF, LOW, MID, HIGH and a confirmed single wipe work independently of rainfall', () => {
  const modes = [0, 1, 2, 3].map(mode => {
    const glass = new Windshield();
    glass.step(15, 1, mode, false, false);
    glass.step(15.2, 1, mode, false, false);
    return glass;
  });
  assert.equal(modes[0].sweep, 0);
  assert.ok(modes[0].levels.every(v => v > 0));
  assert.ok(modes[1].sweep < modes[2].sweep && modes[2].sweep < modes[3].sweep);
  const glass = modes[0];
  glass.step(15.5, 1, 0, false, true);
  assert.ok(glass.sweep > 0);
  glass.step(16.1, 1, 0, false, true);
  assert.equal(glass.sweep, 0, 'a held status bit must not retrigger a single wipe');
});

test('washer wets dry glass and leaves a return cycle, with no motion on a stalled clock', () => {
  const glass = new Windshield();
  glass.step(0, 0, 0, false, false);
  glass.step(.2, 0, 0, true, true);
  assert.ok(glass.water > 0);
  const previous = glass.sweep;
  glass.step(.2, 0, 0, true, true);
  assert.equal(glass.sweep, previous);
  glass.step(.7, 0, 0, false, true);
  glass.step(1.2, 0, 0, false, true);
  assert.ok(glass.sweep > 0);
  glass.step(1.9, 0, 0, false, false);
  assert.equal(glass.sweep, 0);
  glass.step(0, 0, 0, false, false);
  assert.equal(glass.water, 0, 'a new timeline starts with fresh glass');
});
