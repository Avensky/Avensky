import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { atRevision, releaseId, resolveI5Sr905 } from './i5-sr905-road-release.mjs';

const stagedCandidate = 'e6d1551542d539bbd05ad2a8afd8a86578916ca0';
const currentMain = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const fixture = JSON.parse(readFileSync(
  new URL('../tests/fixtures/i5-sr905-road-release.json', import.meta.url)));
const withoutRevisionAndIndices = receipt => ({
  ...receipt,
  sourceRevision: undefined,
  navigationSha256: undefined,
  collisionSha256: undefined,
  movements: receipt.movements.map(({ laneIndex, fromNode, toNode, ...movement }) => movement),
});

test('named I-5/SR-905 control release pins current main and survives array expansion', () => {
  const candidate = atRevision(stagedCandidate), current = atRevision(currentMain);
  assert.equal(current.releaseId, releaseId);
  assert.deepEqual(current, fixture);
  assert.notEqual(candidate.navigationSha256, current.navigationSha256);
  assert.notEqual(candidate.collisionSha256, current.collisionSha256);
  assert.deepEqual(withoutRevisionAndIndices(candidate), withoutRevisionAndIndices(current));
  assert.deepEqual(current.movements.map(movement => movement.laneIndex), [4290, 4291]);
  assert.ok(current.movements.every(movement => movement.supportIds.length === 5));
  assert.deepEqual(current.movements.map(movement => movement.connectionId), [
    `${releaseId}:i5-to-sr905`, `${releaseId}:sr905-to-i5`]);
  assert.ok(current.movements.every(movement =>
    movement.verticalReference.relativeLevelStatus === 'unverified' &&
    movement.verticalReference.fromLevel === null && movement.verticalReference.toLevel === null));
  assert.equal(current.residency.uniqueSupportPlacements, 5);
  assert.equal(current.residency.readerReferences, 12);
  assert.ok(current.routeSets.every(route => route.residencyContractId === current.residency.id));
  assert.equal(current.residency.supportReaders.filter(support =>
    support.readerCells.some(cell => cell.join() !== support.ownerCell.join())).length, 3);
  assert.ok(current.movements.every(movement => Math.abs(movement.authoredGameGradePct) < 3));
  assert.equal(current.acceptance.status, 'blocked-pending-road-evidence');
});

test('release identity changes with elevation and rejects disconnected support contracts', () => {
  const read = path => JSON.parse(execFileSync('git', ['show',
    `${currentMain}:avenlab-server/src/assets/${path}`], { maxBuffer: 64 * 1024 * 1024 }));
  const nav = read('navigation/binational_practice.json');
  const layout = read('blocks/binational_practice_colliders.json').authored_layout;
  const original = resolveI5Sr905(nav, layout);
  const lane = nav.lanes[original.movements[0].laneIndex];
  lane.end.y += 0.25;
  const changed = resolveI5Sr905(nav, layout);
  assert.notEqual(changed.movements[0].id, original.movements[0].id);
  assert.equal(changed.movements[0].connectionId, original.movements[0].connectionId);
  assert.equal(changed.routeSets[0].id, original.routeSets[0].id);
  lane.next = [];
  assert.throws(() => resolveI5Sr905(nav, layout), /does not join/);
  layout.objects.find(object => object.id === 'bi-i5-905-ramp-0').terrain.surface = 'grass';
  assert.throws(() => resolveI5Sr905(nav, layout), /review support source/);
});
