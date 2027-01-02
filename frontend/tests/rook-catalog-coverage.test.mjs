import assert from "node:assert/strict";
import test from "node:test";
import catalog from "../../packages/wardrobe-catalog/rook-layer-pieces.json" with { type: "json" };

test("Rook wardrobe catalog keeps every active layer identity and requirement resolvable", () => {
  const ids = new Set();
  const slots = new Set(["top", "outer", "tie", "harness", "pants", "shoes", "mantle", "waist", "belt", "pouch", "leftArm", "rightArm"]);
  for (const piece of catalog) {
    assert.equal(ids.has(piece.id), false, "duplicate Rook layer ID: " + piece.id);
    ids.add(piece.id);
    assert(slots.has(piece.slot), "unknown Rook slot: " + piece.id);
    if (piece.source === "base") assert.equal(piece.url, undefined, "base layer must not load a donor GLB: " + piece.id);
    else assert.match(piece.url, /^\/models\/characters\/male\/wardrobe\//, "non-base layer must keep its authored model path: " + piece.id);
    for (const [requiredSlot, options] of Object.entries(piece.requires ?? {})) {
      assert(slots.has(requiredSlot), "unknown requirement slot: " + piece.id);
      assert(options.length > 0);
      for (const id of options) assert.equal(catalog.some(candidate => candidate.id === id && candidate.slot === requiredSlot), true,
        piece.id + " requires missing or mis-slotted support " + id);
    }
    if (piece.presetTop !== undefined) {
      assert.equal(piece.slot, "outer", piece.id + " preset must be an outer layer");
      assert.equal(catalog.some(candidate => candidate.id === piece.presetTop && candidate.slot === "top"), true,
        piece.id + " preset top must be an active top layer");
    }
  }
});

test("Rook physical donor reuse is explicit and does not duplicate logical identities", () => {
  const groups = new Map();
  for (const piece of catalog) {
    if (!piece.url) continue;
    const list = groups.get(piece.url) ?? [];
    list.push(piece.id);
    groups.set(piece.url, list);
  }
  assert(groups.size > 0);
  for (const ids of groups.values()) assert.equal(new Set(ids).size, ids.length);
  const originalDonors = catalog.filter(piece => piece.source === "original");
  assert(originalDonors.length > 0);
  assert(originalDonors.every(piece => piece.donorOutfit && piece.url.includes(piece.donorOutfit)),
    "original layers must retain their donor outfit identity");
});
