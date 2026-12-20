import assert from 'node:assert/strict';
import test from 'node:test';
import {execFileSync} from 'node:child_process';
import {hillcrestNavigation} from './hillcrest-profiled-navigation.mjs';
import {longTransition} from './hillcrest-long-transition.mjs';
import {exitChord} from './i5-sr905-shared-landing.mjs';

test('both directed carriageways follow the fitted triangles and retain their original successors', t => {
  const fit = longTransition({fitOutlet:true});
  const {revision,overlay,chains,status,handoffs,collisionOverlaySha256} = hillcrestNavigation();
  assert.equal(collisionOverlaySha256,fit.overlaySha256);
  const graph = JSON.parse(execFileSync('git',['show',revision+':avenlab-server/src/assets/navigation/binational_practice.json'],{maxBuffer:32e6}));
  const lanes = [...graph.lanes,...overlay.appendLanes];
  for (const {laneIndex,lane} of overlay.replaceLanes) lanes[laneIndex] = lane;
  const visited = new Set();
  let maxResidualM = 0;
  for (const {sourceLane,laneIndices,road} of chains) {
    const original = graph.lanes[sourceLane];
    const support = fit.patches.find(p => p.id === road);
    assert.equal(laneIndices[0],sourceLane);
    assert.equal(lanes[sourceLane].from,original.from);
    const last = lanes[laneIndices.at(-1)];
    assert.equal(last.to,original.to);
    assert.deepEqual(last.next,original.next);
    for (const axis of ['x','z']) {
      assert.ok(Math.abs(lanes[sourceLane].start[axis]-original.start[axis]) < 1e-8);
      assert.ok(Math.abs(last.end[axis]-original.end[axis]) < 1e-8);
    }
    for (const [i,index] of laneIndices.entries()) {
      assert.ok(!visited.has(index));
      visited.add(index);
      const segment = lanes[index];
      assert.equal(segment.road,road);
      if (i) {
        const previous = lanes[laneIndices[i-1]];
        assert.equal(previous.to,segment.from);
        assert.deepEqual(previous.end,segment.start);
        assert.deepEqual(previous.next,[index]);
      }
      const chord = exitChord(segment.start,segment.end,[support]);
      assert.ok(chord.uncoveredM < 1e-8);
      for (const interval of chord.intervals) for (const profile of interval.profiles) {
        maxResidualM = Math.max(maxResidualM,Math.abs(profile.startOffsetM),Math.abs(profile.endOffsetM));
      }
    }
  }
  assert.equal(visited.size,chains.length+overlay.appendLanes.length);
  assert.ok(maxResidualM < 1e-6);
  t.diagnostic('Maximum absolute GPS-to-triangle offset (m): '+maxResidualM);
  assert.equal(status,'blocked-successor-height-review');
  assert.deepEqual(handoffs.filter(row => row.increaseM > 1e-8).map(row => [row.from,row.to]),[[4878,4880],[4881,4879]]);
});
