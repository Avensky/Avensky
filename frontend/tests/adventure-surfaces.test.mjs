import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Box3, BufferAttribute, BufferGeometry, Group, Mesh, MeshPhysicalMaterial, Texture } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { fitAdventureSurfaces, prepareAdventureFleetTrim } from "../src/vehicles/tools/adventureSurfaces.ts";
import { sharedFleetRoughness } from "../src/vehicles/tools/fleetMaterialLibrary.ts";
import { extractWheelAssembly } from "../src/vehicles/tools/vehicleVisualRig.ts";

const equipped = "review-wrangler-unlimited-rubicon-2013";
const rack = "car_suv_jeep_wrangler_rubiconchassis_mods_chassis_mods_None";

function draw(name, slot, vertices = 3, indices = 3) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(vertices * 3), 3));
  geometry.setIndex(new BufferAttribute(new Uint16Array(indices), 1));
  const mesh = new Mesh(geometry, new MeshPhysicalMaterial({
    name: slot, transparent: true, depthWrite: false, map: new Texture(),
  }));
  mesh.name = name;
  return mesh;
}

test("Equipped Wrangler treats solid atlases independently from cabin glass and lamp overlays", () => {
  const body = new Group(), carrier = new Group();
  const metal = "car_suv_jeep_wrangler_rubicon:None1";
  const parts = [draw("fender", "CP"), draw(rack, "extra", 4919, 11292), draw("bolt", metal)];
  const glass = draw("windshield", "glass"), glow = draw("signal", "glows");
  const reverse = draw("car_suv_jeep_wrangler_rubiconlights_reverse_glows_ligh_4510bd2", metal);
  reverse.material = parts[2].material;
  body.add(...parts, glass, glow, reverse);
  const tire = draw("wheel", "tire");
  carrier.add(tire);
  const original = new Map([...body.children, tire].map(m => [m, m.material]));
  assert.equal(fitAdventureSurfaces("review-wrangler-adventure-rubicon", body), undefined);
  const undo = fitAdventureSurfaces(equipped, body, [carrier]);
  for (const m of [...parts, tire]) {
    assert.equal(m.material.transparent, false);
    assert.equal(m.material.depthWrite, true);
    assert.equal(m.material.map, original.get(m).map);
    assert.equal(original.get(m).transparent, true);
  }
  for (const m of [glass, glow, reverse]) assert.equal(m.material, original.get(m));
  assert.equal(tire.material.metalness, 0);
  const snorkel = body.getObjectByName("equipped-snorkel");
  const bounds = new Box3().setFromObject(snorkel, true);
  assert.ok(bounds.min.x > -1 && bounds.max.x < -.70);
  assert.ok(bounds.max.y > 2 && bounds.max.y < 2.2);
  assert.ok(bounds.min.z > .35 && bounds.max.z < 1.1);
  let releases = 0;
  snorkel.geometry.addEventListener("dispose", () => releases++);
  undo();
  undo();
  assert.equal(releases, 1);
  assert.equal(snorkel.parent, null);
  for (const [m, material] of original) assert.equal(m.material, material);
  parts[1].geometry.setIndex([0, 1, 2]);
  const restore = fitAdventureSurfaces(equipped, body);
  assert.equal(body.getObjectByName("equipped-snorkel"), undefined);
  restore();
});

test("Equipped hood and grille shed only complete, measured lettering islands", () => {
  for (const [name, vertices, indices, letters] of [
    ["Mesh029", 1725, 4173, 332], ["Mesh022_1", 9917, 24144, 306],
  ]) {
    const mesh = draw(name, "CP", vertices, indices);
    const original = mesh.geometry;
    const uv = new BufferAttribute(new Float32Array(vertices * 2), 2);
    original.setAttribute("uv", uv);
    original.attributes.position.setXYZ(0, name === "Mesh029" ? .67 : .01, 1.18, 1.88);
    uv.setXY(0, .03, name === "Mesh029" ? .025 : .23);
    original.index.array.fill(1, letters * 3);
    const undo = fitAdventureSurfaces(equipped, mesh);
    assert.equal(mesh.geometry.index.count, indices - letters * 3);
    assert.equal(original.index.count, indices);
    undo();
    assert.equal(mesh.geometry, original);
    original.index.setX(2, 1);
    const restore = fitAdventureSurfaces(equipped, mesh);
    assert.equal(mesh.geometry, original, "reject a changed island");
    restore();
  }
});

