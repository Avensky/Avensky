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

test('manual OFF, INT, LO and HI work independently of rainfall', () => {
  const modes = [0, 1, 2, 3].map(mode => {
    const glass = new Windshield();
    glass.step(15, 1, mode, false, false);
    glass.step(15.2, 1, mode, false, false);
    return glass;
  });
  assert.equal(modes[0].sweep, 0);
  assert.ok(modes[0].levels.every(v => v > 0));
  assert.equal(modes[1].sweep, modes[2].sweep, 'INT uses a complete LO-speed sweep before its dwell');
  assert.ok(modes[2].sweep < modes[3].sweep);
  const glass = modes[0];
  glass.step(15.5, 1, 0, false, true);
  assert.ok(glass.sweep > 0);
  glass.step(16.1, 1, 0, false, true);
  assert.equal(glass.sweep, 0, 'a held status bit must not retrigger a single wipe');
});

test('INT waits at park for the selected interval and LO keeps wiping', () => {
  const intermittent = new Windshield(), low = new Windshield();
  for (const [glass, mode] of [[intermittent, 1], [low, 2]]) {
    glass.step(0, 0, mode, false, false, 3);
    glass.step(.65, 0, mode, false, false, 3);
    assert.equal(glass.sweep, 1);
    glass.step(1.3, 0, mode, false, false, 3);
    assert.equal(glass.sweep, 0);
    glass.step(1.55, 0, mode, false, false, 3);
  }
  assert.equal(intermittent.sweep, 0);
  assert.ok(low.sweep > 0);
  for (const time of [2.3, 3.3, 4.3]) {
    intermittent.step(time, 0, 1, false, false, 3);
    assert.equal(intermittent.sweep, 0);
  }
  intermittent.step(4.55, 0, 1, false, false, 3);
  assert.ok(intermittent.sweep > 0);

  const short = new Windshield();
  for (const time of [0, .65, 1.3, 2.3, 3.3]) short.step(time, 0, 1, false, false, 2);
  short.step(3.55, 0, 1, false, false, 2);
  assert.ok(short.sweep > 0, 'the interval ring changes the parked dwell');
});

test('speed changes latch until park and carry leftover seconds into the new speed', () => {
  const glass = new Windshield();
  glass.step(0, 1, 2, false, false);
  glass.step(.2, 1, 2, false, false);
  const previous = glass.sweep;
  glass.step(.2, 1, 3, false, false);
  assert.equal(glass.sweep, previous, 'a control change cannot move a blade on a stalled frame');
  glass.step(.65, 1, 3, false, false);
  assert.equal(glass.sweep, 1, 'the original LO duration still reaches its reversal at .65 seconds');
  glass.step(1.5, 1, 3, false, false);
  assert.ok(Math.abs(glass.sweep - .5) < 1e-6, '.2 seconds of the next HI pass follow the complete 1.3 second LO pass');
});

test('OFF at any phase completes the outward stroke and return before parking', () => {
  for (const stopAt of [.02, .39, .4, .41, .79]) {
    const glass = new Windshield();
    glass.step(0, 1, 3, false, false);
    glass.step(stopAt, 1, 3, false, false);
    const previous = glass.sweep;
    glass.step(stopAt, 0, 0, false, false);
    assert.equal(glass.sweep, previous);
    glass.step(stopAt + .005, 0, 0, false, false);
    assert.ok(glass.sweep > 0 && glass.active, `OFF at ${stopAt} must retain the latched pass`);
    glass.step(.8, 0, 0, false, false);
    assert.equal(glass.sweep, 0);
    assert.equal(glass.active, false);
    glass.step(1, 0, 0, false, false);
    assert.equal(glass.sweep, 0);
  }
});

test('shelter and auto-rain threshold changes cannot restart a moving pass', () => {
  const glass = new Windshield();
  glass.step(0, 1, null, false, false);
  for (const [time, rain] of [[.15, 1], [.2, 0], [.3, .01], [.4, 1], [.5, 0]]) {
    glass.step(time, rain, null, false, false);
    assert.ok(Math.abs(glass.sweep - (.5 - .5 * Math.cos(2 * Math.PI * time / .8))) < 1e-6);
  }
  glass.step(.8, 0, null, false, false);
  assert.equal(glass.sweep, 0);
  assert.equal(glass.active, false);
});

