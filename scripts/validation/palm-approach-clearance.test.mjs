import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { world } from './bay-loop-exit-inventory.mjs';

const producer = '1fb33281b629a2b25ff16337b269f8e23d584900';
const read = ref => execFileSync('git', ['show', ref], { maxBuffer: 16 * 1024 * 1024 });
const bytes = read(world + ':avenlab-server/src/assets/navigation/binational_practice.json');
assert.equal(createHash('sha256').update(bytes).digest('hex'),
  '361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f');
const graph = JSON.parse(bytes);
const source = read(producer + ':frontend/scripts/freeway-exit-signage.mjs');
const { signageAudit } = await import('data:text/javascript;base64,' + source.toString('base64'));
const inventory = signageAudit(graph);

function approach(index) {
  const rows = inventory.exits.filter(exit => exit.rampLaneIndices.includes(4922) && exit.feederLaneIndices.includes(index));
  assert.equal(rows.length, 1);
  return rows[0];
}

test('Palm 4922 begins ahead of one I-5 approach and behind the other', () => {
  const ramp = graph.lanes[4922];
  for (const [first, expected] of [[3624, 10.96], [10745, -1.95]]) {
    const feeders = approach(first).feederLaneIndices;
    assert.deepEqual(feeders, [first, first + 1, first + 2]);
    for (const index of feeders) {
      const lane = graph.lanes[index];
      assert.ok(lane.next.includes(4922));
      assert.equal(lane.to, ramp.from);
      const dx = lane.end.x - lane.start.x, dz = lane.end.z - lane.start.z;
      const along = ((ramp.start.x - lane.end.x) * dx + (ramp.start.z - lane.end.z) * dz) / Math.hypot(dx, dz);
      assert.ok(Math.abs(along - expected) < 0.01, 'lane ' + index + ' along-approach offset ' + along);
    }
  }
});

test('directed placement receipt and forward arrow eligibility must both pass', () => {
  const forward = approach(3624), backward = approach(10745);
  function review(exit, lane, receiptExit, receiptLane) {
    const clearanceReceipt = { revision: world, exitId: receiptExit.id, arrowLaneIndices: [receiptLane],
      evidenceSha256: createHash('sha256').update('synthetic binding control').digest('hex') };
    const registry = { [exit.id]: { access: 'public', exitNumber: 'fixture', destinations: ['Fixture'],
      routeDirections: ['Fixture'], arrowLaneIndices: [lane], exitOnly: false, clearanceReceipt } };
    return signageAudit(graph, registry, world).exits.find(row => row.id === exit.id).blockers;
  }
  assert.deepEqual(review(forward, 3624, forward, 3624), []);
  assert.deepEqual(review(forward, 3624, backward, 3624), ['unbound-placement-clearance-receipt']);
  assert.deepEqual(review(forward, 3624, forward, 3625), ['unbound-placement-clearance-receipt']);
  assert.deepEqual(review(backward, 10745, backward, 10745), ['ramp-entry-points-back-along-approach']);
});
