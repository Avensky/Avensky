import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { reviewApproaches, reviewRevision } from './exit-approach-continuity.mjs';

const producer = '15d5d1d04696da7be159b734a91e1658bedb685f';
const world = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';

test('the published inventory omits four parallel lane ends with directed arrivals', async () => {
  const source = execFileSync('git', ['show', producer + ':frontend/scripts/freeway-exit-signage.mjs']);
  const { auditRevision } = await import('data:text/javascript;base64,' + source.toString('base64'));
  const receipt = auditRevision(world);
  const review = reviewRevision(world, receipt);
  assert.equal(review.navigationSha256, '361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f');
  assert.equal(receipt.exits.length, 27);
  assert.equal(review.approaches.length, 25);
  assert.deepEqual(review.arrivalsWithoutExit, [10235, 10236, 10574, 10575]);
  const east = review.approaches.find(a => a.from === 3801 && a.to === 2301);
  const west = review.approaches.find(a => a.from === 3906 && a.to === 1947);
  assert.deepEqual(east.lanes, [
    { index: 10235, predecessors: [10232], successors: [] },
    { index: 10236, predecessors: [10233], successors: [] },
    { index: 10237, predecessors: [10234], successors: [6211, 6268] },
  ]);
  assert.deepEqual(west.lanes, [
    { index: 10574, predecessors: [10571], successors: [] },
    { index: 10575, predecessors: [10572], successors: [] },
    { index: 10576, predecessors: [10573], successors: [5866] },
  ]);
  const movements = receipt.exits.filter(e => [...east.exitIds, ...west.exitIds].includes(e.id));
  assert.equal(movements.length, 3);
  assert.ok(movements.every(e => e.laneDrop));
  assert.throws(() => reviewRevision(world, { ...receipt, navigationSha256: 'stale' }));
});

test('only directed road links at the correct junction continue an arriving lane', () => {
  const lane = (from, to, next, road = 'pilot', mode = 'road') => ({ from, to, next, road, mode });
  const lanes = [lane(0, 1, [1, 2]), lane(1, 2, [3]), lane(1, 2, [4, 5]),
    lane(2, 3, [], 'ramp'), lane(9, 3, [], 'upper'), lane(2, 4, [], 'rail', 'rail'),
    lane(1, 2, [])];
  const exits = [{ id: 'pilot-ramp', sourceRoad: 'pilot', fromNode: 1, branchNode: 2 }];
  assert.deepEqual(reviewApproaches(lanes, exits).arrivalsWithoutExit, [2]);
  lanes[2].next.push(3);
  assert.deepEqual(reviewApproaches(lanes, exits).arrivalsWithoutExit, []);
});