test('MIST is a single complete pass per press, including a held status bit', () => {
  const glass = new Windshield();
  glass.step(0, 0, 0, false, false);
  glass.step(.2, 0, 0, false, true);
  assert.ok(glass.sweep > 0);
  glass.step(.85, 0, 0, false, true);
  assert.equal(glass.sweep, 0);
  glass.step(1.05, 0, 0, false, true);
  assert.equal(glass.sweep, 0);
  glass.step(1.2, 0, 0, false, false);
  glass.step(1.3, 0, 0, false, true);
  assert.ok(glass.sweep > 0, 'a new press requests another pass');
  glass.step(2.05, 0, 0, false, true);
  assert.equal(glass.sweep, 0);
});

test('washer stays active while held and completes two post-release passes', () => {
  const glass = new Windshield();
  glass.step(0, 0, 0, false, false);
  glass.step(.2, 0, 0, true, true);
  assert.ok(glass.water > 0);
  const previous = glass.sweep;
  glass.step(.2, 0, 0, true, true);
  assert.equal(glass.sweep, previous);
  glass.step(.85, 0, 0, true, true);
  assert.equal(glass.sweep, 0);
  glass.step(1.05, 0, 0, true, true);
  assert.ok(glass.sweep > 0, 'holding the washer keeps wiping beyond the first cycle');
  glass.step(1.1, 0, 0, false, false);
  glass.step(1.7, 0, 0, false, false);
  assert.equal(glass.sweep, 0, 'the pass in progress finishes first');
  glass.step(1.9, 0, 0, false, false);
  assert.ok(glass.sweep > 0, 'first post-release pass');
  glass.step(2.55, 0, 0, false, false);
  assert.equal(glass.sweep, 0);
  glass.step(2.75, 0, 0, false, false);
  assert.ok(glass.sweep > 0, 'second post-release pass');
  glass.step(3.4, 0, 0, false, false);
  glass.step(3.6, 0, 0, false, false);
  assert.equal(glass.sweep, 0);
});

test('washer requests do not retime a manual pass already in motion', () => {
  const glass = new Windshield();
  glass.step(0, 0, 2, false, false);
  glass.step(.2, 0, 2, false, false);
  glass.step(.65, 0, 2, true, true);
  assert.equal(glass.sweep, 1, 'the LO pass keeps its original reversal time');
  glass.step(1.3, 0, 0, true, true);
  assert.equal(glass.sweep, 0);
  glass.step(1.5, 0, 0, true, true);
  assert.ok(glass.sweep > 0, 'washer continues after the complete manual pass');
});

test('stalled, backward and resumed presentation clocks never reset a running pass', () => {
  const glass = new Windshield();
  glass.step(0, 1, 3, false, false);
  glass.step(.2, 1, 3, false, false);
  const previous = { sweep: glass.sweep, water: glass.water, levels: [...glass.levels] };
  for (const time of [.2, .19, .2]) {
    glass.step(time, 0, 0, false, false);
    assert.equal(glass.sweep, previous.sweep);
    assert.equal(glass.water, previous.water);
    assert.deepEqual([...glass.levels], previous.levels);
  }
  glass.step(.3, 1, 3, false, false);
  assert.ok(Math.abs(glass.sweep - (.5 - .5 * Math.cos(2 * Math.PI * .3 / .8))) < 1e-6);
  glass.step(10, 1, 3, false, false);
  assert.equal(glass.sweep, 1, 'a long resume advances the current pass without a jump to park');
  glass.step(10.1, 0, 0, false, false);
  assert.ok(glass.sweep > 0 && glass.sweep < 1);
  glass.step(10.4, 0, 0, false, false);
  assert.equal(glass.sweep, 0);
  glass.reset();
  glass.step(0, 0, 0, false, false);
  assert.equal(glass.water, 0, 'a deliberately new timeline starts with fresh glass');
  assert.equal(glass.sweep, 0);
});
