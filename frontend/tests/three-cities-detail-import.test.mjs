import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { zipSync } from "fflate";
import { verifyCityFiles } from "../src/worldBuilder/models/triCityImport.ts";

const building = new TextEncoder().encode("first fixture building");
const tree = new TextEncoder().encode("second fixture prop");
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const catalog = [{name: "Building.glb", hash: hash(building)}, {name: "Tree.glb", hash: hash(tree)}];
const file = (name, bytes) => new File([bytes], name);

test("reads only the directory and registered model payloads from a large mixed city ZIP", async () => {
  const ignored = new Uint8Array(300_000);
  const bytes = zipSync({
    "Avensky-American-Cities/assets/Building.glb": [building, {level: 0}],
    "Avensky-American-Cities/misc/Building.glb": [ignored, {level: 0}],
    "Avensky-American-Cities/assets/Tree.glb": tree,
    "Avensky-American-Cities/preview/index.html": ignored,
  });
  class MonitoredZIP extends File {
    reads = [];
    arrayBuffer() { throw Error("whole archive read"); }
    slice(...range) { const part = super.slice(...range); this.reads.push(part.size); return part; }
  }
  const archive = new MonitoredZIP([bytes], "American Cities.zip");
  const updates = [];
  const got = [];
  const count = await verifyCityFiles([archive], catalog, async (hash, blob) => { got.push({hash, blob}); }, (...progress) => updates.push(progress));
  assert.equal(count, 2);
  assert.deepEqual(got.map(row => row.hash), catalog.map(row => row.hash));
  assert.deepEqual(updates, [[1, 2], [2, 2]]);
  assert.ok(archive.reads.every(size => size <= 65557));
  assert.deepEqual(new Uint8Array(await got[0].blob.arrayBuffer()), building);
  assert.deepEqual(new Uint8Array(await got[1].blob.arrayBuffer()), tree);
});

test("accepts extracted subsets, deduplicates saves and keeps already verified files if a later selection is invalid", async () => {
  const first = file("Building.glb", building);
  const saved = [];
  const save = async (hash, blob) => { saved.push({hash, blob}); };
  const subset = await verifyCityFiles([first, first, file("world.json", tree)], catalog, save);
  assert.equal(subset, 1);
  assert.deepEqual(saved.map(row => row.hash), [catalog[0].hash]);
  saved.length = 0;
  await assert.rejects(verifyCityFiles([first, file("Tree.glb", building)], catalog, save), /does not match/);
  assert.deepEqual(saved.map(row => row.hash), [catalog[0].hash]);
  await assert.rejects(verifyCityFiles([file("Other.glb", tree)], catalog, save), /No matching/);
  await assert.rejects(verifyCityFiles([file("damaged.zip", tree)], catalog, save), /original American Cities ZIP/);
});

test("ignores unregistered archive payloads and rejects inconsistent member lengths", async () => {
  const bytes = zipSync({"assets/Tree.glb": [tree, {level: 0}]});
  const directoryOffset = new DataView(bytes.buffer).getUint32(bytes.byteLength - 6, true);
  new DataView(bytes.buffer).setUint32(directoryOffset + 24, tree.length + 3, true);
  await assert.rejects(verifyCityFiles([file("wrong.zip", bytes)], catalog, async () => assert.fail("invalid member")), /original American Cities ZIP/);
  const unrelated = zipSync({"preview/town.html": tree, "metadata/Tree.glb": tree});
  await assert.rejects(verifyCityFiles([file("unrelated.zip", unrelated)], catalog, async () => assert.fail("unrelated member")), /No matching/);
});
