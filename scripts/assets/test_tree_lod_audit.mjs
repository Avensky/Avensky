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
  assert.deepEqual(r.singleFileOutages, {scenarios:84,covered:84,uncovered:0,
    coarser:54,finer:30,withinBudget:0,worstAddedBytes:3105252,worstOverBudgetBytes:8533672});
  assert.ok(r.variants.every(variant => variant.outages.length === variant.levels));
  assert.ok(r.variants.every(variant => variant.outages.at(-1).direction === "finer"));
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

test("single-file outage coverage exposes a design without a registered alternate", () => {
  const only = {family:"Animated trees",label:"Single",lod:0,
    url:"/models/staging-evaluation/world/trees/single/single/lod0.glb",
    sha256:"f".repeat(64),size:1234};
  const report = catalogAudit([...catalog,only],deps);
  assert.deepEqual(report.singleFileOutages, {...report.singleFileOutages,
    scenarios:85,covered:84,uncovered:1});
  assert.deepEqual(report.variants.find(row => row.label === "Single").outages,
    [{failedLod:0}]);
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

function bindings(edit) {
  const make = (marker, change) => sample(marker, doc => {
    doc.images.forEach(img => img.mimeType = "image/png");
    doc.materials = [{pbrMetallicRoughness:{baseColorTexture:{index:0}}}];
    change?.(doc, doc.materials[0], doc.materials[0].pbrMetallicRoughness.baseColorTexture);
  });
  const a = make("one!"), b = make("two!", edit);
  const first = row(a);
  return imageAudit([first, first, row(b)], r => r === first ? a : b, {compareBindings:true}).bindings;
}

test("material bindings resolve image aliases, explicit defaults and file duplicates without leaking identifiers", () => {
  const result = bindings((doc, material, slot) => {
    doc.textures[0] = {source:0, sampler:0};
    doc.samplers = [{wrapS:10497}];
    slot.extensions = {KHR_texture_transform:{offset:[0,0], texCoord:0}};
  });
  assert.deepEqual(result, {slots:2, matching:1, conflicting:0, withheld:0, unsupportedFiles:0,
    materials:{total:2,opaque:2,mask:0,blend:0,doubleSided:0,
      baseColorAlphaBelowOne:0,ignoredCutoff:0}});
  assert.equal(bindings(doc => doc.textures[0].source = 2).matching, 0);
});

test("identical encoded bytes do not override role, transparency, format, filters, wrapping or UV differences", () => {
  for (const edit of [
    (d,m) => { delete m.pbrMetallicRoughness; m.normalTexture = {index:0}; },
    (d,m) => m.alphaMode = "BLEND",
    (d,m) => Object.assign(m, {alphaMode:"MASK", alphaCutoff:0.3}),
    (d,m) => m.doubleSided = true,
    (d,m) => m.pbrMetallicRoughness.baseColorFactor = [1,1,1,0.5],
    d => d.images[1].mimeType = "image/jpeg",
    d => { d.samplers = [{minFilter:9987}]; d.textures[0].sampler = 0; },
    d => { d.samplers = [{wrapT:33071}]; d.textures[0].sampler = 0; },
    (d,m,s) => s.texCoord = 1,
    (d,m,s) => s.extensions = {KHR_texture_transform:{scale:[0.5,1]}}
  ]) {
    const result = bindings(edit);
    assert.equal(result.matching, 0);
    assert.equal(result.conflicting, 1);
  }
});

test("material receipt counts foliage transparency independently from image reuse", () => {
  const result = bindings((d,m) => Object.assign(m, {
    alphaMode:"MASK", alphaCutoff:0.4, doubleSided:true,
    pbrMetallicRoughness:{...m.pbrMetallicRoughness,baseColorFactor:[1,1,1,0.75]}
  }));
  assert.deepEqual(result.materials, {total:2,opaque:1,mask:1,blend:0,doubleSided:1,
    baseColorAlphaBelowOne:1,ignoredCutoff:0});
  assert.equal(bindings((d,m) => m.alphaCutoff = 0.2).materials.ignoredCutoff, 1);
});

test("unknown extension uses withhold reuse and missing bindings fail closed", () => {
  const result = bindings(d => d.extensionsUsed = ["KHR_materials_transmission"]);
  assert.equal(result.withheld,1);
  assert.equal(result.unsupportedFiles,1);
  assert.equal(result.matching,0);
  assert.throws(() => bindings((d,m,s) => s.index = 1), /Missing texture binding/);
  assert.throws(() => bindings(d => d.textures[0].sampler = 1), /Missing texture binding/);
  assert.throws(() => bindings((d,m,s) => s.extensions = {KHR_texture_transform:{offset:[1]}}), /Invalid UV/);
  assert.throws(() => bindings((d,m) => m.doubleSided = "yes"), /transparency/);
  assert.throws(() => bindings((d,m) => m.alphaCutoff = -0.1), /transparency/);
  assert.throws(() => bindings((d,m) => m.pbrMetallicRoughness.baseColorFactor = [1,1,1,2]), /base color/);
});
