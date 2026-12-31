import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { reviewBayLoopBranches, world } from './bay-loop-exit-inventory.mjs';

const producer = 'd5b9a409a841b33b69df73c57eda9b297ee64c20';
const read = ref => execFileSync('git', ['show', ref], { maxBuffer: 16 * 1024 * 1024 });
const moduleBytes = read(producer + ':frontend/scripts/freeway-exit-signage.mjs');
const { auditRevision } = await import('data:text/javascript;base64,' + moduleBytes.toString('base64'));
const receipt = auditRevision(world);
const graph = JSON.parse(read(world + ':avenlab-server/src/assets/navigation/binational_practice.json'));
const direction = lane => Math.atan2(lane.end.z - lane.start.z, lane.end.x - lane.start.x);

test('both I-5 approaches to Palm and Downtown retain every branch and through lane', () => {
  assert.deepEqual(reviewBayLoopBranches(receipt).missing, []);
  for (const [firstFeeder, branchIndex, firstThrough] of [
    [3624, 4922, 10748], [10745, 4922, 3627],
    [3633, 4865, 10577], [10688, 4865, 3630],
  ]) {
    const approach = graph.lanes[firstFeeder];
    const branch = graph.lanes[branchIndex];
    const matches = receipt.exits.filter(exit => exit.sourceRoad === approach.road &&
      exit.fromNode === approach.from && exit.branchNode === approach.to && exit.rampRoad === branch.road);
    assert.equal(matches.length, 1);
    const [exit] = matches;
    assert.deepEqual(exit.feederLaneIndices, [firstFeeder, firstFeeder + 1, firstFeeder + 2]);
    assert.deepEqual(exit.rampLaneIndices, [branchIndex]);
    assert.equal(exit.laneDrop, false);
    assert.deepEqual(exit.exitOnlyLaneIndices, []);
    assert.equal(exit.exitOnlyPanel, false);
    assert.equal(exit.rampEntries.length, 3);
    for (let offset = 0; offset < 3; offset++) {
      const index = firstFeeder + offset;
      const feeder = graph.lanes[index];
      assert.ok(feeder.next.includes(branchIndex) && feeder.next.includes(firstThrough + offset));
      assert.equal(graph.lanes[firstThrough + offset].from, feeder.to);
      assert.equal(branch.from, feeder.to);
      assert.ok(exit.throughLaneIndices.includes(firstThrough + offset));
      const entry = exit.rampEntries.find(row => row.feederLane === index && row.rampLane === branchIndex);
      const turn = Math.abs(direction(branch) - direction(feeder));
      const degrees = Math.min(turn, 2 * Math.PI - turn) * 180 / Math.PI;
      assert.ok(entry && Math.abs(entry.headingDegrees - degrees) < 1e-7, 'entry heading for ' + index);
      console.log(index + ' -> ' + branchIndex + ' heading ' + degrees.toFixed(2) + ' deg');
    }
  }
});
