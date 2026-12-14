import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { PIECES, pieceById } from "../src/worldBuilder/document/layoutDocument.ts";
import { searchWorldProps, worldProp } from "../src/worldBuilder/props/worldPropCatalog.ts";

test("every palette piece has a unique readable label, stable placement ID and traceable identity", () => {
  const worldProps = searchWorldProps("");
  assert.deepEqual(worldProps.map(p => p.id).sort(), PIECES.map(p => p.id).sort());
  assert.equal(new Set(worldProps.map(p => p.label)).size, PIECES.length);
  for (const prop of worldProps) {
    assert.ok(prop.family && prop.role && prop.artId && prop.collection);
    assert.ok(prop.sizeM.every(n => n > 0));
    const related = [...prop.sameArtIds, ...prop.alternativeIds];
    assert.equal(new Set(related).size, related.length);
    for (const id of related) assert.ok(id !== prop.id && pieceById(id));
    for (const id of prop.sameArtIds) assert.equal(worldProp(id).artId, prop.artId);
    for (const id of prop.alternativeIds) {
      assert.equal(worldProp(id).family, prop.family);
      assert.notEqual(worldProp(id).artId, prop.artId);
    }
  }
});

test("identical art uses the same source digest or mesh node, while alternatives retain their placeable IDs", () => {
  const h = worldProp("prefab-wb-highway-entrancec");
  const alias = worldProp("prefab-wb-highway-entrancec3");
  assert.ok(h.sameArtIds.includes(alias.id));
  assert.match(h.artId, /^sha256:[a-f0-9]{64}$/);
  const other = worldProp("prefab-wb-tunnelsystem-entrancec");
  assert.ok(h.alternativeIds.includes(other.id));
  assert.equal(other.sourceLabel, h.sourceLabel);
  assert.notEqual(other.label, h.label);
  assert.ok(worldProp("fuel-station").sameArtIds.includes("repair-shop")); // same art, different service
  const meters = searchWorldProps("parking meter").filter(p => p.delivery === "staging-model");
  assert.ok(meters.length >= 2);
  assert.equal(new Set(meters.map(m => m.artId)).size, meters.length); // different nodes in the same GLB
  for (const p of meters) assert.deepEqual(p.sameArtIds, []);
  assert.notEqual(worldProp("kit-stone_start").artId, worldProp("kit-stone_end").artId);
});

test("bridge and tunnel queries distinguish spans, openings, doors, supports and modular shells", () => {
  const first = query => searchWorldProps(query)[0];
  const viaduct = first("viaduct");
  assert.equal(viaduct.id, "prefab-wb-bridgeset-bridge03");
  assert.deepEqual(viaduct.roadWidthsM, [12]);
  assert.equal(viaduct.delivery, "local-pack");
  assert.equal(viaduct.socketCount, 2);
  assert.deepEqual(viaduct.decks, [{widthM: 12, lengthM: 240, elevationRangeM: 0, alignment: "straight"}]);
  const curved = searchWorldProps("curved bridge 12m", {include: p => p.family === "bridge-span"});
  assert.equal(curved[0].id, "prefab-wb-bridgeset-bridge10");
  assert.equal(curved[0].decks[0].alignment, "curved");
  assert.equal(worldProp("prefab-wb-bridgeset-underpath03").socketCount, 4);
  assert.equal(first("bridge").family, "bridge-span");
  assert.equal(searchWorldProps("bridge", {installed: new Set()})[0].id, "kit-stone_bridge_120m");
  assert.equal(searchWorldProps("bridge", {installed: new Set([viaduct.id])})[0].id, viaduct.id);
  assert.equal(first("pond footbridge").id, "kit-stone_middle");
  assert.equal(first("tunnel opening").family, "tunnel-portal");
  assert.equal(first("evacuation opening").family, "tunnel-escape-opening");
  assert.equal(first("viaduct support").id, "highway-support-pier");
  assert.equal(first("curved mountain tunnel").id, "mountain-curved-tunnel");
  assert.equal(first("subway entrance").family, "subway-entrance");
  assert.deepEqual(first("subway entrance").roadWidthsM, []);
  assert.equal(first("prefab-wb-highway-entrancec3").id, "prefab-wb-highway-entrancec3");
  const portal = "prefab-wb-highway-entranceb";
  const kit = id => worldProp(id).collection === "Highway" && worldProp(id).family === "tunnel-portal";
  assert.equal(searchWorldProps("portal", {include: p => kit(p.id), installed: new Set([portal])})[0].id, portal);
});

test("the command-line JSON inventory and the editor use the same registered pieces and ranking", () => {
  const script = fileURLToPath(new URL("../../scripts/world-prop-catalog.mjs", import.meta.url));
  const run = (...args) => JSON.parse(execFileSync(process.execPath, [script, ...args], {encoding: "utf8"}));
  const portals = run("tunnel", "opening", "--family", "tunnel-portal");
  assert.equal(portals.schemaVersion, 1);
  assert.deepEqual(portals.records, searchWorldProps("tunnel opening").filter(p => p.family === "tunnel-portal"));
  const {records} = run("--id", "prefab-wb-highway-entrancec");
  assert.deepEqual(records, [worldProp("prefab-wb-highway-entrancec")]);
});
