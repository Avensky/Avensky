import test from "node:test";
import assert from "node:assert/strict";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Texture } from "three";
import { prepareVehicleVisual } from "../src/vehicles/tools/vehicleMaterials.ts";
import { applyShowroomHighlights, applyShowroomPaint, prepareGarageVehiclePaint } from "../src/game/preview/garageVehiclePaint.ts";
import { normalizePaintFinish } from "../src/vehicles/cosmetics/paintFinishes.ts";

test("AE86 garage paint retains reflections while reducing white HDR glare without modifying cache or driving", () => {
  const scene = new Group(), geometry = new BoxGeometry(), map = new Texture();
  const paint = new MeshStandardMaterial({ color: 0xffffff, metalness: 0.559, roughness: 0.3545 });
  paint.name = "Primary.002";
  paint.map = map;
  const glass = new MeshStandardMaterial({ transparent: true, opacity: 0.25 });
  glass.name = "Windows.002";
  scene.add(new Mesh(geometry, [paint, glass]), new Mesh(geometry, paint));
  const preview = prepareVehicleVisual(scene, "ae86");
  const preparedGlassOpacity = preview.root.children[0].material[1].opacity;
  prepareGarageVehiclePaint(preview.root, "ae86");
  const tuned = preview.root.children[0].material[0];
  assert.equal(tuned.color.r, 0.72);
  assert.equal(tuned.roughness, 0.42);
  assert.equal(tuned.metalness, paint.metalness);
  assert.equal(tuned.map, map);
  assert.equal(tuned.envMapIntensity, paint.envMapIntensity);
  assert.equal(tuned.emissive.getHex(), 0);
  assert.equal(preview.root.children[1].material, tuned, "shared paint is calibrated once");
  const state = tuned.toJSON();
  prepareGarageVehiclePaint(preview.root, "ae86");
  assert.deepEqual(tuned.toJSON(), state, "reapplying cannot dim it again");
  assert.equal(preview.root.children[0].material[1].opacity, preparedGlassOpacity, "garage calibration preserves the shared glass repair");
  assert.equal(glass.opacity, 0.25, "the authored glass remains untouched");
  const runtime = prepareVehicleVisual(scene, "ae86");
  assert.equal(runtime.root.children[0].material[0].color.r, 1);
  assert.equal(paint.color.r, 1);
  assert.equal(paint.roughness, 0.3545);
  let textureDisposals = 0;
  map.addEventListener("dispose", () => textureDisposals++);
  preview.dispose(); runtime.dispose();
  assert.equal(textureDisposals, 0);
  geometry.dispose(); paint.dispose(); glass.dispose(); map.dispose();
});

test("garage calibration leaves other cars, trim, glass and custom AE86 paint alone", () => {
  for (const [model, name, color] of [["brz", "Primary.002", 0xffffff], ["ae86", "Trim2.002", 0xffffff], ["ae86", "Primary.002", 0x8844aa]]) {
    const root = new Group(), geometry = new BoxGeometry();
    const material = new MeshStandardMaterial({ color, roughness: 0.35 });
    material.name = name;
    root.add(new Mesh(geometry, material));
    const before = material.toJSON();
    prepareGarageVehiclePaint(root, model);
    assert.deepEqual(material.toJSON(), before);
    geometry.dispose(); material.dispose();
  }
});

test("named paint finishes affect only the mapped Louisiana hull and retain legacy looks", () => {
  const root = new Group(), geometry = new BoxGeometry(), texture = new Texture();
  const hull = new MeshStandardMaterial({ color: 0xb9b9b9, map: texture, roughness: .61 });
  hull.name = "asb075_louisiana_1949_154";
  const deck = new MeshStandardMaterial({ color: 0x887744, roughness: .5 });
  deck.name = "asb075_louisiana_1949_deckhouse_162";
  root.add(new Mesh(geometry, [hull, deck]));
  applyShowroomPaint(root, "louisiana", "factory", "#597389");
  assert.equal(hull.color.getHexString(), "597389");
  assert.equal(hull.map, texture);
  assert.equal(deck.color.getHexString(), "887744");
  assert.equal(normalizePaintFinish("frs"), "gloss");
  assert.equal(normalizePaintFinish("soft"), "satin");
  for (const [finish, roughness] of [["matte", .82], ["high-gloss", .18], ["factory", .61]]) {
    applyShowroomHighlights(root, .45, finish, .42, "louisiana");
    assert.equal(hull.roughness, roughness);
    assert.equal(deck.roughness, .5);
  }
  geometry.dispose(); hull.dispose(); deck.dispose(); texture.dispose();
});

test("Camaro overrides preserve the atlas and restore the exact factory material hooks", () => {
  const map = new Texture();
  map.name = "2017_chevrolet_camaro_ss_ext_nightfall_gray";
  const paint = new MeshStandardMaterial({map});
  paint.name = "ext.001";
  const glass = new MeshStandardMaterial({map});
  glass.name = "glass";
  const hooks = [paint.onBeforeCompile,paint.customProgramCacheKey];
  const mesh = new Mesh(new BoxGeometry(),[paint,glass]);
  applyShowroomPaint(mesh,"camaro","factory","#df2121");
  const version = paint.version;
  const shader = {fragmentShader:"#include <map_fragment>"};
  paint.onBeforeCompile(shader,{});
  assert.match(shader.fragmentShader,/neutral \* paintBand/);
  assert.match(paint.customProgramCacheKey(),/camaro-2017-coat/);
  assert.equal(glass.onBeforeCompile,hooks[0]);
  assert.equal(paint.map,map);
  applyShowroomPaint(mesh,"camaro","factory","#1261ae");
  assert.equal(paint.version,version);
  applyShowroomPaint(mesh,"camaro","factory");
  assert.equal(paint.color.getHex(),0xffffff);
  assert.equal(paint.onBeforeCompile,hooks[0]);
  assert.equal(paint.customProgramCacheKey,hooks[1]);
  mesh.geometry.dispose();
  paint.dispose();
  glass.dispose();
  map.dispose();
});
