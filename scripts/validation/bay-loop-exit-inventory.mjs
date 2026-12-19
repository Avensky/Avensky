import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

// These are lane indices on one pinned graph, not a discovery rule.
export const world = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const witnesses = [
  { road: 'bi-i5-1-0', feeders: [3624, 3625, 3626], branch: 4922,
    destination: 'bin-ib-palm-0', through: [10748, 10749, 10750],
    mainline: 'south-bay-i5-link-south-north-0-80' },
  { road: 'bi-i5-3-0', feeders: [3633, 3634, 3635], branch: 4865,
    destination: 'bin-downtown-feeder-1', through: [10577, 10578, 10579],
    mainline: 'south-bay-i5-link-north-south-0-31' },
];

export function reviewBayLoopBranches(receipt) {
  const bytes = execFileSync('git', ['show', world + ':avenlab-server/src/assets/navigation/binational_practice.json'],
    { maxBuffer: 16 * 1024 * 1024 });
  const graph = JSON.parse(bytes);
  const digest = createHash('sha256').update(bytes).digest('hex');
  assert.equal(digest, '361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f');
  assert.equal(receipt.navigationSha256, digest);
  assert.equal(graph.map_id, 'binational_practice');
  assert.equal(receipt.worldId, graph.map_id);
  assert.equal(receipt.revision, world);
  assert.equal(receipt.fixtureId, 'binational-practice-freeway-exit-signage-audit-v1');
  assert.equal(receipt.candidateCount, receipt.exits.length);
  const missing = [];
  for (const witness of witnesses) {
    const branch = graph.lanes[witness.branch];
    assert.equal(branch.road, witness.destination);
    for (const [i, index] of witness.feeders.entries()) {
      const feeder = graph.lanes[index];
      const through = graph.lanes[witness.through[i]];
      assert.equal(feeder.road, witness.road);
      assert.equal(through.road, witness.mainline);
      for (const lane of [branch, through]) {
        assert.equal(lane.mode, 'road');
        assert.equal(lane.from, feeder.to);
        assert.notEqual(lane.to, feeder.from);
      }
      assert.equal(feeder.mode, 'road');
      assert.ok(feeder.next.includes(witness.branch) && feeder.next.includes(witness.through[i]));
      const included = receipt.exits.some(exit => exit.sourceRoad === feeder.road &&
        exit.fromNode === feeder.from && exit.branchNode === feeder.to && exit.rampRoad === branch.road &&
        exit.feederLaneIndices.includes(index) && exit.rampLaneIndices.includes(witness.branch));
      if (!included) missing.push({ from: index, to: witness.branch, road: branch.road });
    }
  }
  return { world, navigationSha256: digest, missing };
}

if (import.meta.main) {
  const report = reviewBayLoopBranches(JSON.parse(readFileSync(0, 'utf8')));
  console.log(JSON.stringify(report, null, 2));
  if (report.missing.length) process.exitCode = 1;
}
