import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { audit, catalogAudit, embeddedImages, imageAudit } from "./tree_lod_audit.mjs";
import catalog from "../../frontend/scripts/staging-world-models.json" with { type: "json" };
import coastal from "../../frontend/tests/fixtures/regional-coastal-route.json" with { type: "json" };

const deps = coastal.regional_manifest.asset_dependencies;

test("audit uses the current route and every animated tree, including two-level designs", () => {
  const r = audit();
  assert.equal(r.remaining, r.limit - deps.reduce((n,x) => n+x.size,0));
  assert.equal(r.files, catalog.filter(x => x.family === "Animated trees").length);
  assert.equal(r.variants.find(x => x.label === "Fir 1").levels, 2);
  assert.equal(r.river.allUniqueBytes, 33462840);
  assert.equal(r.river.nearBytes - r.river.farBytes, 145448);
  assert.equal(r.farDesignsWithinBudget, 0);
  assert.ok(!("riverImages" in r));
  assert.ok(!JSON.stringify(r).includes(".glb"));
  const smallest = Math.min(...r.variants.map(v => v.farBytes));
  assert.ok(catalogAudit(catalog, deps, r.baseline + smallest).farDesignsWithinBudget > 0);
});

test("ambiguity, missing intermediate LOD and unsupported paths fail closed", () => {
  const r = catalog.find(x => x.label === "Pine 3" && x.lod === 1);
  assert.throws(() => catalogAudit([...catalog,r], deps), /identity/);
  assert.throws(() => catalogAudit(catalog.filter(x => x !== r), deps), /Missing/);
  const replace = patch => catalogAudit(catalog.map(x => x === r ? {...r,...patch} : x), deps);
  assert.throws(() => replace({sha256:deps[0].sha256}), /byte count/);
  assert.throws(() => replace({url:"/../lod1.glb"}), /LOD/);
  assert.throws(() => replace({size:-1}), /byte count/);
});

function sample(marker, edit = () => {}) {
  const doc = {
    asset:{version:"2.0"}, buffers:[{byteLength:8}],
    bufferViews:[{buffer:0,byteLength:4},{buffer:0,byteOffset:4,byteLength:4}],
    images:[{bufferView:0},{bufferView:0},{bufferView:1}], textures:[{source:1}]
  };
  edit(doc);
  const json = JSON.stringify(doc), n = Math.ceil(json.length/4)*4;
  const bytes = Buffer.alloc(28+n+8,32);
  bytes.write("glTF");
  bytes.writeUInt32LE(2,4);
  bytes.writeUInt32LE(bytes.length,8);
  bytes.writeUInt32LE(n,12);
  bytes.write("JSON",16);
  bytes.write(json,20);
  bytes.writeUInt32LE(8,20+n);
  bytes.writeUInt32LE(0x004e4942,24+n);
  bytes.write("same",28+n);
  bytes.write(marker,32+n);
  return bytes;
}
const row = bytes => ({size:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex")});

test("digest accounting separates repeated byte ranges, views and entire file aliases", () => {
  const a = sample("one!"), b = sample("two!");
  const results = imageAudit([row(a),row(a),row(b)], r => r.sha256 === row(a).sha256 ? a : b);
  assert.deepEqual(results, {verifiedFiles:2,ranges:4,distinctImages:3,storedBytes:16,
    distinctBytes:12,repeatedBytes:4});
  assert.ok(!JSON.stringify(results).includes(row(a).sha256));
});

test("bad digest or chunk framing cannot contribute to a duplicate estimate", () => {
  const a = sample("one!");
  assert.throws(() => embeddedImages(sample("two!"),row(a)), /Unverified/);
  a.writeUInt32LE(7,a.length-16);
  assert.throws(() => embeddedImages(a,row(a)), /chunk/);
});

test("no URI resolution and no missing, overlapping or out-of-bounds image ranges", () => {
  function check(edit, pattern) {
    const bytes=sample("one!",edit);
    assert.throws(() => embeddedImages(bytes,row(bytes)),pattern);
  }
  check(d => d.images[0].uri = "unavailable",/embedded image/);
  check(d => d.buffers[0].uri = "unavailable",/embedded buffer/);
  check(d => d.textures[0].source = 3,/Missing texture/);
  check(d => d.images=[],/Missing river/);
  check(d => d.bufferViews[1].byteOffset=3,/Overlapping/);
  check(d => d.bufferViews[1].byteLength=7,/Invalid image range/);
});
