// Keep extended geometry probes independent of the four suspension results.
import assert from "node:assert/strict";

function checkRay(hit, excluded) {
  if (hit === null) return;
  assert.ok(hit.object === null || (typeof hit.object === "string" && hit.object.length > 0));
  if (excluded) assert.notEqual(hit.object, excluded, "removed collider still present");
  assert.equal(typeof hit.pavement, "boolean");
  assert.ok(Number.isFinite(hit.dropFromGpsM));
}

export function checkWheelTrace(row, poses, removed) {
  const {byWheel, contacts, firstLoss} = row;
  assert.deepEqual(byWheel.map(w => w.wheel).sort(), ["FL", "FR", "RL", "RR"]);
  const expected = contacts.reduce((n, count, grounded) => n + count * (4 - grounded), 0);
  assert.equal(byWheel.reduce((sum, w) => sum + w.misses, 0), expected, "miss count");
  const earliest = [];
  for (const {wheel, misses, first} of byWheel) {
    assert.ok(Number.isSafeInteger(misses) && misses >= 0 && misses <= poses.length - contacts[4]);
    if (misses === 0) {
      assert.equal(first, null);
      continue;
    }
    assert.ok(first && firstLoss && Number.isSafeInteger(first.index));
    assert.ok(first.index >= firstLoss.index && first.index <= poses.length - misses);
    assert.deepEqual(first.pose, poses[first.index].map(Math.fround));
    assert.ok(first.wheelXZ.length === 2 && first.wheelXZ.every(Number.isFinite));
    assert.equal(typeof first.intactGrounded, "boolean");
    checkRay(first.intactRay);
    checkRay(first.ray, row.closed ? removed : undefined);
    if (!row.closed) {
      assert.equal(first.intactGrounded, false);
      assert.deepEqual(first.ray, first.intactRay);
    }
    if (first.index === firstLoss.index) earliest.push(wheel);
  }
  if (!expected) assert.equal(firstLoss, null);
  else {
    assert.ok(earliest.length > 0);
    assert.deepEqual(earliest.sort(), [...firstLoss.lost].sort());
    assert.equal(firstLoss.grounded, 4 - earliest.length);
  }
}
