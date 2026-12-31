import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { reviewBayLoopBranches, world } from './bay-loop-exit-inventory.mjs';

const producer = 'f81160678ed94df925242e7268b1641ab53952e8';
const bytes = execFileSync('git', ['show', producer + ':frontend/scripts/freeway-exit-signage.mjs']);
const { auditRevision } = await import('data:text/javascript;base64,' + bytes.toString('base64'));
const receipt = auditRevision(world);

test('two Bay Loop branches with continuing I-5 lanes are absent from the exit inventory', () => {
  assert.equal(receipt.candidateCount, 27);
  assert.deepEqual(reviewBayLoopBranches(receipt).missing.map(({ from, to }) => [from, to]), [
    [3624, 4922], [3625, 4922], [3626, 4922], [3633, 4865], [3634, 4865], [3635, 4865],
  ]);
});

test('only the matching approach and enumerated feeder receive coverage', () => {
  const exit = { sourceRoad: 'bi-i5-1-0', fromNode: 1166, branchNode: 1167,
    rampRoad: 'bin-ib-palm-0', feederLaneIndices: [3625], rampLaneIndices: [4922] };
  const withExit = entry => ({ ...receipt, candidateCount: receipt.candidateCount + 1, exits: [...receipt.exits, entry] });
  assert.deepEqual(reviewBayLoopBranches(withExit(exit)).missing.map(row => row.from), [3624, 3626, 3633, 3634, 3635]);
  assert.equal(reviewBayLoopBranches(withExit({ ...exit, fromNode: 1167 })).missing.length, 6);
  assert.throws(() => reviewBayLoopBranches({ ...receipt, navigationSha256: 'other' }));
});
