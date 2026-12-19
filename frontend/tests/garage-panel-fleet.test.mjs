import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import test from "node:test";
import { Document, NodeIO } from "@gltf-transform/core";
import { BufferGeometry, Float32BufferAttribute } from "three";
import { auditPanels, inspectPanelAsset, measurePanelSurface } from "../scripts/garage-panel-audit.mjs";
import { roadModels } from "../scripts/garage-parts.mjs";
import { fleetPanelFits } from "../src/vehicles/cosmetics/fleetPanelFits.ts";
import { panelSurface, mountPanelPaint } from "../src/vehicles/cosmetics/panelFinish.ts";
import { supportsPanelPaint } from "../src/vehicles/cosmetics/panelPaint.ts";
import { prepareVehicleVisual } from "../src/vehicles/tools/vehicleMaterials.ts";
import { visibleParts } from "../scripts/garage-tire-fit.mjs";

test("a local model yields only anonymized leads, even if its labels resemble a stock model", async () => {
  const doc = new Document(), scene = doc.createScene();
  const positions = doc.createAccessor().setType("VEC3").setBuffer(doc.createBuffer())
    .setArray(new Float32Array([0,0,0, 1,0,0, 0,1,0]));
  const body = doc.createMesh().addPrimitive(doc.createPrimitive().setAttribute("POSITION", positions));
  for (const name of ["/private/folder/HOOD_2", "TRUNK", "hood_glass", "hatch_wiper", "body", "trunk_hood"])
    scene.addChild(doc.createNode(name).setMesh(body));
  const bytes = Buffer.from(await new NodeIO().writeBinary(doc)), before = Buffer.from(bytes);
  const asset = await inspectPanelAsset(bytes);
  assert.deepEqual(bytes, before);
  assert.equal(asset.status, "needs-review");
  assert.deepEqual(asset.candidates.map(c => [c.panel, c.triangles]), [["hood", 1], ["trunk", 1]]);
  assert.doesNotMatch(JSON.stringify(asset), /folder|HOOD_2|TRUNK/);
  assert.equal(asset.surfaces, undefined);
  const changed = await inspectPanelAsset(bytes, "camaro");
  assert.equal(changed.status, "failed");
  assert.match(changed.reason, /SHA-256/);
  assert.notEqual(changed.sha256, changed.expectedSha256);
  assert.equal((await inspectPanelAsset(Buffer.from("not a GLB"))).status, "failed");
  assert.equal(supportsPanelPaint("private-1"), false);
  assert.equal(supportsPanelPaint("constructor"), false);
});

test("shared paint masks must be sorted, in bounds and assign every triangle to at most one panel", () => {
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(new Float32Array(18), 3));
  g.setIndex([0,1,2, 3,4,5]);
  const check = (hood, trunk) => measurePanelSurface(g, { mesh:"fixture", vertices:6, indices:6, hood, trunk });
  assert.deepEqual(check([[0,2]], [[3,5]]).triangles, {hood:1, trunk:1});
  assert.throws(() => check([[0,1]]), /split/);
  assert.throws(() => check([[0,2]], [[2,5]]), /overlapping/);
  assert.throws(() => check([[3,5],[0,2]]), /unordered/);
  assert.throws(() => check([[0,6]]), /invalid vertex/);
  assert.throws(() => check("p.z > 0.0"), /unsupported/);
  assert.throws(() => check([]), /empty/);
  g.dispose();
});

async function checkRuntime(id, scene, { surfaces }) {
  const car = prepareVehicleVisual(scene, id);
  const before = visibleParts(car.root), saved = new Map();
  car.root.traverse(m => { if (m.isMesh) saved.set(m, [m.geometry, m.material]); });
  const paint = mountPanelPaint(car.root, id);
  await paint.update({ hoodColor:"#bb4411", trunkColor:"#1155dd", hoodArt:"rally", trunkArt:"center" });
  const changed = [];
  for (const [mesh, [geometry, material]] of saved) {
    assert.ok(mesh.geometry === geometry, id);
    const surface = surfaces.find(s => s.mesh === mesh.name && s.material === material.name);
    assert.equal(mesh.material !== material, !!surface, id + "/" + mesh.name);
    if (!surface) continue;
    changed.push(mesh.name);
    const { hood, trunk } = surface.triangles;
    assert.equal(panelSurface(mesh, id), hood ? trunk ? "both" : "hood" : "trunk");
    const shader = { uniforms:{}, vertexShader:"#include <begin_vertex>", fragmentShader:"#include <roughnessmap_fragment>" };
    mesh.material.onBeforeCompile(shader, {});
    assert.equal(shader.uniforms.avhoodColor?.value.getHexString(), hood ? "bb4411" : undefined);
    assert.equal(shader.uniforms.avtrunkColor?.value.getHexString(), trunk ? "1155dd" : undefined);
    if (surface.partialTrunkTriangles) assert.match(shader.fragmentShader, /p.z < -1\.87 && p.y > \.18/);
  }
  assert.deepEqual(changed.sort(), surfaces.map(s => s.mesh).sort(), id);
  assert.deepEqual(visibleParts(car.root), before);
  paint.dispose();
  for (const [mesh, [, material]] of saved) assert.ok(mesh.material === material, id);
  car.dispose();
}

test("every stock road model matches its source and binds both panels without extra geometry", async t => {
  const ids = roadModels.map(([id]) => id);
  assert.deepEqual(Object.keys(fleetPanelFits).sort(), [...ids].sort());
  for (const [id, file] of roadModels) {
    if ((await stat(file)).size > 512) continue;
    const raw = await readFile(file);
    if (raw.toString("ascii", 0, 42).startsWith("version https://git-lfs.github.com/spec/")) {
      if (process.env.REQUIRE_GARAGE_GLB === "1") assert.fail("Missing LFS model " + id);
      return t.skip("Hydrate all stock road GLBs to check panel coverage");
    }
  }
  // A file argument never inherits a fit, even when the bytes match a stock car.
  const { assets, summary } = await auditPanels([roadModels.find(([id]) => id === "camaro")[1]], checkRuntime);
  assert.equal(summary.failed, 0, JSON.stringify(Object.values(assets).filter(a => a.reason)));
  assert.equal(summary.matched, roadModels.length);
  assert.equal(assets["private-1"].sha256, assets.camaro.sha256);
  assert.equal(assets["private-1"].status, "needs-review");
  assert.ok(assets.timecar.surfaces.some(s => s.partialTrunkTriangles > 0 && s.partialTrunkTriangles < s.triangles.trunk));

  for (const id of ids) {
    const { sha256, triangles } = assets[id];
    assert.match(sha256, /^[a-f0-9]{64}$/);
    assert.ok(triangles.hood > 0 && triangles.trunk > 0, id);
  }
});
