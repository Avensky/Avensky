import assert from "node:assert/strict";
import test from "node:test";
import { appItemCatalog } from "../frontend/src/assets/appItemCatalog.ts";
import { objectInventory } from "./world-object-check.mjs";

test("every shared catalog item and kit reference survives the inventory export", () => {
  const { items, placements, counts } = JSON.parse(JSON.stringify(objectInventory()));
  assert.deepEqual(items.map(i => i.id), appItemCatalog().map(i => i.id));
  const ids = new Set(items.map(i => i.id));
  assert.equal(ids.size, counts.entries);
  assert.ok(placements.length > 0);
  for (const member of placements) {
    assert.ok(ids.has(member.item));
    assert.ok([...member.position, member.yaw].every(Number.isFinite));
  }
  assert.ok(items.some(i => i.sourceNode && i.lods?.length));
  assert.ok(items.some(i => i.texture?.source === "gray-house"));
  for (const item of items) {
    assert.ok(item.bindings.length);
    if (item.kind === "finish") assert.ok(item.bindings.every(b => b.collision === "inherit-host"));
    for (const shape of item.colliderRoles ?? []) {
      assert.deepEqual(Object.keys(shape).sort(), ["role", "triangles"]);
      assert.ok(Number.isInteger(shape.triangles));
    }
  }
});
