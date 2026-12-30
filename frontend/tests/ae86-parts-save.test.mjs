import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { HeroSaveQueue } from "../src/game/heroes/HeroSaveQueue.ts";
import { initialWheels } from "../src/game/heroes/wheelStudio.ts";
import { SnapshotDecoder } from "../src/net/snapshotDecoder.ts";
import { ae86Choices, ae86Slots, normalizeAe86Parts } from "../src/vehicles/cosmetics/ae86Parts.ts";
import { FACTORY_APPEARANCE, heroAppearanceForSave, normalizeHeroAppearance, useHeroLoadouts } from "../src/vehicles/cosmetics/heroLoadouts.ts";

const paint = { body:"#315052", finish:"satin", metallic:.57, seats:"black", skin:"factory", hoodColor:"#223344" };
const full = { wing:"pandem", skirts:"pandem", fogs:"mesa", hood:"mesa", arches:"pandem" };

test("all 32 donor combinations round trip with stable identity and no factory wire extension", () => {
  assert.deepEqual(ae86Choices, Object.fromEntries(Object.entries(full).map(([slot, donor]) => [slot, [donor]])));
  assert.deepEqual(ae86Slots, Object.keys(full));
  const seen = new Set();
  for (let k = 0; k < 1 << ae86Slots.length; k++) {
    const entries = Object.entries(full).filter((_, i) => (1 << i) & k);
    const choice = Object.fromEntries(entries);
    const wire = heroAppearanceForSave({ ...paint, ae86_parts: choice }, "ae86");
    assert.deepEqual(wire, k ? { ...paint, ae86_parts: choice } : paint);
    const loaded = normalizeHeroAppearance(JSON.parse(JSON.stringify(wire)), "ae86");
    assert.deepEqual(loaded.ae86_parts, choice);
    assert.ok(Object.isFrozen(loaded.ae86_parts));
    assert.equal(normalizeAe86Parts(Object.fromEntries(entries.reverse())), loaded.ae86_parts);
    assert.equal(normalizeHeroAppearance(wire).ae86_parts, loaded.ae86_parts);
    seen.add(loaded.ae86_parts);
  }
  assert.equal(seen.size, 32);
  assert.equal(normalizeHeroAppearance(paint, "ae86").ae86_parts, FACTORY_APPEARANCE.ae86_parts);
});

test("unsupported parts and non-AE86 models revert to stock without dropping legitimate choices", () => {
  for (const vehicle of ["brz", "camaro", "review-trueno-ae86-1985", "review-trueno-ae86-project-d", "review-trueno-ae86-pandem-v1"]) {
    assert.deepEqual(heroAppearanceForSave({ ...paint, ae86_parts:full }, vehicle), paint);
  }
  for (const bad of [null, [], true, "mesa", Object.create(full),
    { wing:"mesa", arches:"stock", skirts:"file.glb", wheels:"pandem", hood:"pandem", fogs:1 }]) {
    assert.deepEqual(heroAppearanceForSave({ ...paint, ae86_parts:bad }, "ae86"), paint);
  }
  const raw = { ...paint, ae86_parts:{ ...full, wing:false, hood:"other", lip:"mesa" }, spoiler:"track" };
  assert.deepEqual(heroAppearanceForSave(raw,"ae86"), { ...paint, ae86_parts:{ skirts:"pandem", fogs:"mesa", arches:"pandem" } });
});

test("the queue preserves unrelated wheels, coalesces edits, and clears only the selected pieces", async () => {
  const sent = [];
  const queue = new HeroSaveQueue(async job => sent.push(job), () => {}, () => {}, 10_000);
  const save = appearance => queue.enqueue({ hero:"ae86", vehicle:"ae86", appearance, makeDefault:false });
  const cache = useHeroLoadouts.getState();
  const base = { ...paint, wheels:initialWheels("ae86") };
  try {
    save({ ...base, ae86_parts:{ fogs:"mesa" } });
    save({ ...base, ae86_parts:full });
    assert.ok(await queue.flush());
    assert.equal(sent.length, 1);
    assert.deepEqual(sent[0].appearance, { ...base, ae86_parts:full });
    cache.adopt("first", "brz", { ae86:sent[0].appearance, brz:sent[0].appearance });
    const { ae86, brz } = useHeroLoadouts.getState().loadouts;
    assert.equal(brz.ae86_parts, FACTORY_APPEARANCE.ae86_parts);
    assert.deepEqual(ae86.ae86_parts, full);
    save({ ...ae86, ae86_parts:{ hood:"mesa" } });
    assert.ok(await queue.flush());
    assert.deepEqual(sent[1].appearance, { ...base, ae86_parts:{ hood:"mesa" } });
    save({ ...ae86, ae86_parts:{} });
    assert.ok(await queue.flush());
    assert.deepEqual(sent[2].appearance, base);
    cache.save("ae86", "ae86", sent[2].appearance, false);
    assert.equal(useHeroLoadouts.getState().defaultHero, "brz");
    assert.equal(useHeroLoadouts.getState().loadouts.ae86.ae86_parts, FACTORY_APPEARANCE.ae86_parts);
    cache.adopt("second");
    assert.equal(useHeroLoadouts.getState().loadouts.ae86, undefined);
  } finally {
    queue.dispose();
    cache.adopt(null);
  }
});

test("local and remote compact snapshots preserve fitted slots and resets on the existing appearance field", () => {
  const fixture = JSON.parse(readFileSync(new URL("./fixtures/compact-snapshot.json", import.meta.url)));
  const decoder = new SnapshotDecoder();
  const key = structuredClone(fixture.keyframe);
  const fitted = heroAppearanceForSave({ ...paint, ae86_parts:full }, "ae86");
  for (const row of key.data[3].slice(0,2)) {
    row[2] = "ae86";
    row[32] = fitted;
  }
  const looks = packet => decoder.decode(packet, "alpha").data.entities.slice(0,2).map(e => e.appearance);
  assert.deepEqual(looks(key), [fitted, fitted]);
  const reduced = { ...paint, ae86_parts:{ fogs:"mesa" } };
  // Replace local appearance and update the peer's nested selection from the same keyframe.
  const delta = { ...fixture.delta, patch:[1,8,0,[1,3,0,[1,0,1,[0,paint]],[1,0,1,[2,{ ae86_parts:[0,reduced.ae86_parts] }]]]] };
  assert.deepEqual(looks(delta), [paint, reduced]);
  assert.deepEqual(looks({ ...fixture.delta, patch:null }), [fitted, fitted]);
});
