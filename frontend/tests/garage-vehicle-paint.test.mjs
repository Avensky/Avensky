import { bayFrame, inspectionNear, vehicleAimHeight, vehicleEye } from "../src/game/preview/workshopFraming.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { BoxGeometry, BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, Texture } from "three";
import { prepareAe86FleetTrim } from "../src/vehicles/tools/assetMaterialRepairs.ts";
import { prepareVehicleVisual } from "../src/vehicles/tools/vehicleMaterials.ts";
import { applyShowroomHighlights, applyShowroomPaint, prepareGarageVehiclePaint } from "../src/game/preview/garageVehiclePaint.ts";
import { normalizePaintFinish } from "../src/vehicles/cosmetics/paintFinishes.ts";

test("uncolored AE86 body and popup covers get 3E6 red before player paint, with a reversible factory reset", () => {
  const geometry = new BoxGeometry(), scene = new Group();
  const materials = ["Primary.002", "Primary", "Secondary.002", "Primary.004", "Primary.005"].map((name, i) => {
    const material = new MeshStandardMaterial({color: [0xffffff,0xffffff,0x161619,0x5588bb,0xffffff][i], vertexColors:i === 4});
    material.name = name;
    return material;
  });
  scene.add(new Mesh(geometry, materials));
  const car = prepareVehicleVisual(scene, "ae86");
  prepareGarageVehiclePaint(car.root, "ae86");
  const colors = () => car.root.children[0].material.map(m => m.color.getHex());
  assert.deepEqual(colors().slice(0,4), [0xc22220,0xc22220,0x161619,0x5588bb]);
  assert.notEqual(colors()[4], 0xc22220);
  assert.equal(materials[0].color.getHex(), 0xffffff);
  applyShowroomPaint(car.root, "ae86", "factory", "#ffffff");
  assert.equal(colors()[0], 0xffffff, "intentional white paint is preserved");
  applyShowroomPaint(car.root, "ae86", "factory");
  assert.deepEqual(colors().slice(0,3), [0xc22220,0xc22220,0x161619]);
  car.dispose(); geometry.dispose(); materials.forEach(m => m.dispose());
});

test("AE86 fleet rim repair leaves the tire, lights, cabin and colored trim intact", () => {
  const geometry = new BufferGeometry();
  const points = [.73,.3,1.24, -.71,.33,-1.15, .74,.01,1.24, .72,.34,1.95, 0,.32,1.23, .72,.33,1.24];
  const rgb = new Uint8Array(points.length).fill(255);
  rgb[rgb.length - 1] = 92;
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(points), 3));
  geometry.setAttribute("color", new BufferAttribute(rgb, 3, true));
  const original = rgb.slice();
  prepareAe86FleetTrim(geometry);
  assert.ok(rgb[0] > 0 && rgb[0] < 40 && rgb[3] === rgb[0]);
  assert.deepEqual(rgb.slice(6), original.slice(6));
  geometry.dispose();
});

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

test("exterior garage orbit clips the left rack before the whole turntable", () => {
  const [x, y, z] = vehicleEye, span = Math.hypot(x, z), rise = y - vehicleAimHeight;
  const range = Math.hypot(span, rise), near = inspectionNear(.1, range);
  // In the authored room the pad is centered at (.93, 1.285). The
  // fixed rack occupies x -6.06 to -4.46 and z -3.8 to 3.8.
  for (const pixels of [375, 425, 480]) {
    const heading = Math.atan2(x, z) - pixels * .006;
    const rackDepth = range + (5.39 / Math.sin(heading)) * range / span;
    assert.ok(rackDepth > .1 && rackDepth < near);
    const atRack = 1.285 - 5.39 / Math.tan(heading);
    assert.ok(Math.abs(atRack) < 3.8);
  }
  const hull = Math.hypot(bayFrame.radius, bayFrame.halfHeight * 2 - vehicleAimHeight);
  const pad = Math.hypot(3.89, vehicleAimHeight);
  for (const distance of [5, 6.5, 7.2, range, 10]) {
    assert.ok(inspectionNear(.1, distance) < distance - Math.max(hull, pad));
  }
  assert.equal(inspectionNear(.1, 3), .1);
});
