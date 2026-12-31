import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { HeroSaveQueue } from "../src/game/heroes/HeroSaveQueue.ts";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import {
  FACTORY_APPEARANCE, heroAppearanceForSave, normalizeHeroAppearance, useHeroLoadouts,
} from "../src/vehicles/cosmetics/heroLoadouts.ts";
import { whiteRally } from "../src/vehicles/cosmetics/hoodOptions.ts";
import { mountWorkshopPaint } from "../src/vehicles/cosmetics/panelFinish.ts";

test("the Camaro roof survives an account save, clears independently and stays off other cars", async () => {
  const sent = [];
  const queue = new HeroSaveQueue(async job => sent.push(job.appearance), () => {}, () => {}, 10000);
  const cache = useHeroLoadouts.getState();
  const save = appearance => queue.enqueue({ hero:"camaro", vehicle:"camaro", appearance, makeDefault:false });
  try {
    const look = { ...FACTORY_APPEARANCE, roofStyle:"solid", leftDoorColor:"#446688",
      frontBumperColor:"#446688", plateText:"PILOT" };
    save({ ...look, ...whiteRally });
    assert.ok(await queue.flush());
    cache.adopt("owner", "camaro", { camaro:sent[0], brz:sent[0] });
    const {camaro, brz} = useHeroLoadouts.getState().loadouts;
    assert.equal(camaro.roofStyle, "solid");
    assert.equal(brz.roofStyle, "factory");
    assert.equal(camaro.body, "#f6f5ef");
    assert.equal(camaro.leftDoorColor, "factory");
    assert.equal(camaro.frontBumperColor, "factory");
    assert.equal(camaro.plateText, "PILOT");
    save({...camaro, roofStyle:"factory"});
    assert.ok(await queue.flush());
    assert.ok(!("roofStyle" in sent[1]));
    for (const panel of ["hood","trunk"]) {
      assert.equal(sent[1][panel+"Art"], "rally");
      assert.equal(sent[1][panel+"Accent"], "#c51226");
    }
    assert.equal(normalizeHeroAppearance(sent[1], "camaro").roofStyle, "factory");
    assert.ok(!("roofStyle" in heroAppearanceForSave(look, "brz")));
    assert.ok(!("roofStyle" in heroAppearanceForSave({...look, roofStyle:"unknown"}, "camaro")));
  } finally {
    queue.dispose();
    cache.adopt(null);
  }
});

test("solid roof meets the Camaro rim without modifying the glass, the driver trim or the stripes", async t => {
  const path = new URL("../public" + vehicleModelUrl("camaro"), import.meta.url);
  const bytes = await readFile(path).catch(error => {
    if (error.code !== "ENOENT") throw error;
  });
  if (bytes?.toString("ascii",0,4) !== "glTF" && process.env.REQUIRE_GARAGE_GLB !== "1")
    return t.skip("Hydrate the Camaro model");
  assert.equal(bytes?.toString("ascii",0,4), "glTF");
  const {loadVehicleGeometry} = await import("../scripts/load-vehicle-geometry.mjs");
  const {scene} = await loadVehicleGeometry(bytes);
  const body = scene.getObjectByName("BODY"), pane = scene.getObjectByName("SUNROOF_window");
  const trim = scene.getObjectByName("SUNROOF"), lining = trim.material;
  const windows = scene.getObjectByName("FRONT_windows").children;
  const outer = windows.find(mesh => mesh.geometry.attributes.position.count === 108 && mesh.geometry.index.count === 324);
  assert.ok(outer?.visible);
  const original = pane.geometry, glass = pane.material;
  const workshop = mountWorkshopPaint(scene, "camaro");
  const solid = normalizeHeroAppearance({...whiteRally, roofStyle:"solid"}, "camaro");
  await workshop.update(solid);
  const insert = pane.geometry;
  assert.equal(insert.index.count, 144);
  assert.equal(outer.visible, false);
  assert.ok(windows.every(mesh => mesh === outer || mesh.visible));
  assert.equal(pane.material.transparent, false);
  assert.equal(pane.material.color.getHexString(), "f6f5ef");
  assert.equal(trim.material, lining);
  const edges = new Set();
  for (const i of new Set(insert.index.array)) {
    for (let j = 627; j < 743; j++) {
      if (["position", "normal"].every(key => ["getX","getY","getZ"].every(axis =>
        insert.attributes[key][axis](i) === body.geometry.attributes[key][axis](j)))) edges.add(i);
    }
  }
  assert.equal(edges.size, 34);
  for (const [mesh,prefix] of [["HOOD_2","avhood"],["TRUNK_WING","avtrunk"]]) {
    const shader = {vertexShader:"#include <begin_vertex>",fragmentShader:"#include <roughnessmap_fragment>",uniforms:{}};
    scene.getObjectByName(mesh).material.onBeforeCompile(shader, {});
    assert.equal(shader.uniforms[prefix+"Design"].value, 2);
    assert.equal(shader.uniforms[prefix+"Accent"].value.getHexString(), "c51226");
    assert.equal(shader.uniforms[prefix+"Color"].value.getHexString(), "f6f5ef");
  }
  await workshop.update({...solid, roofColor:"#dd44aa"});
  assert.equal(pane.material.color.getHexString(), "dd44aa");
  await workshop.update(whiteRally);
  assert.equal(outer.visible, true);
  assert.equal(pane.geometry, original);
  assert.equal(pane.material, glass);
  await workshop.update(solid);
  assert.equal(pane.geometry, insert);
  workshop.dispose();
  assert.equal(outer.visible, true);
  assert.equal(pane.geometry, original);
  assert.equal(pane.material, glass);
});
