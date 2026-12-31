import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { upgradeGroups, upgradeArt } from "../src/game/heroes/upgradeGroups.ts";

const catalog = JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/vehicle-mods.json",import.meta.url)));
for (const [system, groups] of Object.entries(upgradeGroups)) {
  test(`${system} picture groups expose every compatible upgrade exactly once`, () => {
    const expected = Object.keys(catalog).filter(id => catalog[id].systems.includes(system));
    assert.deepEqual(groups.flatMap(group => group.parts).sort(), expected.sort());
    assert.equal(new Set(groups.map(group => group.id)).size, groups.length);
    for (const group of groups) {
      assert.ok(group.parts.length > 0 && group.parts.length <= 4);
      assert.ok(upgradeArt[group.id] >= 0 && upgradeArt[group.id] < 9);
      if (system !== "road") assert.equal(group.detail, undefined);
    }
  });
}