test("Timecar preserves gullwing indices, axle geometry, tread relief and stock wheel slots", async t => {
  const bytes = await readFile(new URL("../public" + vehicleModelUrl("timecar"), import.meta.url));
  if (bytes.toString("ascii", 0, 4) !== "glTF") {
    if (process.env.REQUIRE_GARAGE_GLB === "1") assert.fail("Missing Timecar model");
    return t.skip("Install the Timecar GLB");
  }
  const { scene } = await loadVehicleGeometry(bytes);
  const road = scene.clone(true);
  const corners = ["FL", "FR", "RL", "RR"];
  const carriers = corners.map(c => extractWheelAssembly(road, {
    model: "timecar", corner: c.toLowerCase(), rootNames: ["WHEEL_" + c],
    isFixedPart: part => part.name === "CALIPER_" + c,
  }).carrier);
  const undo = fitAdventureSurfaces("timecar", road, carriers);
  for (const name of ["Mesh046_17", "Mesh046_18"]) {
    const current = road.getObjectByName(name), original = scene.getObjectByName(name);
    assert.deepEqual(current.geometry.index.array, original.geometry.index.array);
    // The headless decoder may interleave positions and normals.
    const a = current.geometry.attributes, b = original.geometry.attributes;
    assert.equal(a.position.count, b.position.count);
    let changed = 0, fitted = 0;
    for (let i = 0; i < a.position.count; i++) {
      const x = Math.abs(b.position.getX(i)), y = b.position.getY(i), z = b.position.getZ(i);
      const displacement = Math.hypot(...[0, 1, 2].map(j =>
        a.position.getComponent(i, j) - b.position.getComponent(i, j)));
      if (displacement > 0) {
        // Only the fitted steel door skin and front shoulder may depart
        // from the source on the driving rig. Protect the bumper and lip.
        assert.equal(name, "Mesh046_18");
        assert.ok(x > .755 && y > -.254 && y < .18 && z > -.75 && z < 1.65);
        assert.ok(Math.hypot(y + .36, z - 1.271) > .336 && displacement < .014);
        fitted++;
      }
      for (let j = 0; j < 3; j++) {
        if (Math.abs(a.normal.getComponent(i, j) - b.normal.getComponent(i, j)) > .01) changed++;
      }
    }
    if (name === "Mesh046_18") assert.ok(fitted > 90 && fitted < 160);
    assert.ok(changed > a.position.count);
    assert.equal(current.material.name, original.material.name);
    assert.ok(current.material.roughness >= .4);
  }
  const steel = road.getObjectByName("Mesh046_18");
  assert.equal(steel.geometry.attributes.uv.count, 2019);
  assert.equal(steel.material.roughnessMap.image.data, sharedFleetRoughness("brushed-alloy").image.data);
  assert.equal(steel.material.roughnessMap.generateMipmaps, true);
  assert.equal(sharedFleetRoughness("brushed-alloy").generateMipmaps, false);
  const wheels = corners.map((c, i) => carriers[i].getObjectByName("SPIN_" + c + "_GEO"));
  for (const wheel of wheels) {
    const donor = scene.getObjectByName(wheel.name);
    assert.equal(wheel.geometry, donor.geometry);
    assert.equal(wheel.material.name, donor.material.name);
    assert.equal(wheel.material.map, null);
    assert.equal(wheel.material.normalMap, donor.material.normalMap);
    assert.ok(donor.material.map);
  }
  assert.equal(wheels[0].material, wheels[1].material);
  assert.notEqual(wheels[0].material.customProgramCacheKey(), wheels[2].material.customProgramCacheKey());
  undo();
  for (const mesh of [...wheels, steel, road.getObjectByName("Mesh046_17")]) {
    assert.equal(mesh.geometry, scene.getObjectByName(mesh.name).geometry);
    assert.equal(mesh.material, scene.getObjectByName(mesh.name).material);
  }
});

test("Timecar baked trim keeps pale lamp swatches outside both wheel barrels intact", () => {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array([
    .76,.294,1.273, -.75,.33,-1.16, .76,.55,2.04, .8,.69,.1,
  ]), 3));
  const color = new BufferAttribute(new Uint8Array([229,229,229, 229,229,229, 229,229,229, 63,63,63]), 3, true);
  g.setAttribute("color", color);
  prepareAdventureFleetTrim("mini", g);
  assert.equal(color.array[0], 229);
  prepareAdventureFleetTrim("timecar", g);
  assert.ok(color.getX(0) < .4 && color.getX(1) < .4);
  assert.equal(color.array[6], 229);
  assert.ok(color.getX(3) > .4);
});
