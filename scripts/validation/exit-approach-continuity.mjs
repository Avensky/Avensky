import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const navPath = 'avenlab-server/src/assets/navigation/binational_practice.json';
const approachKey = (road, from, to) => JSON.stringify([road, from, to]);

// Start from Road Integration's discovered exits. Include parallel approach
// lanes even when the producer correctly omits them from its ramp feeders.
export function reviewApproaches(lanes, exits) {
  const approaches = new Map();
  for (const exit of exits) {
    const key = approachKey(exit.sourceRoad, exit.fromNode, exit.branchNode);
    if (!approaches.has(key)) {
      approaches.set(key, { road: exit.sourceRoad, from: exit.fromNode, to: exit.branchNode,
        exitIds: [], lanes: [] });
    }
    approaches.get(key).exitIds.push(exit.id);
  }

  const incoming = new Map();
  for (const [index, lane] of lanes.entries()) {
    if (lane.mode !== 'road') continue;
    for (const next of lane.next) {
      if (!incoming.has(next)) incoming.set(next, []);
      incoming.get(next).push(index);
    }
  }

  for (const [index, lane] of lanes.entries()) {
    const approach = approaches.get(approachKey(lane.road, lane.from, lane.to));
    if (lane.mode !== 'road' || !approach) continue;
    const predecessors = (incoming.get(index) ?? []).filter(i => lanes[i].to === lane.from);
    const successors = lane.next.filter(i => lanes[i]?.mode === 'road' && lanes[i].from === lane.to);
    approach.lanes.push({ index, predecessors, successors });
  }

  const arrivalsWithoutExit = [];
  for (const approach of approaches.values()) {
    assert.ok(approach.lanes.length, `no source lanes at ${approach.road} ${approach.from}>${approach.to}`);
    for (const lane of approach.lanes) {
      if (lane.predecessors.length && !lane.successors.length) arrivalsWithoutExit.push(lane.index);
    }
  }
  return { approaches: [...approaches.values()], arrivalsWithoutExit };
}

export function reviewRevision(revision, receipt) {
  assert.match(revision, /^[0-9a-f]{40}$/);
  assert.equal(receipt.revision, revision);
  assert.equal(receipt.worldId, 'binational_practice');
  assert.equal(receipt.fixtureId, 'binational-practice-freeway-exit-signage-audit-v1');
  const bytes = execFileSync('git', ['show', revision + ':' + navPath], { maxBuffer: 64 * 1024 * 1024 });
  const navigationSha256 = createHash('sha256').update(bytes).digest('hex');
  assert.equal(receipt.navigationSha256, navigationSha256);
  const navigation = JSON.parse(bytes);
  assert.equal(navigation.map_id, receipt.worldId);
  assert.ok(receipt.exits.length > 0);
  assert.equal(receipt.candidateCount, receipt.exits.length);
  return { revision, navigationSha256, ...reviewApproaches(navigation.lanes, receipt.exits) };
}

if (import.meta.main) {
  const review = reviewRevision(process.argv[2], JSON.parse(readFileSync(0, 'utf8')));
  console.log(JSON.stringify(review, null, 2));
  if (review.arrivalsWithoutExit.length) process.exitCode = 1;
}
