import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { roadModels } from "../scripts/garage-parts.mjs";
import { auditSwaps, compareParts, inspectPrivateDonor } from "../scripts/garage-swap-audit.mjs";

// Self-contained, synthetic importer fixture. No private model files in test data.
function fixture(external = false) {
  const positions = Buffer.from(new Float32Array([0,0,0, .1,0,0, 0,.2,0]).buffer);
  const doc = {
    asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [0,2,3,4,5,6,7,8] }],
    nodes: [
      { name: "Snorkel", children: [1] }, { name: "Air intake", mesh: 0, translation: [.5,0,0] },
      { name: "nitro_dummy_1" }, { name: "rollcage_a1" }, { name: "NOS_Gauge", mesh: 0 },
      { name: "TailPipe", mesh: 0 }, { name: "Muffler", mesh: 0 },
      { name: "Seat", mesh: 0 }, { name: "SteeringWheel", mesh: 0 }
    ],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0,0,0], max: [.1,.2,0] }],
    bufferViews: [{ buffer: 0, byteLength: positions.length }],
    buffers: [{ byteLength: positions.length, ...(external && { uri: "external.bin" }) }],
  };
  const json = JSON.stringify(doc);
  const header = Buffer.from(json.padEnd(Math.ceil(json.length / 4) * 4));
  const uint = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
  return Buffer.concat([Buffer.from("glTF"),uint(2),uint(28 + header.length + positions.length),
    uint(header.length),Buffer.from("JSON"),header,uint(positions.length),Buffer.from("BIN\0"),positions]);
}

test("local GLB inspection keeps revision and assembly evidence without inventing fits", async () => {
  const bytes = fixture(), asset = await inspectPrivateDonor(bytes);
  assert.equal(asset.sha256, createHash("sha256").update(bytes).digest("hex"));
  assert.equal(asset.source, "private");
  assert.equal(asset.parts.snorkel.status, "candidate");
  assert.equal(asset.parts.snorkel.triangles, 1);
  const intake = asset.parts.snorkel.refs.find(p => p.node === 1);
  assert.deepEqual([intake.mesh, intake.primitive, intake.assembly], [0,0,0]);
  assert.deepEqual(intake.minMm, [500,0,0]);
  assert.deepEqual(intake.sizeMm, [100,200,0]);
  for (const kind of ["cage", "bottle"]) assert.equal(asset.parts[kind].status, "rejected");
  for (const kind of ["gauge", "seat", "steeringWheel", "muffler", "exhaust"])
    assert.equal(asset.parts[kind].status, "candidate");
  assert.equal(compareParts(asset, asset, "gauge").reason, "same asset");
  assert.equal(compareParts(asset, { parts: {} }, "seat").status, "rejected");
  await assert.rejects(inspectPrivateDonor(fixture(true)), /self-contained/);
  await assert.rejects(inspectPrivateDonor(Buffer.from("version https:\/\/git-lfs.github.com/spec/v1")), /Git LFS/);
});

test("the complete road matrix verifies only executed neutral pilots", async t => {
  for (const [id, file] of roadModels) {
    const bytes = await readFile(file);
    if (bytes.toString("ascii",0,4) !== "glTF") {
      if (process.env.REQUIRE_GARAGE_GLB === "1") assert.fail("Missing LFS model " + id);
      return t.skip("Install all original road GLBs to run this audit");
    }
  }
  // A local import of the same bytes must never acquire an extra verified fit.
  const { assets, summary, matrix } = await auditSwaps([roadModels.find(([id]) => id === "camaro")[1]]);
  const catalog = Object.values(assets).filter(a => a.source === "catalog");
  assert.equal(catalog.length, roadModels.length);
  for (const asset of catalog) {
    assert.match(asset.sha256, /^[a-f0-9]{64}$/);
    assert.ok(asset.visible.triangles > 0);
    assert.ok(asset.parts.steeringWheel.triangles > 0);
  }
  assert.equal(assets["private-1"].sha256, assets.camaro.sha256);
  const row = (donor,host,kind) => matrix.find(r => r.donor === donor && r.host === host && r.kind === kind);
  assert.equal(row("private-1","camaro","muffler").reason, "same asset");
  assert.equal(row("private-1","brz","muffler").status, "candidate");
  assert.equal(row("camaro","brz","seat").status, "rejected");
  assert.equal(row("camaro","mini","seat").status, "needs-separation");
  assert.equal(row("brz","ae86","muffler").reason, "outlet count mismatch");
  assert.equal(row("ae86","brz","exhaust").reason, "outlet count mismatch");
  assert.equal(row("brz","ae86","cage").reason, "anchor only");
  assert.equal(assets.supra.parts.tire.status, "rejected", "Blur discs are not tires");
  assert.equal(assets.mini.parts.steeringWheel.triangles, 1280);
  assert.equal(assets.landcruiser.parts.tire.refs.length, 10);
  assert.equal(assets.landcruiser.parts.tire.triangles, assets.landcruiser.parts.tire.refs
    .filter(p => p.name.startsWith("SPIN_")).reduce((n,p) => n + p.triangles, 0));
  const reverse = row("ae86","cx30","tire");
  assert.equal(reverse.status, "candidate");
  assert.deepEqual(reverse.donorCorners, ["FR","FL","RR","RL"]);
  assert.equal(row("brz","camaro","tire").status, "rejected");
  assert.equal(matrix.filter(r => r.status === "verified-static").length, 3);
  const tires = row("ae86","brz","tire");
  assert.equal(tires.status, "verified-static");
  assert.ok(tires.compactMaxErrorMm < 3 && tires.compact.triangles < tires.after.triangles);
  assert.equal(tires.before.submissions, tires.compact.submissions);
  const steering = row("brz","ae86","steeringWheel");
  assert.equal(steering.status, "verified-static");
  assert.ok(Math.abs(steering.diameterMm - 344) < 1);
  const tray = row("bottle-study","brz","bottle");
  assert.equal(tray.status, "verified-static");
  assert.equal(tray.after.triangles - tray.before.triangles, 804);
  assert.equal(assets["bottle-study"].source, "procedural");
  assert.equal(summary.gauge["verified-static"], 0);
  assert.equal(summary.snorkel["verified-static"], 0);
  assert.equal(new Set(matrix.map(r => [r.donor,r.host,r.kind].join("/"))).size, matrix.length);
});
